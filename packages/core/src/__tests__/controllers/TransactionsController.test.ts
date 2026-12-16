import { resetControllers } from '@shared-jest-setup';
import type {
  BlockchainAdapter,
  CaipAddress,
  Transaction,
  TransactionTransfer
} from '@reown/appkit-common-react-native';
import { createBlockchainApiFake, type ApiHandler } from '@shared-test-utils/blockchainApiFake';
import { mainnet } from '@shared-test-utils/evmWalletFake';
import {
  ConnectionsController,
  OptionsController,
  SnackController,
  TransactionsController
} from '../../index';

// -- Blockchain API (fake at the fetch boundary) ------------------------------------- //
const ACCOUNT = '0x1111111111111111111111111111111111111111';
const CAIP_ACCOUNT: CaipAddress = `eip155:1:${ACCOUNT}`;
const HISTORY_PATH = `/v1/account/${ACCOUNT}/history`;

let history: ApiHandler;
const api = createBlockchainApiFake({ [`GET ${HISTORY_PATH}`]: call => history(call) });
const { calls: apiCalls } = api;

// -- Fixtures ------------------------------------------------------------------------ //
const transfer = (overrides: Partial<TransactionTransfer> = {}): TransactionTransfer => ({
  direction: 'out',
  quantity: { numeric: '1' },
  fungible_info: { name: 'Ether', symbol: 'ETH' },
  ...overrides
});

const spamNft = (): TransactionTransfer =>
  transfer({ fungible_info: undefined, nft_info: { name: 'Free mint', flags: { is_spam: true } } });

const tx = (
  id: string,
  {
    minedAt = '2024-06-15T12:00:00Z',
    chain = 'eip155:1',
    transfers = [transfer()]
  }: { minedAt?: string; chain?: string; transfers?: TransactionTransfer[] } = {}
): Transaction => ({
  id,
  metadata: {
    application: { iconUrl: null, name: null },
    operationType: 'send',
    hash: `0x${id}`,
    minedAt,
    sentFrom: ACCOUNT,
    sentTo: '0x3333333333333333333333333333333333333333',
    status: 'confirmed',
    nonce: 1,
    chain
  },
  transfers
});

const ids = (transactions: Transaction[]) => transactions.map(t => t.id);

// -- Tests --------------------------------------------------------------------------- //
describe('TransactionsController', () => {
  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ['setImmediate', 'nextTick', 'queueMicrotask'] });
    api.install();
    OptionsController.setProjectId('test-project-id');
  });

  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
    api.uninstall();
    resetControllers();
  });

  describe('fetchTransactions', () => {
    beforeEach(() => {
      history = ({ params }) =>
        params['cursor'] === 'cursor-2'
          ? { data: [tx('3')], next: null }
          : { data: [tx('1'), tx('2')], next: 'cursor-2' };
    });

    it('loads the first page, then appends the next page using the returned cursor', async () => {
      await TransactionsController.fetchTransactions(CAIP_ACCOUNT);

      expect(apiCalls[0]?.path).toBe(HISTORY_PATH);
      expect(apiCalls[0]?.params).toMatchObject({
        chainId: 'eip155:1',
        projectId: 'test-project-id'
      });
      expect(apiCalls[0]?.params['cursor']).toBeUndefined();
      expect(ids(TransactionsController.state.transactions)).toEqual(['1', '2']);
      expect(TransactionsController.state.next).toBe('cursor-2');
      expect(TransactionsController.state.loading).toBe(false);

      await TransactionsController.fetchTransactions(CAIP_ACCOUNT);

      expect(apiCalls[1]?.params['cursor']).toBe('cursor-2');
      expect(ids(TransactionsController.state.transactions)).toEqual(['1', '2', '3']);
      // Last page: no more to load
      expect(TransactionsController.state.next).toBeUndefined();
    });

    it('reloads from the first page and replaces the list on reset, so a refresh does not duplicate it', async () => {
      await TransactionsController.fetchTransactions(CAIP_ACCOUNT);
      await TransactionsController.fetchTransactions(CAIP_ACCOUNT);

      await TransactionsController.fetchTransactions(CAIP_ACCOUNT, true);

      expect(apiCalls[2]?.params['cursor']).toBeUndefined();
      expect(ids(TransactionsController.state.transactions)).toEqual(['1', '2']);
      expect(TransactionsController.state.next).toBe('cursor-2');
    });

    it('drops transactions whose transfers are all spam, keeping mixed ones', async () => {
      history = () => ({
        data: [
          tx('spam', { transfers: [spamNft()] }),
          tx('mixed', { transfers: [spamNft(), transfer()] })
        ],
        next: null
      });

      await TransactionsController.fetchTransactions(CAIP_ACCOUNT);

      expect(ids(TransactionsController.state.transactions)).toEqual(['mixed']);
      expect(TransactionsController.state.empty).toBe(false);
    });

    it('does not call the API for a chain without activity support', async () => {
      await TransactionsController.fetchTransactions(
        'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp:7cVfgArCheMR6Cs4t6vz5rfnqd56vZq4ndaBrY5xkxXy'
      );

      expect(apiCalls).toHaveLength(0);
      expect(TransactionsController.state.transactions).toEqual([]);
      expect(TransactionsController.state.empty).toBe(true);
      expect(SnackController.state.open).toBe(false);
    });

    it('reports the failure, stops loading and drops the cursor when history cannot be fetched', async () => {
      await TransactionsController.fetchTransactions(CAIP_ACCOUNT);
      history = () => {
        throw new Error('history service down');
      };

      await TransactionsController.fetchTransactions(CAIP_ACCOUNT);

      expect(TransactionsController.state.loading).toBe(false);
      expect(TransactionsController.state.next).toBeUndefined();
      expect(SnackController.state).toMatchObject({
        variant: 'error',
        message: 'Failed to fetch transactions'
      });
    });
  });

  describe('getTransactionsByYearAndMonth', () => {
    it('keeps only the connected chain, groups by year and month, newest first, without duplicates', async () => {
      ConnectionsController.setNetworks([mainnet]);
      ConnectionsController.setConnection({
        namespace: 'eip155',
        adapter: {} as BlockchainAdapter,
        accounts: [CAIP_ACCOUNT],
        caipNetwork: 'eip155:1'
      });
      ConnectionsController.setActiveNamespace('eip155');
      // Derived connection state updates asynchronously
      for (let i = 0; i < 5; i++) await new Promise(resolve => setImmediate(resolve));

      const grouped = TransactionsController.getTransactionsByYearAndMonth([
        tx('jan-early', { minedAt: '2024-01-05T12:00:00Z' }),
        tx('jun', { minedAt: '2024-06-15T12:00:00Z' }),
        tx('jan-late', { minedAt: '2024-01-20T12:00:00Z' }),
        tx('polygon', { minedAt: '2024-06-16T12:00:00Z', chain: 'eip155:137' }),
        tx('dec-2023', { minedAt: '2023-12-15T12:00:00Z' }),
        // Same transaction again (e.g. loaded on two pages)
        tx('jun', { minedAt: '2024-06-15T12:00:00Z' })
      ]);

      expect(Object.keys(grouped).sort()).toEqual(['2023', '2024']);
      expect(ids(grouped[2024]![0]!)).toEqual(['jan-late', 'jan-early']);
      expect(ids(grouped[2024]![5]!)).toEqual(['jun']);
      expect(ids(grouped[2023]![11]!)).toEqual(['dec-2023']);
    });
  });
});
