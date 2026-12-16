/**
 * The public connection hooks (useAccount, useAppKitState, useWalletInfo, useProvider) driven by the real
 * ConnectionsController and valtio, the way an adapter connection updates them in an app.
 */
import { act, renderHook } from '@testing-library/react-native';
import React from 'react';
import {
  ConnectionsController,
  ModalController,
  OptionsController
} from '@reown/appkit-core-react-native';
import type {
  AppKitNetwork,
  CaipAddress,
  CaipNetworkId,
  ChainNamespace,
  Namespaces,
  Storage
} from '@reown/appkit-common-react-native';

import { FakeAdapter, FakeConnector } from '@shared-test-utils/adapterFakes';
import { useAccount } from '../../hooks/useAccount';
import { useAppKitState } from '../../hooks/useAppKitState';
import { useWalletInfo } from '../../hooks/useWalletInfo';
import { useProvider } from '../../hooks/useProvider';
import { AppKitContext } from '../../AppKitContext';
import type { AppKit } from '../../AppKit';

const EVM_ADDRESS = '0x1234567890abcdef1234567890abcdef12345678';
const SOLANA_ADDRESS = '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU';
const SOLANA_CHAIN = '5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp';

const network = (namespace: ChainNamespace, id: number | string, name: string) =>
  ({ id, name, chainNamespace: namespace, caipNetworkId: `${namespace}:${id}` }) as AppKitNetwork;

const mainnet = network('eip155', 1, 'Ethereum');
const polygon = network('eip155', 137, 'Polygon');
const solanaMainnet = network('solana', SOLANA_CHAIN, 'Solana');

const storage: Storage = {
  getKeys: jest.fn().mockResolvedValue([]),
  getEntries: jest.fn().mockResolvedValue([]),
  getItem: jest.fn().mockResolvedValue(undefined),
  setItem: jest.fn().mockResolvedValue(undefined),
  removeItem: jest.fn().mockResolvedValue(undefined)
};

/** Binds a fake connector to an adapter and stores the connection, like AppKit does after a wallet approves it. */
const connectWallet = async ({
  namespace,
  accounts,
  caipNetwork,
  walletName = 'Test Wallet'
}: {
  namespace: ChainNamespace;
  accounts: CaipAddress[];
  caipNetwork: CaipNetworkId;
  walletName?: string;
}) => {
  const connector = new FakeConnector({
    namespaces: {
      [namespace]: { accounts, chains: [caipNetwork], methods: [], events: [] }
    } as Namespaces,
    walletInfo: { name: walletName }
  });
  const adapter = new FakeAdapter(namespace);
  adapter.init({ connector });

  await act(async () => {
    ConnectionsController.setConnection({
      accounts,
      adapter,
      caipNetwork,
      namespace,
      wallet: connector.getWalletInfo()
    });
    if (!ConnectionsController.state.activeNamespace) {
      ConnectionsController.setActiveNamespace(namespace);
    }
  });

  return { connector, adapter };
};

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <AppKitContext.Provider value={{ appKit: {} as AppKit }}>{children}</AppKitContext.Provider>
);

const renderConnectionHooks = () =>
  renderHook(
    () => ({
      account: useAccount(),
      state: useAppKitState(),
      wallet: useWalletInfo(),
      provider: useProvider()
    }),
    { wrapper }
  );

