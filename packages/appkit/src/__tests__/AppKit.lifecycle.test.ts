/**
 * Connection lifecycle tests: connect, wallet events, restore and disconnect, with real event emitters.
 * The adapter, connectors and provider are fakes from `@reown/appkit-common-react-native`'s fixtures.
 */
import {
  BlockchainApiController,
  ConnectionsController,
  EventsController,
  ModalController,
  OptionsController,
  RouterController,
  SendController,
  StorageUtil,
  TransactionsController
} from '@reown/appkit-core-react-native';
import {
  SafeStorageKeys,
  type AppKitNetwork,
  type Namespaces,
  type Storage
} from '@reown/appkit-common-react-native';

import { FakeAdapter, FakeConnector } from '@shared-test-utils/adapterFakes';
import { AppKit } from '../AppKit';
import type { AppKitConfig } from '../types';

const ADDRESS = '0x1234567890123456789012345678901234567890';
const OTHER_ADDRESS = '0xabcdefabcdefabcdefabcdefabcdefabcdefabcd';

const createNamespaces = (accounts: string[] = []): Namespaces =>
  ({
    eip155: {
      accounts: [`eip155:1:${ADDRESS}`, `eip155:137:${ADDRESS}`, ...accounts],
      chains: ['eip155:1', 'eip155:137'],
      methods: [],
      events: []
    }
  }) as Namespaces;

// Holds the WalletConnect connector the mocked module returns. Set in beforeEach.
const mockWc: { connector?: FakeConnector } = {};

jest.mock('../connectors/WalletConnectConnector', () => ({
  WalletConnectConnector: jest.fn().mockImplementation(() => mockWc.connector)
}));

const network = (id: number, name: string) =>
  ({
    id,
    name,
    chainNamespace: 'eip155',
    caipNetworkId: `eip155:${id}`,
    nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
    rpcUrls: { default: { http: ['https://rpc.test'] } }
  }) as unknown as AppKitNetwork;

const mainnet = network(1, 'Ethereum');
const polygon = network(137, 'Polygon');

const flushPromises = () => new Promise(resolve => setImmediate(resolve));

const storage: Storage = {
  getKeys: jest.fn().mockResolvedValue([]),
  getEntries: jest.fn().mockResolvedValue([]),
  getItem: jest.fn().mockResolvedValue(undefined),
  setItem: jest.fn().mockResolvedValue(undefined),
  removeItem: jest.fn().mockResolvedValue(undefined)
};

const createAppKit = async (adapter: FakeAdapter, overrides?: Partial<AppKitConfig>) => {
  const appKit = new AppKit({
    projectId: 'test-project-id',
    metadata: { name: 'Test', description: 'Test', url: 'https://test.com', icons: [] },
    adapters: [adapter],
    networks: [mainnet, polygon],
    storage,
    ...overrides
  });
  await flushPromises();

  return appKit;
};

