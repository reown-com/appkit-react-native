/**
 * WalletConnect session lifecycle through AppKit: the real WalletConnectConnector, real controllers and
 * StorageUtil over an in-memory storage. Only the UniversalProvider (the relay client) is a fake.
 */
import { EventEmitter } from 'events';
import UniversalProvider from '@walletconnect/universal-provider';
import {
  BlockchainApiController,
  ConnectionsController,
  ModalController,
  OptionsController,
  TransactionsController
} from '@reown/appkit-core-react-native';
import {
  SafeStorageKeys,
  type AppKitNetwork,
  type Storage
} from '@reown/appkit-common-react-native';

import { FakeAdapter } from '@shared-test-utils/adapterFakes';
import { AppKit } from '../AppKit';

jest.mock('@walletconnect/universal-provider', () => ({
  __esModule: true,
  default: { init: jest.fn() }
}));

const EVM_ADDRESS = '0x1234567890123456789012345678901234567890';
const SOLANA_CHAIN = '5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp';
const SOLANA_ADDRESS = '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU';

const mainnet = {
  id: 1,
  name: 'Ethereum',
  chainNamespace: 'eip155',
  caipNetworkId: 'eip155:1',
  nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
  rpcUrls: { default: { http: ['https://rpc.test'] } }
} as unknown as AppKitNetwork;

const solanaMainnet = {
  id: SOLANA_CHAIN,
  name: 'Solana',
  chainNamespace: 'solana',
  caipNetworkId: `solana:${SOLANA_CHAIN}`,
  nativeCurrency: { name: 'Solana', symbol: 'SOL', decimals: 9 },
  rpcUrls: { default: { http: ['https://rpc.solana.test'] } }
} as unknown as AppKitNetwork;

const evmNamespace = {
  accounts: [`eip155:1:${EVM_ADDRESS}`],
  chains: ['eip155:1'],
  methods: ['personal_sign'],
  events: ['chainChanged']
};
const solanaNamespace = {
  accounts: [`solana:${SOLANA_CHAIN}:${SOLANA_ADDRESS}`],
  chains: [`solana:${SOLANA_CHAIN}`],
  methods: ['solana_signMessage'],
  events: []
};

type Session = {
  topic: string;
  namespaces: Record<string, typeof evmNamespace>;
  peer: { metadata: { name: string; icons: string[] } };
};

const createSession = (namespaces: Session['namespaces']): Session => ({
  topic: 'session-topic',
  namespaces,
  peer: { metadata: { name: 'Test Wallet', icons: ['https://wallet.test/icon.png'] } }
});

/**
 * A UniversalProvider stand-in. Like the real one, it keeps the session it restored from storage,
 * drops it on disconnect and emits `disconnect` when the wallet deletes the session.
 */
class FakeUniversalProvider extends EventEmitter {
  public session?: Session;
  public nextSession?: Session;

  public rpcProviders = {
    eip155: { getDefaultChain: () => '1' },
    solana: { getDefaultChain: () => SOLANA_CHAIN }
  };

  constructor(session?: Session) {
    super();
    this.session = session;
  }

  connect = jest.fn(async () => {
    this.session = this.nextSession;

    return this.session;
  });

  disconnect = jest.fn(async () => {
    this.session = undefined;
  });

  request = jest.fn();
  setDefaultChain = jest.fn();

  // What the relay does when the wallet sends session_delete
  deleteSessionFromWallet() {
    this.session = undefined;
    this.emit('disconnect', { code: 6000, message: 'User disconnected.' });
  }
}

const flushPromises = () => new Promise(resolve => setImmediate(resolve));

const createMemoryStorage = (initial: Record<string, unknown> = {}) => {
  const items = new Map<string, unknown>(Object.entries(initial));
  const storage: Storage = {
    getKeys: async () => [...items.keys()],
    getEntries: async <T>() => [...items.entries()] as [string, T][],
    getItem: async <T>(key: string) => items.get(key) as T | undefined,
    setItem: async (key, value) => {
      items.set(key, value);
    },
    removeItem: async key => {
      items.delete(key);
    }
  };

  return { storage, items };
};

