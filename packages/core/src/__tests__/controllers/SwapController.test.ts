import { resetControllers } from '@shared-jest-setup';
import type { CaipAddress } from '@reown/appkit-common-react-native';
import { createBlockchainApiFake } from '@shared-test-utils/blockchainApiFake';
import { mainnet, TestEvmAdapter } from '@shared-test-utils/evmWalletFake';
import {
  ConnectionsController,
  EventsController,
  OptionsController,
  RouterController,
  SnackController,
  SwapController
} from '../../index';

// -- Blockchain API (fake at the fetch boundary); the wallet is the only other fake ---- //
const blockchainApi = createBlockchainApiFake();
const { routes, requestsTo } = blockchainApi;

// -- Fixtures ------------------------------------------------------------------------ //
const ACCOUNT = '0x1111111111111111111111111111111111111111';
const CAIP_ACCOUNT: CaipAddress = `eip155:1:${ACCOUNT}`;
const ROUTER = '0x2222222222222222222222222222222222222222';
const USDC_PLAIN = '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48';
const ETH: CaipAddress = 'eip155:1:0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee';
const USDC: CaipAddress = `eip155:1:${USDC_PLAIN}`;
const APPROVE_DATA = '0x095ea7b3approve';
const SWAP_DATA = '0x12aa3caeswap';
const MAX_ALLOWANCE = (2n ** 256n - 1n).toString();

const listToken = (address: CaipAddress, symbol: string, decimals: number) => ({
  name: symbol,
  symbol,
  address,
  decimals,
  logoUri: ''
});

function setUpApi({ nativeBalance = '2', usdcBalance = '500' } = {}) {
  let allowance = MAX_ALLOWANCE;

  blockchainApi.setRoutes({
    'GET /v1/supported-chains': () => ({ http: ['eip155:1'], ws: [] }),
    'GET /v1/convert/tokens': () => ({
      tokens: [listToken(USDC, 'USDC', 6), listToken(ETH, 'ETH', 18)]
    }),
    'POST /v1/fungible/price': ({ body }) => ({
      fungibles: body.addresses.map((address: string) =>
        address === ETH
          ? { name: 'Ether', symbol: 'ETH', iconUrl: '', price: 2000 }
          : { name: 'USD Coin', symbol: 'USDC', iconUrl: '', price: 1 }
      )
    }),
    [`GET /v1/account/${ACCOUNT}/balance`]: () => ({
      balances: [
        {
          name: 'Ether',
          symbol: 'ETH',
          chainId: 'eip155:1',
          price: 2000,
          quantity: { decimals: '18', numeric: nativeBalance },
          iconUrl: ''
        },
        {
          name: 'USD Coin',
          symbol: 'USDC',
          chainId: 'eip155:1',
          address: USDC,
          price: 1,
          quantity: { decimals: '6', numeric: usdcBalance },
          iconUrl: ''
        }
      ]
    }),
    'GET /v1/convert/gas-price': () => ({
      standard: '20000000000',
      fast: '25000000000',
      instant: '30000000000'
    }),
    // 1 ETH = 1,983 USDC after fees; 1 USDC = 0.0005 ETH
    'GET /v1/convert/quotes': ({ params }) => {
      const amount = BigInt(params['amount']!);
      const toAmount =
        params['from'] === ETH ? (amount * 1983n) / 10n ** 12n : amount * 5n * 10n ** 8n;

      return {
        quotes: [{ id: null, fromAmount: params['amount'], toAmount: toAmount.toString() }]
      };
    },
    'GET /v1/convert/allowance': () => ({ allowance }),
    // Like web AppKit, the approval goes to tx.from (the token contract); tx.to is a different address
    'GET /v1/convert/build-approve': () => ({
      tx: {
        from: USDC,
        to: `eip155:1:${ROUTER}`,
        data: APPROVE_DATA,
        value: '0',
        eip155: { gas: 0, gasPrice: '20000000000' }
      }
    }),
    'POST /v1/convert/build-transaction': ({ body }) => ({
      tx: {
        from: CAIP_ACCOUNT,
        to: `eip155:1:${ROUTER}`,
        data: SWAP_DATA,
        amount: body.amount,
        eip155: { gas: '210000', gasPrice: '20000000000' }
      }
    }),
    [`GET /v1/account/${ACCOUNT}/history`]: () => ({ data: [], next: null })
  });

  return {
    setAllowance: (value: string) => {
      allowance = value;
    }
  };
}