describe('connection hooks', () => {
  beforeEach(() => {
    OptionsController.setStorage(storage);
    ConnectionsController.setNetworks([mainnet, polygon, solanaMainnet]);
  });

  afterEach(async () => {
    await act(async () => {
      for (const namespace of ConnectionsController.state.connections.keys()) {
        await ConnectionsController.disconnect(namespace, false);
      }
      ConnectionsController.setActiveNamespace(undefined);
      ModalController.close();
      ModalController.setLoading(false);
    });
  });

  it('update when a wallet connects and reset after it disconnects', async () => {
    const { result } = renderConnectionHooks();

    expect(result.current.account.isConnected).toBe(false);

    const { connector } = await connectWallet({
      namespace: 'eip155',
      accounts: [`eip155:1:${EVM_ADDRESS}`],
      caipNetwork: 'eip155:1',
      walletName: 'MetaMask'
    });

    expect(result.current.account).toEqual({
      allAccounts: [{ address: EVM_ADDRESS, namespace: 'eip155', chainId: '1', type: 'eoa' }],
      address: EVM_ADDRESS,
      isConnected: true,
      chainId: '1',
      chain: mainnet,
      namespace: 'eip155'
    });
    expect(result.current.state.isConnected).toBe(true);
    expect(result.current.state.chain).toEqual(mainnet);
    expect(result.current.wallet.walletInfo?.name).toBe('MetaMask');
    expect(result.current.provider.provider).toBe(connector.fakeProvider);
    expect(result.current.provider.providerType).toBe('eip155');

    await act(async () => {
      await ConnectionsController.disconnect('eip155', false);
    });

    expect(result.current.account.isConnected).toBe(false);
    expect(result.current.account.address).toBeUndefined();
    expect(result.current.account.allAccounts).toEqual([]);
    expect(result.current.account.chainId).toBeUndefined();
    expect(result.current.state.isConnected).toBe(false);
    expect(result.current.wallet.walletInfo).toBeUndefined();
    expect(result.current.provider.provider).toBeUndefined();
  });

  it('follow the active network when the wallet switches chain', async () => {
    const { result } = renderConnectionHooks();
    await connectWallet({
      namespace: 'eip155',
      accounts: [`eip155:1:${EVM_ADDRESS}`, `eip155:137:${EVM_ADDRESS}`],
      caipNetwork: 'eip155:1'
    });

    await act(async () => {
      ConnectionsController.setActiveNetwork('eip155', 'eip155:137');
    });

    expect(result.current.account.chainId).toBe('137');
    expect(result.current.account.chain).toEqual(polygon);
    expect(result.current.state.chain).toEqual(polygon);
  });

  it('follow the active namespace and list the accounts of every connection', async () => {
    const { result } = renderConnectionHooks();
    await connectWallet({
      namespace: 'eip155',
      accounts: [`eip155:1:${EVM_ADDRESS}`],
      caipNetwork: 'eip155:1'
    });
    const solana = await connectWallet({
      namespace: 'solana',
      accounts: [`solana:${SOLANA_CHAIN}:${SOLANA_ADDRESS}`],
      caipNetwork: `solana:${SOLANA_CHAIN}`,
      walletName: 'Phantom'
    });

    await act(async () => {
      ConnectionsController.setActiveNamespace('solana');
    });

    expect(result.current.account.address).toBe(SOLANA_ADDRESS);
    expect(result.current.account.namespace).toBe('solana');
    expect(result.current.account.chain).toEqual(solanaMainnet);
    expect(result.current.wallet.walletInfo?.name).toBe('Phantom');
    expect(result.current.provider.provider).toBe(solana.connector.fakeProvider);
    expect(result.current.provider.providerType).toBe('solana');
    expect(result.current.account.allAccounts).toEqual([
      { address: EVM_ADDRESS, namespace: 'eip155', chainId: '1', type: 'eoa' },
      { address: SOLANA_ADDRESS, namespace: 'solana', chainId: SOLANA_CHAIN, type: 'eoa' }
    ]);
  });

  it('mark the accounts as smartAccount when the wallet session reports a smart account on the network', async () => {
    const { result } = renderConnectionHooks();
    const connector = new FakeConnector({
      namespaces: {
        eip155: {
          accounts: [`eip155:1:${EVM_ADDRESS}`],
          chains: ['eip155:1'],
          methods: [],
          events: []
        }
      } as Namespaces
    });
    const adapter = new FakeAdapter('eip155');
    adapter.init({ connector });

    await act(async () => {
      ConnectionsController.setConnection({
        accounts: [`eip155:1:${EVM_ADDRESS}`],
        adapter,
        caipNetwork: 'eip155:1',
        namespace: 'eip155',
        properties: { smartAccounts: [`eip155:1:${EVM_ADDRESS}`] }
      });
      ConnectionsController.setActiveNamespace('eip155');
    });

    expect(result.current.account.allAccounts).toEqual([
      { address: EVM_ADDRESS, namespace: 'eip155', chainId: '1', type: 'smartAccount' }
    ]);
  });

  it('stay connected without a chain when the wallet is on a network the app did not configure', async () => {
    const { result } = renderConnectionHooks();
    await connectWallet({
      namespace: 'eip155',
      accounts: [`eip155:10:${EVM_ADDRESS}`],
      caipNetwork: 'eip155:10'
    });

    expect(result.current.account.isConnected).toBe(true);
    expect(result.current.account.chainId).toBeUndefined();
    expect(result.current.account.chain).toBeUndefined();
    expect(result.current.state.chain).toBeUndefined();
  });

  it("return no provider instead of throwing while the connector's provider isn't ready", async () => {
    const { connector } = await connectWallet({
      namespace: 'eip155',
      accounts: [`eip155:1:${EVM_ADDRESS}`],
      caipNetwork: 'eip155:1'
    });
    // Like WalletConnectConnector before init() finishes during a session restore
    connector.getProvider = () => {
      throw new Error('Provider not initialized');
    };

    const { result } = renderConnectionHooks();

    expect(result.current.provider).toEqual({ provider: undefined, providerType: undefined });
    expect(result.current.account.isConnected).toBe(true);
  });

  it('useAppKitState follows the modal open and loading state', async () => {
    const { result } = renderConnectionHooks();

    await act(async () => {
      await ModalController.open();
      ModalController.setLoading(true);
    });

    expect(result.current.state.isOpen).toBe(true);
    expect(result.current.state.isLoading).toBe(true);

    await act(async () => {
      ModalController.close();
    });

    expect(result.current.state.isOpen).toBe(false);
  });
});