const startApp = async ({
  session,
  storedConnectors = [],
  storedItems = {}
}: {
  session?: Session;
  storedConnectors?: { type: string; namespaces: string[] }[];
  storedItems?: Record<string, unknown>;
} = {}) => {
  const provider = new FakeUniversalProvider(session);
  (UniversalProvider.init as jest.Mock).mockResolvedValue(provider);
  const { storage, items } = createMemoryStorage({
    [SafeStorageKeys.CONNECTED_CONNECTORS]: storedConnectors,
    ...storedItems
  });
  const evmAdapter = new FakeAdapter('eip155');
  const solanaAdapter = new FakeAdapter('solana');

  const appKit = new AppKit({
    projectId: 'test-project-id',
    metadata: { name: 'Test', description: 'Test', url: 'https://test.com', icons: [] },
    adapters: [evmAdapter, solanaAdapter],
    networks: [mainnet, solanaMainnet],
    storage
  });
  await flushPromises();

  return { appKit, provider, items, evmAdapter, solanaAdapter };
};

describe('AppKit WalletConnect session lifecycle', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    OptionsController.setSiwx(undefined);
    jest.spyOn(BlockchainApiController, 'fetchIdentity').mockResolvedValue(undefined as any);
    jest.spyOn(TransactionsController, 'fetchTransactions').mockResolvedValue();
  });

  afterEach(async () => {
    for (const namespace of ConnectionsController.state.connections.keys()) {
      await ConnectionsController.disconnect(namespace, false);
    }
    ConnectionsController.setActiveNamespace(undefined);
    jest.restoreAllMocks();
  });

  it('starts disconnected and forgets the stored connector when the session expired', async () => {
    const { items } = await startApp({
      session: undefined,
      storedConnectors: [{ type: 'walletconnect', namespaces: ['eip155'] }]
    });

    expect(ConnectionsController.state.isConnected).toBe(false);
    expect(ConnectionsController.state.connections.size).toBe(0);
    expect(items.get(SafeStorageKeys.CONNECTED_CONNECTORS)).toEqual([]);
    expect(ModalController.state.loading).toBe(false);
  });

  it('restores both namespaces of a stored multichain session on startup', async () => {
    await startApp({
      session: createSession({ eip155: evmNamespace, solana: solanaNamespace }),
      storedConnectors: [{ type: 'walletconnect', namespaces: ['eip155', 'solana'] }]
    });

    expect(ConnectionsController.state.connections.get('eip155')?.accounts).toEqual(
      evmNamespace.accounts
    );
    expect(ConnectionsController.state.connections.get('solana')?.accounts).toEqual(
      solanaNamespace.accounts
    );
    expect(ConnectionsController.state.walletInfo?.name).toBe('Test Wallet');
  });

  it('restores the namespace the user was last on, with its account active', async () => {
    await startApp({
      session: createSession({ eip155: evmNamespace, solana: solanaNamespace }),
      storedConnectors: [{ type: 'walletconnect', namespaces: ['eip155', 'solana'] }],
      storedItems: { [SafeStorageKeys.ACTIVE_NAMESPACE]: 'solana' }
    });
    // The derived connection state updates on the next microtask
    await Promise.resolve();

    expect(ConnectionsController.state.activeNamespace).toBe('solana');
    expect(ConnectionsController.state.activeAddress).toBe(
      `solana:${SOLANA_CHAIN}:${SOLANA_ADDRESS}`
    );
    expect(ConnectionsController.state.activeNetwork?.caipNetworkId).toBe(`solana:${SOLANA_CHAIN}`);
  });

  it('switches to a network of the other connected namespace through that adapter', async () => {
    const { appKit, provider, items, evmAdapter, solanaAdapter } = await startApp();
    provider.nextSession = createSession({ eip155: evmNamespace, solana: solanaNamespace });
    await appKit.connect();
    expect(ConnectionsController.state.activeNamespace).toBe('eip155');

    await appKit.switchNetwork(solanaMainnet);
    await Promise.resolve();

    expect(solanaAdapter.switchNetwork).toHaveBeenCalledWith(solanaMainnet);
    expect(evmAdapter.switchNetwork).not.toHaveBeenCalled();
    expect(ConnectionsController.state.activeNamespace).toBe('solana');
    expect(ConnectionsController.state.activeAddress).toBe(
      `solana:${SOLANA_CHAIN}:${SOLANA_ADDRESS}`
    );
    // Remembered for the next launch
    expect(items.get(SafeStorageKeys.ACTIVE_NAMESPACE)).toBe('solana');
  });

  it('stays on the current namespace when the other adapter fails to switch', async () => {
    const { appKit, provider, solanaAdapter } = await startApp();
    provider.nextSession = createSession({ eip155: evmNamespace, solana: solanaNamespace });
    await appKit.connect();
    solanaAdapter.switchNetwork.mockRejectedValueOnce(new Error('User rejected'));

    await expect(appKit.switchNetwork(solanaMainnet)).rejects.toThrow('User rejected');
    await Promise.resolve();

    expect(ConnectionsController.state.activeNamespace).toBe('eip155');
    expect(ConnectionsController.state.activeAddress).toBe(`eip155:1:${EVM_ADDRESS}`);
  });

  it('creates a connection per namespace when the wallet approves EVM and Solana', async () => {
    const { appKit, provider, items } = await startApp();
    provider.nextSession = createSession({ eip155: evmNamespace, solana: solanaNamespace });

    await appKit.connect();

    const { connections } = ConnectionsController.state;
    expect([...connections.keys()].sort()).toEqual(['eip155', 'solana']);
    expect(connections.get('eip155')?.caipNetwork).toBe('eip155:1');
    expect(connections.get('solana')?.caipNetwork).toBe(`solana:${SOLANA_CHAIN}`);
    expect(connections.get('solana')?.wallet?.name).toBe('Test Wallet');
    expect(ConnectionsController.state.activeAddress).toBe(`eip155:1:${EVM_ADDRESS}`);
    expect(items.get(SafeStorageKeys.CONNECTED_CONNECTORS)).toEqual([
      { type: 'walletconnect', namespaces: ['eip155', 'solana'] }
    ]);

    ConnectionsController.setActiveNamespace('solana');
    // The derived connection state updates on the next microtask
    await Promise.resolve();
    expect(ConnectionsController.state.activeAddress).toBe(
      `solana:${SOLANA_CHAIN}:${SOLANA_ADDRESS}`
    );
  });

  it('closes the session and clears every namespace on disconnect', async () => {
    const { appKit, provider, items, evmAdapter, solanaAdapter } = await startApp();
    provider.nextSession = createSession({ eip155: evmNamespace, solana: solanaNamespace });
    await appKit.connect();

    await appKit.disconnect();

    expect(provider.session).toBeUndefined();
    expect(ConnectionsController.state.isConnected).toBe(false);
    expect(ConnectionsController.state.connections.size).toBe(0);
    expect(items.get(SafeStorageKeys.CONNECTED_CONNECTORS)).toEqual([]);
    expect(evmAdapter.connector).toBeUndefined();
    expect(solanaAdapter.connector).toBeUndefined();
    // No handler stays on the provider, so the next session doesn't run stale ones
    expect(provider.listenerCount('disconnect')).toBe(0);
    expect(provider.listenerCount('accountsChanged')).toBe(0);
  });

  it('clears every namespace and the stored connector when the wallet deletes the session', async () => {
    const { appKit, provider, items } = await startApp();
    provider.nextSession = createSession({ eip155: evmNamespace, solana: solanaNamespace });
    await appKit.connect();

    provider.deleteSessionFromWallet();
    await flushPromises();

    expect(ConnectionsController.state.isConnected).toBe(false);
    expect(ConnectionsController.state.connections.size).toBe(0);
    expect(items.get(SafeStorageKeys.CONNECTED_CONNECTORS)).toEqual([]);
  });
});