async function connectWallet({ smartAccount = false } = {}) {
  const adapter = new TestEvmAdapter();
  ConnectionsController.setNetworks([mainnet]);
  ConnectionsController.setConnection({
    namespace: 'eip155',
    adapter,
    accounts: [CAIP_ACCOUNT],
    caipNetwork: 'eip155:1',
    properties: smartAccount ? { smartAccounts: [CAIP_ACCOUNT] } : undefined
  });
  ConnectionsController.setActiveNamespace('eip155');
  // Derived connection state (active address, network) updates asynchronously
  await settle();

  return adapter;
}

// Lets the un-awaited price lookups and quote requests the controller fires finish
const settle = async () => {
  for (let i = 0; i < 30; i++) {
    await new Promise(resolve => setImmediate(resolve));
  }
};

const balanceToken = (address: CaipAddress) =>
  SwapController.state.myTokensWithBalance!.find(t => t.address === address)!;
const listedToken = (address: CaipAddress) =>
  SwapController.state.tokens!.find(t => t.address === address)!;

/** Opens the swap view (native token preselected) and picks USDC as the output token */
async function openSwapEthToUsdc() {
  await SwapController.fetchTokens();
  SwapController.setToToken(listedToken(USDC));
  await settle();
}

/** Opens the swap view and sets up a USDC -> ETH swap of `amount` */
async function openSwapUsdcToEth(amount: string) {
  await SwapController.fetchTokens();
  SwapController.setSourceToken(balanceToken(USDC));
  SwapController.setSourceTokenAmount(amount);
  SwapController.setToToken(listedToken(ETH));
  await settle();
}