describe('AppKit connection lifecycle', () => {
  let adapter: FakeAdapter;
  let getConnectedSpy: jest.SpyInstance;
  let removeConnectedSpy: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    adapter = new FakeAdapter('eip155');
    mockWc.connector = new FakeConnector({ type: 'walletconnect', namespaces: createNamespaces() });
    OptionsController.setSiwx(undefined);
    ModalController.setLoading(false);
    jest.spyOn(StorageUtil, 'setConnectedConnectors').mockResolvedValue();
    getConnectedSpy = jest.spyOn(StorageUtil, 'getConnectedConnectors').mockResolvedValue([]);
    removeConnectedSpy = jest.spyOn(StorageUtil, 'removeConnectedConnectors').mockResolvedValue();
    jest.spyOn(BlockchainApiController, 'fetchIdentity').mockResolvedValue(undefined as any);
    // A chain change fetches the account history, which would call the real API
    jest.spyOn(TransactionsController, 'fetchTransactions').mockResolvedValue();
  });

  afterEach(async () => {
    for (const namespace of ConnectionsController.state.connections.keys()) {
      await ConnectionsController.disconnect(namespace, false);
    }
    jest.restoreAllMocks();
  });

  const provider = () => mockWc.connector!.fakeProvider;

  describe('wallet events', () => {
    it('updates the accounts when the wallet changes accounts', async () => {
      mockWc.connector = new FakeConnector({
        type: 'walletconnect',
        namespaces: createNamespaces([`eip155:1:${OTHER_ADDRESS}`])
      });
      const appKit = await createAppKit(adapter);
      await appKit.connect();

      provider().emit('accountsChanged', [OTHER_ADDRESS]);
      await flushPromises();

      expect(ConnectionsController.state.connections.get('eip155')?.accounts).toEqual([
        `eip155:1:${OTHER_ADDRESS}`
      ]);
    });

    it('switches the active network when the wallet changes to a supported chain', async () => {
      const appKit = await createAppKit(adapter);
      await appKit.connect();

      provider().emit('chainChanged', '137');
      await flushPromises();

      expect(ConnectionsController.state.activeNetwork?.id).toBe(137);
    });

    describe('with EVM and Solana connected', () => {
      const SOL_ADDRESS = 'CV4JJzh5kYqGvxHy2o1o7GEuLsRW9BzXG8M1SuNVcDbj';
      const SOL_CHAIN = 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp';
      const solana = {
        id: '5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp',
        name: 'Solana',
        chainNamespace: 'solana',
        caipNetworkId: SOL_CHAIN,
        nativeCurrency: { name: 'Solana', symbol: 'SOL', decimals: 9 },
        rpcUrls: { default: { http: ['https://rpc.test'] } }
      } as unknown as AppKitNetwork;

      // Connects EVM + Solana and leaves the user on Solana
      const connectOnSolana = async () => {
        mockWc.connector = new FakeConnector({
          type: 'walletconnect',
          namespaces: {
            ...createNamespaces(),
            solana: {
              accounts: [`${SOL_CHAIN}:${SOL_ADDRESS}`],
              chains: [SOL_CHAIN],
              methods: [],
              events: []
            }
          } as Namespaces
        });
        const appKit = await createAppKit(adapter, {
          adapters: [adapter, new FakeAdapter('solana')],
          networks: [mainnet, polygon, solana]
        });
        await appKit.connect();
        await appKit.switchNetwork(solana);
        expect(ConnectionsController.state.activeNamespace).toBe('solana');
        jest.mocked(TransactionsController.fetchTransactions).mockClear();
        adapter.getBalance.mockClear();

        return appKit;
      };

      it('keeps the user on Solana when the wallet changes the EVM chain', async () => {
        await connectOnSolana();
        const resetSend = jest.spyOn(SendController, 'resetState');

        provider().emit('chainChanged', '137');
        await flushPromises();

        // Still on Solana, and the EVM connection and balance follow the wallet's chain
        expect(ConnectionsController.state.activeNamespace).toBe('solana');
        expect(ConnectionsController.state.activeNetwork?.caipNetworkId).toBe(SOL_CHAIN);
        expect(ConnectionsController.state.connections.get('eip155')?.caipNetwork).toBe(
          'eip155:137'
        );
        expect(adapter.getBalance).toHaveBeenCalledWith(
          expect.objectContaining({ address: `eip155:137:${ADDRESS}` })
        );
        // Nothing that acts on the active (Solana) account runs
        expect(resetSend).not.toHaveBeenCalled();
        expect(TransactionsController.fetchTransactions).not.toHaveBeenCalled();
      });

      it('runs the network change when the app switches from Solana to an EVM network', async () => {
        const appKit = await connectOnSolana();
        // Like wagmi, the adapter reports the new chain while the switch is still running
        adapter.switchNetwork.mockImplementationOnce(async () => {
          provider().emit('chainChanged', '137');
        });

        await appKit.switchNetwork(polygon);
        await flushPromises();

        expect(ConnectionsController.state.activeNamespace).toBe('eip155');
        expect(ConnectionsController.state.activeNetwork?.id).toBe(137);
        expect(TransactionsController.fetchTransactions).toHaveBeenCalledWith(
          `eip155:137:${ADDRESS}`,
          true
        );
      });

      describe('when sign in is required (SIWX)', () => {
        // Signed in on Solana only, unless the test adds other networks
        const createSiwx = (signedIn: string[] = [SOL_CHAIN]) => ({
          getRequired: () => true,
          getSessions: jest.fn(async (chainId: string) =>
            signedIn.includes(chainId) ? [{ data: { chainId } }] : []
          ),
          setSessions: jest.fn()
        });

        // The network button, then picking a network: what NetworksView does
        const pickFromNetworkButton = async (appKit: AppKit, target: AppKitNetwork) => {
          ModalController.open({ view: 'Networks' });
          await appKit.switchNetwork(target);
          appKit.back();
          await flushPromises();
        };

        it.each([
          { reports: "doesn't report the chain, because it was already on it", emits: false },
          { reports: 'reports the new chain', emits: true }
        ])('asks to sign in on Ethereum when the adapter $reports', async ({ emits }) => {
          const appKit = await connectOnSolana();
          const siwx = createSiwx();
          OptionsController.setSiwx(siwx as any);
          adapter.switchNetwork.mockImplementationOnce(async () => {
            if (emits) provider().emit('chainChanged', '1');
          });

          await pickFromNetworkButton(appKit, mainnet);

          expect(ModalController.state.open).toBe(true);
          expect(RouterController.state.view).toBe('SIWXSignMessage');
          expect(ConnectionsController.state.isConnected).toBe(true);
          expect(siwx.getSessions).toHaveBeenCalledTimes(1);
          expect(siwx.getSessions).toHaveBeenCalledWith('eip155:1', ADDRESS);
        });

        it('checks Ethereum, not Polygon, when the wallet lists eip155:137 before eip155:1', async () => {
          const appKit = await connectOnSolana();
          const siwx = createSiwx();
          OptionsController.setSiwx(siwx as any);
          ConnectionsController.updateAccounts('eip155', [
            `eip155:137:${ADDRESS}`,
            `eip155:1:${ADDRESS}`
          ]);

          await pickFromNetworkButton(appKit, mainnet);

          expect(siwx.getSessions).toHaveBeenCalledWith('eip155:1', ADDRESS);
        });

        it('asks to sign in on Solana when coming from Ethereum', async () => {
          const appKit = await connectOnSolana();
          await appKit.switchNetwork(mainnet);
          OptionsController.setSiwx(createSiwx(['eip155:1']) as any);

          await pickFromNetworkButton(appKit, solana);

          expect(ModalController.state.open).toBe(true);
          expect(RouterController.state.view).toBe('SIWXSignMessage');
        });

        it('closes the modal and stays connected when already signed in on that network', async () => {
          const appKit = await connectOnSolana();
          OptionsController.setSiwx(createSiwx([SOL_CHAIN, 'eip155:1']) as any);

          await pickFromNetworkButton(appKit, mainnet);

          expect(ModalController.state.open).toBe(false);
          expect(ConnectionsController.state.isConnected).toBe(true);
        });

        it('asks to sign in instead of disconnecting when the list is closed before the check ends', async () => {
          const appKit = await connectOnSolana();
          const siwx = createSiwx();
          // A slow answer from the server that holds the sessions
          let answer!: (sessions: never[]) => void;
          siwx.getSessions.mockImplementationOnce(
            () => new Promise(resolve => (answer = resolve as typeof answer))
          );
          OptionsController.setSiwx(siwx as any);
          ModalController.open({ view: 'Networks' });
          const switching = appKit.switchNetwork(mainnet);
          await flushPromises();

          const closing = appKit.close();
          await flushPromises();
          answer([]);
          await Promise.all([switching, closing]);
          await flushPromises();

          expect(ConnectionsController.state.isConnected).toBe(true);
          expect(ModalController.state.open).toBe(true);
          expect(RouterController.state.view).toBe('SIWXSignMessage');
        });

        describe('when the wallet changes the network', () => {
          // Signed in on Ethereum and Solana, not on Polygon
          const connectOnEthereum = async () => {
            const appKit = await connectOnSolana();
            await appKit.switchNetwork(mainnet);
            const siwx = createSiwx([SOL_CHAIN, 'eip155:1']);
            OptionsController.setSiwx(siwx as any);

            return { appKit, siwx };
          };

          const expectSignInOnPolygon = () => {
            expect(ConnectionsController.state.activeNetwork?.id).toBe(137);
            expect(ConnectionsController.state.isConnected).toBe(true);
            expect(ModalController.state.open).toBe(true);
            expect(RouterController.state.view).toBe('SIWXSignMessage');
          };

          it('asks to sign in when the user changes it from the wallet', async () => {
            await connectOnEthereum();

            provider().emit('chainChanged', '137');
            await flushPromises();

            expectSignInOnPolygon();
          });

          it.each([
            { ends: 'fails', result: () => Promise.reject(new Error('Request expired')) },
            { ends: 'never gets an answer', result: () => new Promise<void>(() => {}) }
          ])('asks to sign in when the app request $ends', async ({ result }) => {
            const { appKit } = await connectOnEthereum();
            ModalController.open({ view: 'Networks' });
            adapter.switchNetwork.mockImplementationOnce(() => {
              provider().emit('chainChanged', '137');

              return result();
            });

            appKit.switchNetwork(polygon).catch(() => {});
            await flushPromises();

            expectSignInOnPolygon();
          });

          it('closes the unsupported network screen even if the app request gets no answer', async () => {
            const { appKit } = await connectOnEthereum();
            OptionsController.setSiwx(undefined);
            ModalController.open({ view: 'UnsupportedChain' });
            adapter.switchNetwork.mockImplementationOnce(() => {
              provider().emit('chainChanged', '137');

              return new Promise<void>(() => {});
            });

            appKit.switchNetwork(polygon);
            await flushPromises();

            expect(ModalController.state.open).toBe(false);
          });

          it('checks the new network when the wallet has just added it', async () => {
            const { appKit, siwx } = await connectOnEthereum();
            // Known to the connector but not stored: wagmi doesn't report it
            ConnectionsController.updateAccounts('eip155', [`eip155:1:${ADDRESS}`]);

            await pickFromNetworkButton(appKit, polygon);

            expect(siwx.getSessions).toHaveBeenCalledTimes(1);
            expect(siwx.getSessions).toHaveBeenCalledWith('eip155:137', ADDRESS);
            expectSignInOnPolygon();
          });

          it('keeps asking to sign in when the previous network answers late', async () => {
            const { appKit, siwx } = await connectOnEthereum();
            await appKit.switchNetwork(solana);
            let answer!: (sessions: unknown[]) => void;
            siwx.getSessions.mockImplementationOnce(
              () => new Promise(resolve => (answer = resolve as typeof answer))
            );
            const toEthereum = appKit.switchNetwork(mainnet);
            await flushPromises();
            await appKit.switchNetwork(polygon);
            await flushPromises();
            expectSignInOnPolygon();

            // Signed in on Ethereum, which used to close the Polygon sign in
            answer([{}]);
            await toEthereum;
            await flushPromises();

            expectSignInOnPolygon();
          });
        });

        it('asks to sign in when picking the same network again after its session is gone', async () => {
          const appKit = await connectOnSolana();
          OptionsController.setSiwx(createSiwx(['eip155:1']) as any);
          await pickFromNetworkButton(appKit, mainnet);
          expect(ModalController.state.open).toBe(false);
          OptionsController.setSiwx(createSiwx([]) as any);

          await pickFromNetworkButton(appKit, mainnet);

          expect(RouterController.state.view).toBe('SIWXSignMessage');
        });

        it("doesn't ask to sign in when the user disconnects before the check ends", async () => {
          const appKit = await connectOnSolana();
          const siwx = createSiwx();
          let answer!: (sessions: never[]) => void;
          siwx.getSessions.mockImplementationOnce(
            () => new Promise(resolve => (answer = resolve as typeof answer))
          );
          OptionsController.setSiwx(siwx as any);
          const switching = appKit.switchNetwork(mainnet);
          await flushPromises();
          await appKit.disconnect();

          answer([]);
          await switching;
          await flushPromises();

          expect(ConnectionsController.state.isConnected).toBe(false);
          expect(ModalController.state.open).toBe(false);
        });

        it('still disconnects when the user closes the sign in screen without signing', async () => {
          const appKit = await connectOnSolana();
          OptionsController.setSiwx(createSiwx() as any);
          await pickFromNetworkButton(appKit, mainnet);

          await appKit.close();

          expect(ConnectionsController.state.isConnected).toBe(false);
        });
      });
    });

    it('shows the unsupported chain view when the wallet changes to an unknown chain', async () => {
      // An unsupported chain the wallet approved, so the adapter forwards the event
      mockWc.connector = new FakeConnector({
        type: 'walletconnect',
        namespaces: createNamespaces([`eip155:56:${ADDRESS}`])
      });
      const appKit = await createAppKit(adapter);
      await appKit.connect();

      provider().emit('chainChanged', '56');
      await flushPromises();

      expect(RouterController.state.view).toBe('UnsupportedChain');
      expect(ConnectionsController.state.connections.get('eip155')?.caipNetwork).toBe('eip155:56');
    });

    it('disconnects and forgets the stored connector when the wallet ends the session', async () => {
      const appKit = await createAppKit(adapter);
      await appKit.connect();

      provider().emit('disconnect');
      await flushPromises();

      expect(ConnectionsController.state.isConnected).toBe(false);
      expect(removeConnectedSpy).toHaveBeenCalledWith('walletconnect');
      // Ended by the wallet, so the session isn't closed again from the app
      expect(provider().disconnect).not.toHaveBeenCalled();
    });
  });

  describe('listeners', () => {
    const expectSingleSubscription = () => {
      for (const event of ['accountsChanged', 'chainChanged', 'disconnect', 'balanceChanged']) {
        expect({ event, count: adapter.listenerCount(event) }).toEqual({ event, count: 1 });
      }
      for (const event of ['accountsChanged', 'chainChanged', 'disconnect']) {
        expect({ event, count: provider().listenerCount(event) }).toEqual({ event, count: 1 });
      }
    };

    it('subscribes once per event after connect', async () => {
      const appKit = await createAppKit(adapter);
      await appKit.connect();

      expectSingleSubscription();
    });

    it("doesn't stack listeners when connecting again without disconnecting", async () => {
      const appKit = await createAppKit(adapter);
      await appKit.connect();
      await appKit.connect();
      await appKit.connect();

      expectSingleSubscription();
    });

    it('runs the disconnect flow once after connecting twice', async () => {
      const disconnectSpy = jest.spyOn(ConnectionsController, 'disconnect');
      const appKit = await createAppKit(adapter);
      await appKit.connect();
      await appKit.connect();

      provider().emit('disconnect');
      await flushPromises();

      expect(disconnectSpy).toHaveBeenCalledTimes(1);
      expect(removeConnectedSpy).toHaveBeenCalledTimes(1);
    });

    it("doesn't stack listeners when two stored connectors share a namespace", async () => {
      const coinbase = new FakeConnector({ type: 'coinbase', namespaces: createNamespaces() });
      getConnectedSpy.mockResolvedValue([
        { type: 'coinbase', namespaces: ['eip155'] },
        { type: 'walletconnect', namespaces: ['eip155'] }
      ]);

      await createAppKit(adapter, { extraConnectors: [coinbase] });

      expect(adapter.listenerCount('disconnect')).toBe(1);
      expect(adapter.listenerCount('chainChanged')).toBe(1);
    });

    it('subscribes again after a disconnect and reconnect', async () => {
      const appKit = await createAppKit(adapter);
      await appKit.connect();
      await appKit.disconnect();

      expect(adapter.listenerCount('disconnect')).toBe(0);
      expect(provider().listenerCount('disconnect')).toBe(0);

      await appKit.connect();

      expectSingleSubscription();
      expect(ConnectionsController.state.isConnected).toBe(true);
    });
  });

  describe('restore', () => {
    it('restores a stored connection on startup', async () => {
      getConnectedSpy.mockResolvedValue([{ type: 'walletconnect', namespaces: ['eip155'] }]);

      await createAppKit(adapter);

      expect(ConnectionsController.state.isConnected).toBe(true);
      expect(ConnectionsController.state.activeAddress).toBe(`eip155:1:${ADDRESS}`);
      expect(ModalController.state.loading).toBe(false);
    });

    it('asks to sign in with SIWX when a restored connection has no session', async () => {
      getConnectedSpy.mockResolvedValue([{ type: 'walletconnect', namespaces: ['eip155'] }]);
      const siwx = {
        getSessions: jest.fn().mockResolvedValue([]),
        signOutOnDisconnect: false
      } as unknown as AppKitConfig['siwx'];

      await createAppKit(adapter, { siwx });

      expect(ConnectionsController.state.isConnected).toBe(true);
      expect(ModalController.state.open).toBe(true);
      expect(RouterController.state.view).toBe('SIWXSignMessage');
    });

    it('removes only the stored connector that fails to restore', async () => {
      const coinbase = new FakeConnector({ type: 'coinbase', namespaces: createNamespaces() });
      coinbase.init = jest.fn().mockRejectedValue(new Error('Coinbase init failed'));
      getConnectedSpy.mockResolvedValue([
        { type: 'coinbase', namespaces: ['eip155'] },
        { type: 'walletconnect', namespaces: ['eip155'] }
      ]);

      await createAppKit(adapter, { extraConnectors: [coinbase] });

      expect(removeConnectedSpy).toHaveBeenCalledTimes(1);
      expect(removeConnectedSpy).toHaveBeenCalledWith('coinbase');
      expect(ConnectionsController.state.isConnected).toBe(true);
    });
  });

  describe('switchNetwork', () => {
    it('only changes the default network when not connected', async () => {
      const appKit = await createAppKit(adapter);

      await appKit.switchNetwork(polygon);

      expect(adapter.switchNetwork).not.toHaveBeenCalled();
      expect(OptionsController.state.defaultNetwork?.id).toBe(137);
    });

    it('switches through the adapter and updates the active network when connected', async () => {
      const appKit = await createAppKit(adapter);
      await appKit.connect();

      await appKit.switchNetwork('eip155:137');

      expect(adapter.switchNetwork).toHaveBeenCalledWith(expect.objectContaining({ id: 137 }));
      expect(ConnectionsController.state.activeNetwork?.id).toBe(137);
    });

    it('keeps the current network when the wallet rejects the switch', async () => {
      const appKit = await createAppKit(adapter);
      await appKit.connect();
      adapter.switchNetwork.mockRejectedValueOnce(new Error('User rejected'));

      await expect(appKit.switchNetwork(polygon)).rejects.toThrow('User rejected');

      expect(ConnectionsController.state.activeNetwork?.id).toBe(1);
    });

    it('rejects an unknown network', async () => {
      const appKit = await createAppKit(adapter);

      await expect(appKit.switchNetwork('eip155:999' as any)).rejects.toThrow('Network not found');
    });
  });

  describe('disconnect', () => {
    it('closes the session, clears the connection and the stored connector', async () => {
      const appKit = await createAppKit(adapter);
      await appKit.connect();

      await appKit.disconnect();

      expect(provider().disconnect).toHaveBeenCalledTimes(1);
      expect(ConnectionsController.state.isConnected).toBe(false);
      expect(ConnectionsController.state.connections.size).toBe(0);
      expect(adapter.connector).toBeUndefined();
      expect(removeConnectedSpy).toHaveBeenCalledWith('walletconnect');
      expect(RouterController.state.view).toBe('Connect');
    });

    it('ends up disconnected and reports the error when the wallet fails to disconnect', async () => {
      const appKit = await createAppKit(adapter);
      await appKit.connect();
      provider().disconnect.mockRejectedValueOnce(new Error('Relay unreachable'));
      const sendEventSpy = jest.spyOn(EventsController, 'sendEvent');

      await appKit.disconnect();

      expect(provider().disconnect).toHaveBeenCalledTimes(1);
      expect(ConnectionsController.state.isConnected).toBe(false);
      expect(ConnectionsController.state.connections.size).toBe(0);
      expect(adapter.connector).toBeUndefined();
      expect(storage.removeItem).toHaveBeenCalledWith(SafeStorageKeys.ACTIVE_NAMESPACE);
      expect(removeConnectedSpy).toHaveBeenCalledWith('walletconnect');
      expect(RouterController.state.view).toBe('Connect');
      expect(sendEventSpy).toHaveBeenCalledWith(
        expect.objectContaining({ event: 'DISCONNECT_ERROR' })
      );
      expect(sendEventSpy).not.toHaveBeenCalledWith(
        expect.objectContaining({ event: 'DISCONNECT_SUCCESS' })
      );
    });
  });

  describe('SIWX', () => {
    // A SIWX plugin that keeps its sessions in memory
    // `signOutOnDisconnect` is left out of the config when not passed, like an app that doesn't set it
    const createSiwx = ({
      required = false,
      signOutOnDisconnect
    }: { required?: boolean; signOutOnDisconnect?: boolean } = {}) => {
      let sessions: unknown[] = [];
      const siwx = {
        getRequired: () => required,
        ...(signOutOnDisconnect !== undefined && { signOutOnDisconnect }),
        getSessions: async () => sessions,
        setSessions: async (next: unknown[]) => {
          sessions = next;
        }
      };

      return {
        siwx: siwx as unknown as AppKitConfig['siwx'],
        signIn: () => {
          sessions = [{ data: { accountAddress: ADDRESS, chainId: 'eip155:1' } }];
        },
        getSessions: () => sessions
      };
    };

    it('disconnects when the modal is closed without signing in and SIWX is required', async () => {
      const { siwx } = createSiwx({ required: true, signOutOnDisconnect: false });
      const appKit = await createAppKit(adapter, { siwx });
      await appKit.connect();

      await appKit.close();

      expect(ConnectionsController.state.isConnected).toBe(false);
      expect(removeConnectedSpy).toHaveBeenCalledWith('walletconnect');
    });

    it('stays connected when the modal is closed after signing in and SIWX is required', async () => {
      const { siwx, signIn } = createSiwx({ required: true, signOutOnDisconnect: false });
      const appKit = await createAppKit(adapter, { siwx });
      await appKit.connect();
      signIn();

      await appKit.close();

      expect(ConnectionsController.state.isConnected).toBe(true);
      expect(ModalController.state.open).toBe(false);
    });

    it('stays connected when the modal is closed without signing in and SIWX is optional', async () => {
      const { siwx } = createSiwx({ required: false, signOutOnDisconnect: false });
      const appKit = await createAppKit(adapter, { siwx });
      await appKit.connect();

      await appKit.close();

      expect(ConnectionsController.state.isConnected).toBe(true);
    });

    it('signs out on disconnect when signOutOnDisconnect is set', async () => {
      const { siwx, signIn, getSessions } = createSiwx({ signOutOnDisconnect: true });
      const appKit = await createAppKit(adapter, { siwx });
      await appKit.connect();
      signIn();

      await appKit.disconnect();

      expect(getSessions()).toEqual([]);
    });

    it('keeps the SIWX sessions on disconnect when signOutOnDisconnect is false', async () => {
      const { siwx, signIn, getSessions } = createSiwx({ signOutOnDisconnect: false });
      const appKit = await createAppKit(adapter, { siwx });
      await appKit.connect();
      signIn();

      await appKit.disconnect();

      expect(getSessions()).toHaveLength(1);
    });

    it('signs out on disconnect when the SIWX config leaves signOutOnDisconnect out', async () => {
      const { siwx, signIn, getSessions } = createSiwx();
      const appKit = await createAppKit(adapter, { siwx });
      await appKit.connect();
      signIn();

      await appKit.disconnect();

      expect(getSessions()).toEqual([]);
    });
  });

  describe('setup', () => {
    it('rejects two adapters for the same namespace', () => {
      expect(
        () =>
          new AppKit({
            projectId: 'test-project-id',
            metadata: { name: 'Test', description: 'Test', url: 'https://test.com', icons: [] },
            adapters: [new FakeAdapter('eip155'), new FakeAdapter('eip155')],
            networks: [mainnet],
            storage
          })
      ).toThrow(/Duplicate adapter for namespace 'eip155'/);
    });

    it('makes the defaultNetwork namespace active on first launch', async () => {
      const solanaMainnet = {
        id: '5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp',
        name: 'Solana',
        chainNamespace: 'solana',
        caipNetworkId: 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp',
        nativeCurrency: { name: 'Solana', symbol: 'SOL', decimals: 9 },
        rpcUrls: { default: { http: ['https://rpc.test'] } }
      } as unknown as AppKitNetwork;
      // First launch: nothing stored and nothing left from other tests
      ConnectionsController.setActiveNamespace(undefined);
      OptionsController.setDefaultNetwork(undefined);

      await createAppKit(adapter, {
        adapters: [adapter, new FakeAdapter('solana')],
        networks: [mainnet, polygon, solanaMainnet],
        defaultNetwork: solanaMainnet
      });

      expect(OptionsController.state.defaultNetwork?.caipNetworkId).toBe(
        solanaMainnet.caipNetworkId
      );
      expect(ConnectionsController.state.activeNamespace).toBe('solana');
    });
  });
});
