import { EventEmitter } from 'events';
import type { AppKitNetwork, WalletConnector } from '@reown/appkit-common-react-native';
import { mainnet, polygon } from 'viem/chains';
import { disconnect as disconnectWagmi, getAccount } from '@wagmi/core';
import { SwitchChainError, UserRejectedRequestError } from 'viem';
import { WagmiAdapter } from '../adapter';

// The `wagmi` package pulls in React; the connector only needs what it re-exports from @wagmi/core
jest.mock('wagmi', () => jest.requireActual('@wagmi/core'));

const ADDRESS_1 = '0x1111111111111111111111111111111111111111';
const ADDRESS_2 = '0x2222222222222222222222222222222222222222';

const polygonNetwork = {
  ...polygon,
  chainNamespace: 'eip155',
  caipNetworkId: `eip155:${polygon.id}`
} as unknown as AppKitNetwork;

type FakeProvider = EventEmitter & { request: jest.Mock };

const createWalletConnector = (address: string, { withAccounts = true } = {}) => {
  const provider = new EventEmitter() as FakeProvider;
  provider.request = jest.fn().mockResolvedValue(null);

  const connector = {
    getProvider: jest.fn(() => provider),
    getNamespaces: jest.fn(() =>
      withAccounts
        ? { eip155: { accounts: [`eip155:${mainnet.id}:${address}`], methods: [], events: [] } }
        : {}
    ),
    getChainId: jest.fn(() => `eip155:${mainnet.id}`),
    disconnect: jest.fn().mockResolvedValue(undefined)
  } as unknown as WalletConnector;

  return { connector, provider };
};

const flush = () => new Promise(resolve => setTimeout(resolve, 0));

// Mirrors what AppKit does: subscribe to the adapter on init, and on `disconnect` run
// ConnectionsController.disconnect(namespace, false), which drops listeners and calls removeConnector()
const initLikeAppKit = async (adapter: WagmiAdapter, connector: WalletConnector) => {
  adapter.init({ connector });
  adapter.on('disconnect', () => {
    adapter.removeAllListeners();
    adapter.removeConnector();
  });
  await flush();
};

// The wallet ends the session (e.g. "disconnect" in the wallet UI)
const disconnectFromWallet = async (provider: FakeProvider) => {
  provider.emit('session_delete', { topic: 'topic' });
  await flush();
};

const createAdapter = () =>
  new WagmiAdapter({ networks: [mainnet, polygon], projectId: 'test-project-id' });