// -- Tests --------------------------------------------------------------------------- //
describe('SwapController', () => {
  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ['setImmediate', 'nextTick', 'queueMicrotask'] });
    blockchainApi.install();
    OptionsController.setProjectId('test-project-id');
    RouterController.reset('Account');
    RouterController.push('Swap');
  });

  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
    blockchainApi.uninstall();
    resetControllers();
  });

  describe('opening the swap view', () => {
    it('preselects the native token with an amount of 1 and prices gas from the network', async () => {
      setUpApi();
      await connectWallet();

      await SwapController.fetchTokens();
      await settle();

      const { state } = SwapController;
      expect(state.loadingTokens).toBe(false);
      expect(state.sourceToken?.address).toBe(ETH);
      expect(state.sourceTokenAmount).toBe('1');
      expect(state.sourceTokenPriceInUSD).toBe(2000);
      expect(state.networkTokenSymbol).toBe('ETH');
      expect(state.gasFee).toBe('20000000000');
      // 150,000 gas * 20 gwei = 0.003 ETH = $6
      expect(state.gasPriceInUSD).toBe(6);
      expect(requestsTo('GET', '/v1/convert/tokens')[0]?.params['chainId']).toBe('eip155:1');
    });

    it('reports the failure and stops loading when the token list cannot be fetched', async () => {
      setUpApi();
      routes['GET /v1/convert/tokens'] = () => {
        throw new Error('down');
      };
      await connectWallet();

      await SwapController.fetchTokens();

      expect(SwapController.state.loadingTokens).toBe(false);
      expect(SnackController.state).toMatchObject({
        variant: 'error',
        message: 'Failed to initialize swap'
      });
      expect(RouterController.state.view).toBe('Account');
    });
  });

  describe('quotes', () => {
    it('quotes the output for the entered amount in each token’s base units', async () => {
      setUpApi();
      await connectWallet();

      await openSwapEthToUsdc();

      expect(requestsTo('GET', '/v1/convert/quotes').at(-1)?.params).toMatchObject({
        userAddress: CAIP_ACCOUNT,
        from: ETH,
        to: USDC,
        amount: '1000000000000000000',
        gasPrice: '20000000000'
      });
      const { state } = SwapController;
      expect(state.loadingQuote).toBe(false);
      expect(state.toTokenAmount).toBe('1,983.000000');
      expect(state.inputError).toBeUndefined();
      // $2,000 in, $1,983 out
      expect(state.priceImpact).toBeCloseTo(0.85, 10);
      expect(state.maxSlippage).toBeCloseTo(19.83, 10);
      expect(state.providerFee).toBe('0.0085');

      SwapController.setSourceTokenAmount('0.5');
      await SwapController.swapTokens();

      expect(requestsTo('GET', '/v1/convert/quotes').at(-1)?.params['amount']).toBe(
        '500000000000000000'
      );
      expect(SwapController.state.toTokenAmount).toBe('991.500000');
    });

    it('quotes amounts of 1e21 base units or more as plain digits', async () => {
      setUpApi();
      await connectWallet();
      await openSwapEthToUsdc();

      SwapController.setSourceTokenAmount('1000');
      await SwapController.swapTokens();

      expect(requestsTo('GET', '/v1/convert/quotes').at(-1)?.params['amount']).toBe(
        '1000000000000000000000'
      );
    });

    it('clears the previous output amount when no quote is returned', async () => {
      setUpApi();
      await connectWallet();
      await openSwapEthToUsdc();
      routes['GET /v1/convert/quotes'] = () => ({ quotes: [] });

      SwapController.setSourceTokenAmount('2');
      await SwapController.swapTokens();

      expect(SwapController.state.toTokenAmount).toBe('');
    });

    it('blocks the swap when the amount is more than the source token balance', async () => {
      setUpApi({ nativeBalance: '2' });
      await connectWallet();
      await openSwapEthToUsdc();

      SwapController.setSourceTokenAmount('3');
      await SwapController.swapTokens();

      expect(SwapController.state.inputError).toBe('Insufficient balance');
    });

    it('blocks the swap when the native balance cannot pay the gas', async () => {
      // 0.001 ETH = $2, gas costs $6
      setUpApi({ nativeBalance: '0.001', usdcBalance: '500' });
      await connectWallet();

      await openSwapUsdcToEth('100');

      expect(SwapController.state.toTokenAmount).toBe('0.050000');
      expect(SwapController.state.inputError).toBe('Insufficient balance');
    });

    it('lets a smart account swap without native gas, since it can pay gas in tokens', async () => {
      setUpApi({ nativeBalance: '0.001', usdcBalance: '500' });
      await connectWallet({ smartAccount: true });

      await openSwapUsdcToEth('100');

      expect(SwapController.state.inputError).toBeUndefined();
    });

    it('shows an error and stops loading when the quote request fails', async () => {
      setUpApi();
      routes['GET /v1/convert/quotes'] = () => {
        throw new Error('quote service down');
      };
      await connectWallet();

      await openSwapEthToUsdc();

      expect(SwapController.state.loadingQuote).toBe(false);
      expect(SwapController.state.toTokenAmount).toBe('');
      expect(SnackController.state).toMatchObject({
        variant: 'error',
        message: 'Failed to get swap quote'
      });
    });

    it('switching tokens requotes in the other direction from the previous output amount', async () => {
      setUpApi();
      await connectWallet();
      await openSwapEthToUsdc();

      SwapController.switchTokens();
      await settle();

      const { state } = SwapController;
      expect(state.sourceToken?.address).toBe(USDC);
      // The balance-backed token is used, so the balance check sees the 500 USDC held
      expect(state.sourceToken?.quantity.numeric).toBe('500');
      expect(state.toToken?.address).toBe(ETH);
      expect(requestsTo('GET', '/v1/convert/quotes').at(-1)?.params).toMatchObject({
        from: USDC,
        to: ETH,
        amount: '1983000000'
      });
    });
  });

  describe('quotes that answer late', () => {
    // Holds each quote answer until the test releases it, so answers can arrive out of order
    function holdQuotes() {
      const quote = routes['GET /v1/convert/quotes']!;
      const pending: Array<() => void> = [];
      routes['GET /v1/convert/quotes'] = call =>
        new Promise(resolve => pending.push(() => resolve(quote(call))));

      return pending;
    }

    it('after switching tokens, quotes only the previous output amount', async () => {
      setUpApi();
      await connectWallet();
      await openSwapEthToUsdc();
      const quotesBefore = requestsTo('GET', '/v1/convert/quotes').length;

      SwapController.switchTokens();
      await settle();

      // One request, USDC -> ETH for the 1,983 USDC that 1 ETH was quoted at.
      // Not one for 1 USDC (the old "1" with the new tokens).
      const newQuotes = requestsTo('GET', '/v1/convert/quotes').slice(quotesBefore);
      expect(newQuotes.map(q => q.params)).toEqual([
        expect.objectContaining({ from: USDC, to: ETH, amount: '1983000000' })
      ]);
      // 1,983 USDC * 0.0005
      expect(SwapController.state.toTokenAmount).toBe('0.991500');
      expect(SwapController.state.sourceTokenPriceInUSD).toBe(1);
      expect(SwapController.state.toTokenPriceInUSD).toBe(2000);
    });

    it('keeps the quote for the latest amount when an older quote answers last', async () => {
      setUpApi();
      await connectWallet();
      await openSwapEthToUsdc();
      const pending = holdQuotes();

      SwapController.setSourceTokenAmount('1');
      SwapController.swapTokens();
      SwapController.setSourceTokenAmount('2');
      SwapController.swapTokens();
      await settle();
      expect(pending).toHaveLength(2);

      // The quote for 2 ETH answers first, the one for 1 ETH after it
      pending[1]!();
      await settle();
      expect(SwapController.state.loadingQuote).toBe(false);
      pending[0]!();
      await settle();

      expect(SwapController.state.sourceTokenAmount).toBe('2');
      expect(SwapController.state.toTokenAmount).toBe('3,966.000000');
    });

    it('keeps loading until the latest quote answers', async () => {
      setUpApi();
      await connectWallet();
      await openSwapEthToUsdc();
      const pending = holdQuotes();

      SwapController.setSourceTokenAmount('1');
      SwapController.swapTokens();
      SwapController.setSourceTokenAmount('2');
      SwapController.swapTokens();
      await settle();

      pending[0]!();
      await settle();
      expect(SwapController.state.loadingQuote).toBe(true);

      pending[1]!();
      await settle();
      expect(SwapController.state.loadingQuote).toBe(false);
      expect(SwapController.state.toTokenAmount).toBe('3,966.000000');
    });

    it('drops a quote still loading when the amount is cleared', async () => {
      setUpApi();
      await connectWallet();
      await openSwapEthToUsdc();
      const pending = holdQuotes();

      SwapController.setSourceTokenAmount('2');
      SwapController.swapTokens();
      await settle();
      SwapController.setSourceTokenAmount('');
      SwapController.swapTokens();

      pending[0]!();
      await settle();

      expect(SwapController.state.toTokenAmount).toBe('');
      expect(SwapController.state.loadingQuote).toBe(false);
    });
  });

  describe('building and sending transactions', () => {
    it('asks for an approval first, sends it, then builds the swap once the allowance is granted', async () => {
      const api = setUpApi();
      api.setAllowance('0');
      const wallet = await connectWallet();
      await openSwapUsdcToEth('100');
      RouterController.push('SwapPreview');

      const approval = await SwapController.getTransaction();

      expect(requestsTo('GET', '/v1/convert/allowance').at(-1)?.params).toMatchObject({
        tokenAddress: USDC,
        userAddress: CAIP_ACCOUNT
      });
      expect(requestsTo('GET', '/v1/convert/build-approve').at(-1)?.params).toMatchObject({
        from: USDC,
        to: ETH,
        userAddress: CAIP_ACCOUNT
      });
      expect(approval).toEqual({
        to: USDC_PLAIN,
        data: APPROVE_DATA,
        value: 0n,
        gas: 60000n,
        gasPrice: 20000000000n,
        toAmount: '0.050000'
      });
      expect(SwapController.state.approvalTransaction).toEqual(approval);
      expect(SwapController.state.swapTransaction).toBeUndefined();

      api.setAllowance('100000000');
      await SwapController.sendTransactionForApproval(approval!);

      expect(wallet.sentTransactions()).toEqual([
        {
          method: 'eth_sendTransaction',
          params: [
            { from: ACCOUNT, to: USDC_PLAIN, data: APPROVE_DATA, value: '0x0', type: '0x0' }
          ],
          chainId: 'eip155:1'
        }
      ]);
      expect(requestsTo('POST', '/v1/convert/build-transaction').at(-1)?.body).toMatchObject({
        userAddress: CAIP_ACCOUNT,
        from: USDC,
        to: ETH,
        amount: '100000000'
      });
      expect(SwapController.state.approvalTransaction).toBeUndefined();
      expect(SwapController.state.swapTransaction).toEqual({
        to: ROUTER,
        data: SWAP_DATA,
        // ERC-20 source: nothing sent as native value
        value: 0n,
        gas: 210000n,
        gasPrice: 20000000000n,
        toAmount: '0.050000'
      });
      expect(SwapController.state.loadingApprovalTransaction).toBe(false);
    });

    it('sends a native-token swap with the amount as value, then resets the form and refreshes balances and activity', async () => {
      setUpApi();
      const wallet = await connectWallet();
      await openSwapEthToUsdc();
      RouterController.push('SwapPreview');
      const sendEvent = jest.spyOn(EventsController, 'sendEvent');

      const swap = await SwapController.getTransaction();
      const hash = await SwapController.sendTransactionForSwap(swap);
      await settle();

      expect(hash).toBe('0xtxhash');
      expect(wallet.sentTransactions()).toEqual([
        {
          method: 'eth_sendTransaction',
          params: [
            {
              from: ACCOUNT,
              to: ROUTER,
              data: SWAP_DATA,
              value: '0xde0b6b3a7640000', // 1 ETH
              type: '0x0'
            }
          ],
          chainId: 'eip155:1'
        }
      ]);
      expect(SnackController.state).toMatchObject({
        variant: 'success',
        message: 'Swapped ETH to USDC'
      });
      expect(sendEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          event: 'SWAP_SUCCESS',
          properties: expect.objectContaining({ swapFromAmount: '1', swapToAmount: '1,983.000000' })
        })
      );
      expect(RouterController.state.view).toBe('AccountDefault');
      expect(SwapController.state.sourceToken).toBeUndefined();
      expect(SwapController.state.toToken).toBeUndefined();
      expect(SwapController.state.swapTransaction).toBeUndefined();
      expect(SwapController.state.loadingTransaction).toBe(false);
      expect(
        requestsTo('GET', `/v1/account/${ACCOUNT}/balance`).at(-1)?.params['forceUpdate']
      ).toBe(`${ETH},${USDC}`);

      // Activity is refreshed a few seconds later, once the indexer has the transaction
      expect(requestsTo('GET', `/v1/account/${ACCOUNT}/history`)).toHaveLength(0);
      jest.advanceTimersByTime(5000);
      await settle();
      expect(requestsTo('GET', `/v1/account/${ACCOUNT}/history`)[0]?.params['chainId']).toBe(
        'eip155:1'
      );
    });

    it('keeps the swap and shows "Transaction cancelled" when the wallet rejects it', async () => {
      setUpApi();
      const wallet = await connectWallet();
      await openSwapEthToUsdc();
      RouterController.push('SwapPreview');
      const swap = await SwapController.getTransaction();
      // Same shape a WalletConnect wallet sends back: a code and a message, no shortMessage
      wallet.rejectWith = Object.assign(new Error('User rejected.'), { code: 5000 });

      const hash = await SwapController.sendTransactionForSwap(swap);

      expect(hash).toBeUndefined();
      expect(SwapController.state.loadingTransaction).toBe(false);
      expect(SnackController.state).toMatchObject({
        variant: 'error',
        message: 'Transaction cancelled'
      });
      // Still on the preview with the same swap, so the user can retry
      expect(RouterController.state.view).toBe('SwapPreview');
      expect(SwapController.state.sourceToken?.address).toBe(ETH);
      expect(SwapController.state.swapTransaction).toEqual(swap);
    });

    it('shows the wallet error, not "Transaction cancelled", when the swap fails for another reason', async () => {
      setUpApi();
      const wallet = await connectWallet();
      await openSwapEthToUsdc();
      RouterController.push('SwapPreview');
      const swap = await SwapController.getTransaction();
      wallet.rejectWith = Object.assign(new Error('insufficient funds for gas'), {
        shortMessage: 'Insufficient funds for gas'
      });

      await SwapController.sendTransactionForSwap(swap);

      expect(SwapController.state.transactionError).toBe('Insufficient funds for gas');
      expect(SnackController.state).toMatchObject({
        variant: 'error',
        message: 'Insufficient funds for gas'
      });
    });

    it('shows "Transaction cancelled" when the wallet rejects the approval', async () => {
      const api = setUpApi();
      api.setAllowance('0');
      const wallet = await connectWallet();
      await openSwapUsdcToEth('100');
      RouterController.push('SwapPreview');
      const approval = await SwapController.getTransaction();
      wallet.rejectWith = Object.assign(new Error('User rejected.'), { code: 5000 });

      await SwapController.sendTransactionForApproval(approval!);

      expect(SwapController.state.loadingApprovalTransaction).toBe(false);
      expect(SwapController.state.approvalTransaction).toEqual(approval);
      expect(SnackController.state).toMatchObject({
        variant: 'error',
        message: 'Transaction cancelled'
      });
    });

    it('builds the swap after switching tokens when the previous output was 1,000 or more', async () => {
      setUpApi({ usdcBalance: '5000' });
      await connectWallet();
      await openSwapEthToUsdc();
      SwapController.switchTokens();
      await settle();
      RouterController.push('SwapPreview');

      const swap = await SwapController.getTransaction();

      expect(SwapController.state.fetchError).toBe(false);
      expect(swap).toBeDefined();
      expect(requestsTo('POST', '/v1/convert/build-transaction').at(-1)?.body).toMatchObject({
        from: USDC,
        to: ETH,
        amount: '1983000000'
      });
    });

    it('leaves the preview and flags the error when the allowance check fails', async () => {
      setUpApi();
      routes['GET /v1/convert/allowance'] = () => {
        throw new Error('allowance service down');
      };
      const wallet = await connectWallet();
      await openSwapEthToUsdc();
      RouterController.push('SwapPreview');

      const transaction = await SwapController.getTransaction();

      expect(transaction).toBeUndefined();
      expect(SwapController.state.fetchError).toBe(true);
      expect(SwapController.state.loadingBuildTransaction).toBe(false);
      expect(SwapController.state.swapTransaction).toBeUndefined();
      expect(SnackController.state).toMatchObject({
        variant: 'error',
        message: 'Failed to check allowance'
      });
      expect(RouterController.state.view).toBe('Swap');
      expect(wallet.sentTransactions()).toHaveLength(0);
    });
  });

  it('resetState drops the selected tokens, amounts and balances so another account starts clean', async () => {
    setUpApi();
    await connectWallet();
    await openSwapEthToUsdc();

    SwapController.resetState();

    const { state } = SwapController;
    expect(state.sourceToken).toBeUndefined();
    expect(state.toToken).toBeUndefined();
    expect(state.sourceTokenAmount).toBe('');
    expect(state.toTokenAmount).toBe('');
    expect(state.myTokensWithBalance).toBeUndefined();
    expect(state.networkPrice).toBe('0');
  });

  it('resetState drops the cached token prices', async () => {
    setUpApi();
    await connectWallet();
    await openSwapEthToUsdc();

    SwapController.resetState();

    expect(SwapController.state.tokensPriceMap).toEqual({});
  });
});