describe('WagmiAdapter', () => {
  let adapter: WagmiAdapter;

  beforeEach(() => {
    adapter = createAdapter();
  });

  afterEach(() => {
    adapter.removeAllListeners();
  });

  // Counts every 'disconnect' the adapter emits, whether or not a listener is still attached
  const countDisconnectEvents = () => {
    const emit = jest.spyOn(adapter, 'emit');

    return () => emit.mock.calls.filter(([event]) => event === 'disconnect').length;
  };

  it('sets up wagmi again after the wallet ends the session', async () => {
    const first = createWalletConnector(ADDRESS_1);
    const second = createWalletConnector(ADDRESS_2);

    await initLikeAppKit(adapter, first.connector);
    await disconnectFromWallet(first.provider);
    expect(adapter.wagmiConfig.state.status).toBe('disconnected');

    await initLikeAppKit(adapter, second.connector);

    expect(adapter.wagmiConfig.state.status).toBe('connected');
    const current = adapter.wagmiConfig.state.connections.get(adapter.wagmiConfig.state.current!);
    expect(current?.accounts).toEqual([ADDRESS_2]);

    await adapter.switchNetwork(polygonNetwork);

    expect(second.provider.request).toHaveBeenCalledWith({
      method: 'wallet_switchEthereumChain',
      params: [{ chainId: '0x89' }]
    });
    expect(first.provider.request).not.toHaveBeenCalled();
  });

  it('clears the wagmi connection when the session is disconnected from another namespace', async () => {
    const first = createWalletConnector(ADDRESS_1);
    const second = createWalletConnector(ADDRESS_2);

    await initLikeAppKit(adapter, first.connector);
    const disconnectEvents = countDisconnectEvents();

    // ConnectionsController.disconnect('solana') only calls removeConnector() on the EVM adapter
    adapter.removeAllListeners();
    adapter.removeConnector();
    await flush();

    // AppKit started this disconnect, so the adapter doesn't report it back
    expect(disconnectEvents()).toBe(0);
    expect(adapter.wagmiConfig.state.status).toBe('disconnected');
    expect(adapter.wagmiConfig.connectors).toHaveLength(0);
    await expect(adapter.switchNetwork(polygonNetwork)).rejects.toThrow('AppKit connector not set');

    await initLikeAppKit(adapter, second.connector);
    await adapter.switchNetwork(polygonNetwork);

    expect(second.provider.request).toHaveBeenCalledWith({
      method: 'wallet_switchEthereumChain',
      params: [{ chainId: '0x89' }]
    });
    expect(first.provider.request).not.toHaveBeenCalled();
  });

  it('clears the wagmi connector when connecting wagmi fails', async () => {
    const unhandled = jest.fn();
    process.on('unhandledRejection', unhandled);
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

    try {
      // No accounts: UniversalConnector.connect rejects
      const wallet = createWalletConnector(ADDRESS_1, { withAccounts: false });

      await initLikeAppKit(adapter, wallet.connector);
      await flush();

      expect(unhandled).not.toHaveBeenCalled();
      expect(adapter.wagmiConfig.state.status).toBe('disconnected');
      expect(adapter.wagmiConfig.connectors).toHaveLength(0);
      await expect(adapter.switchNetwork(polygonNetwork)).rejects.toThrow(
        'AppKit connector not set'
      );

      // The failure is logged, and the AppKit connection is kept (no disconnect, session not closed)
      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn.mock.calls[0]?.[0]).toContain('WagmiAdapter: failed to connect wagmi');
      expect(adapter.connector).toBe(wallet.connector);
      expect(wallet.connector.disconnect).not.toHaveBeenCalled();
    } finally {
      process.off('unhandledRejection', unhandled);
      warn.mockRestore();
    }
  });

  it('does not pile up wagmi connectors across connect / disconnect cycles', async () => {
    for (let i = 0; i < 3; i++) {
      const wallet = createWalletConnector(ADDRESS_1);

      await initLikeAppKit(adapter, wallet.connector);
      expect(adapter.wagmiConfig.connectors).toHaveLength(1);

      await disconnectFromWallet(wallet.provider);
      expect(adapter.wagmiConfig.connectors).toHaveLength(0);
    }
  });

  it('does not pile up provider listeners when the same provider is connected again', async () => {
    // The WalletConnect provider lives as long as the app, so every connection reuses it
    const wallet = createWalletConnector(ADDRESS_1);
    const events = ['accountsChanged', 'chainChanged', 'disconnect', 'session_delete'];

    for (let i = 0; i < 3; i++) {
      await initLikeAppKit(adapter, wallet.connector);
      events.forEach(event => expect(wallet.provider.listenerCount(event)).toBe(1));

      adapter.removeAllListeners();
      adapter.removeConnector();
      await flush();
      events.forEach(event => expect(wallet.provider.listenerCount(event)).toBe(0));
    }
  });

  it('leaves wagmi disconnected, without provider listeners, when the connector is removed mid-connection', async () => {
    const wallet = createWalletConnector(ADDRESS_1);

    // wagmi sets up and connects the connector asynchronously; remove it before that finishes
    adapter.init({ connector: wallet.connector });
    adapter.removeConnector();
    await flush();

    ['accountsChanged', 'chainChanged', 'disconnect', 'session_delete'].forEach(event =>
      expect(wallet.provider.listenerCount(event)).toBe(0)
    );
    // The dapp's useAccount must not show the removed connector as connected
    expect(getAccount(adapter.wagmiConfig).status).toBe('disconnected');
    expect(adapter.wagmiConfig.state.connections.size).toBe(0);
  });

  it('disconnects the wallet and wagmi when disconnecting from the app', async () => {
    const wallet = createWalletConnector(ADDRESS_1);

    await initLikeAppKit(adapter, wallet.connector);
    const disconnectEvents = countDisconnectEvents();

    // ConnectionsController.disconnect(namespace) with isInternal = true
    adapter.removeAllListeners();
    await adapter.disconnect();
    adapter.removeConnector();
    await flush();

    expect(disconnectEvents()).toBe(1);
    expect(wallet.connector.disconnect).toHaveBeenCalledTimes(1);
    expect(adapter.wagmiConfig.state.status).toBe('disconnected');
    expect(adapter.wagmiConfig.connectors).toHaveLength(0);
    expect(adapter.connector).toBeUndefined();
  });

  describe('disconnect events', () => {
    // Without AppKit's listener nothing calls removeConnector(), so a second emit would not be hidden
    const initWithoutAppKit = async (connector: WalletConnector) => {
      adapter.init({ connector });
      await flush();
    };

    it.each([
      ['with', initLikeAppKit],
      ['without', (_adapter: WagmiAdapter, c: WalletConnector) => initWithoutAppKit(c)]
    ])('emits once when the wallet ends the session (%s AppKit listening)', async (_, init) => {
      const wallet = createWalletConnector(ADDRESS_1);
      await init(adapter, wallet.connector);
      const disconnectEvents = countDisconnectEvents();

      await disconnectFromWallet(wallet.provider);

      expect(disconnectEvents()).toBe(1);
      expect(adapter.wagmiConfig.connectors).toHaveLength(0);
    });

    it.each([
      ['with', initLikeAppKit],
      ['without', (_adapter: WagmiAdapter, c: WalletConnector) => initWithoutAppKit(c)]
    ])(
      'emits once when wagmi disconnects the connector itself (externalDisconnect, %s AppKit listening)',
      async (_, init) => {
        const wallet = createWalletConnector(ADDRESS_1);
        await init(adapter, wallet.connector);
        const disconnectEvents = countDisconnectEvents();

        // e.g. the app calls wagmi's useDisconnect()
        await disconnectWagmi(adapter.wagmiConfig);
        await flush();

        expect(disconnectEvents()).toBe(1);
        expect(wallet.connector.disconnect).toHaveBeenCalledTimes(1);
        expect(adapter.wagmiConfig.state.status).toBe('disconnected');
        expect(adapter.wagmiConfig.connectors).toHaveLength(0);
      }
    );
  });

  describe('switching to a chain the wallet has not added', () => {
    // What the connector must send so the wallet can add Polygon
    const addPolygonParams = {
      chainId: '0x89',
      chainName: polygon.name,
      nativeCurrency: polygon.nativeCurrency,
      rpcUrls: [polygon.rpcUrls.default.http[0]],
      blockExplorerUrls: [polygon.blockExplorers.default.url]
    };

    const methodsRequested = (provider: FakeProvider) =>
      provider.request.mock.calls.map(([args]) => args.method);

    const setupWallet = async () => {
      const wallet = createWalletConnector(ADDRESS_1);
      await initLikeAppKit(adapter, wallet.connector);
      wallet.provider.request.mockClear();

      return wallet;
    };

    it.each([
      ['on the error', { code: 4902, message: 'Unrecognized chain ID "0x89".' }],
      [
        'nested under data.originalError',
        { code: -32603, message: 'Internal error', data: { originalError: { code: 4902 } } }
      ]
    ])('adds the chain when the wallet answers 4902 (%s)', async (_, switchError) => {
      const { provider } = await setupWallet();
      provider.request.mockRejectedValueOnce(switchError).mockResolvedValueOnce(null);

      await expect(adapter.switchNetwork(polygonNetwork)).resolves.toBeUndefined();

      expect(provider.request).toHaveBeenCalledTimes(2);
      expect(provider.request).toHaveBeenNthCalledWith(1, {
        method: 'wallet_switchEthereumChain',
        params: [{ chainId: '0x89' }]
      });
      expect(provider.request).toHaveBeenNthCalledWith(2, {
        method: 'wallet_addEthereumChain',
        params: [addPolygonParams]
      });
    });

    it('throws UserRejectedRequestError when the wallet refuses to add the chain', async () => {
      const { provider } = await setupWallet();
      provider.request
        .mockRejectedValueOnce({ code: 4902, message: 'Unrecognized chain ID "0x89".' })
        .mockRejectedValueOnce({ code: 4001, message: 'User rejected the request.' });

      await expect(adapter.switchNetwork(polygonNetwork)).rejects.toBeInstanceOf(
        UserRejectedRequestError
      );
      expect(methodsRequested(provider)).toEqual([
        'wallet_switchEthereumChain',
        'wallet_addEthereumChain'
      ]);
    });

    it('throws SwitchChainError without adding the chain for other wallet errors', async () => {
      const { provider } = await setupWallet();
      provider.request.mockRejectedValueOnce({ code: -32603, message: 'Internal error' });

      await expect(adapter.switchNetwork(polygonNetwork)).rejects.toBeInstanceOf(SwitchChainError);
      expect(methodsRequested(provider)).toEqual(['wallet_switchEthereumChain']);
    });

    it('throws UserRejectedRequestError without adding the chain when the user rejects the switch', async () => {
      const { provider } = await setupWallet();
      provider.request.mockRejectedValueOnce({ code: 4001, message: 'User rejected the request.' });

      await expect(adapter.switchNetwork(polygonNetwork)).rejects.toBeInstanceOf(
        UserRejectedRequestError
      );
      expect(methodsRequested(provider)).toEqual(['wallet_switchEthereumChain']);
    });
  });
});
