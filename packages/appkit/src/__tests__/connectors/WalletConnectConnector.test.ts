import UniversalProvider from '@walletconnect/universal-provider';
import type { Storage } from '@reown/appkit-common-react-native';
import { OptionsController, WcController } from '@reown/appkit-core-react-native';

import { WalletConnectConnector } from '../../connectors/WalletConnectConnector';
import { SIWXUtil } from '../../utils/SIWXUtil';

jest.mock('@walletconnect/universal-provider', () => ({
  __esModule: true,
  default: { init: jest.fn() }
}));

const storage: Storage = {
  getKeys: jest.fn().mockResolvedValue([]),
  getEntries: jest.fn().mockResolvedValue([]),
  getItem: jest.fn().mockResolvedValue(undefined),
  setItem: jest.fn().mockResolvedValue(undefined),
  removeItem: jest.fn().mockResolvedValue(undefined)
};

const metadata = {
  name: 'Test',
  description: 'Test',
  url: 'https://test.com',
  icons: []
};

const ACCOUNT = 'eip155:1:0x1234567890123456789012345678901234567890';

const createSession = (overrides: Record<string, unknown> = {}) => ({
  topic: 'session-topic',
  namespaces: {
    eip155: { accounts: [ACCOUNT], chains: ['eip155:1'], methods: [], events: [] }
  },
  peer: { metadata: { name: 'Test Wallet', icons: ['https://wallet.test/icon.png'] } },
  ...overrides
});

// A UniversalProvider stand-in with real event handling. Like EventEmitter, it keeps a
// listener registered twice twice, and `off` removes only its latest registration, so
// listenerCount exposes double registration.
const createUniversalProvider = (session?: ReturnType<typeof createSession>) => {
  const listeners = new Map<string, Array<(arg: unknown) => void>>();
  const provider = {
    session,
    on: jest.fn((event: string, fn: (arg: unknown) => void) => {
      listeners.set(event, [...(listeners.get(event) ?? []), fn]);
    }),
    off: jest.fn((event: string, fn: (arg: unknown) => void) => {
      const list = listeners.get(event) ?? [];
      const index = list.lastIndexOf(fn);
      if (index > -1) {
        list.splice(index, 1);
      }
    }),
    emit: (event: string, arg: unknown) => [...(listeners.get(event) ?? [])].forEach(fn => fn(arg)),
    listenerCount: (event: string) => listeners.get(event)?.length ?? 0,
    connect: jest.fn(),
    disconnect: jest.fn(),
    request: jest.fn().mockResolvedValue('0xresult'),
    setDefaultChain: jest.fn(),
    rpcProviders: { eip155: { getDefaultChain: jest.fn(() => '1') } } as Record<
      string,
      { getDefaultChain: () => string }
    >
  };
  provider.connect.mockImplementation(async () => {
    provider.session = createSession();

    return provider.session;
  });

  return provider;
};

describe('WalletConnectConnector flows', () => {
  const initConnector = async (session?: ReturnType<typeof createSession>) => {
    const provider = createUniversalProvider(session);
    (UniversalProvider.init as jest.Mock).mockResolvedValue(provider);
    const connector = new WalletConnectConnector({ projectId: 'test-project-id' });
    await connector.init({ storage, metadata });

    return { connector, provider };
  };

  beforeEach(() => {
    jest.clearAllMocks();
    WcController.resetState();
    OptionsController.setSiwx(undefined);
  });

  it('throws when the provider is used before init', () => {
    const connector = new WalletConnectConnector({ projectId: 'test-project-id' });

    expect(() => connector.getProvider()).toThrow('Provider not initialized');
  });

  describe('restore', () => {
    it('restores the stored session on init', async () => {
      const { connector } = await initConnector(
        createSession({
          sessionProperties: { smartAccounts: JSON.stringify([ACCOUNT]) }
        })
      );

      expect(connector.getNamespaces()).toEqual(createSession().namespaces);
      expect(connector.getWalletInfo()).toEqual(
        expect.objectContaining({
          name: 'Test Wallet',
          icon: 'https://wallet.test/icon.png',
          type: 'walletconnect'
        })
      );
      expect(connector.getProperties()).toEqual(
        expect.objectContaining({ smartAccounts: [ACCOUNT], sessionTopic: 'session-topic' })
      );
      expect(connector.getChainId('eip155')).toBe('eip155:1');
    });

    it('has no namespaces when there is no stored session', async () => {
      const { connector } = await initConnector();

      expect(connector.getNamespaces()).toEqual({});
      expect(connector.getChainId('eip155')).toBeUndefined();
    });

    it('reuses the provider when init runs again', async () => {
      const { connector } = await initConnector();

      await connector.init({ storage, metadata });

      expect(UniversalProvider.init).toHaveBeenCalledTimes(1);
    });
  });

  describe('connect', () => {
    const namespaces = {
      eip155: { chains: ['eip155:1'], methods: [], events: [], rpcMap: {} }
    } as any;

    it('shares the pairing uri and returns the approved namespaces', async () => {
      const { connector, provider } = await initConnector();
      provider.connect.mockImplementationOnce(async () => {
        provider.emit('display_uri', 'wc:pairing-uri');
        provider.session = createSession();

        return provider.session;
      });

      const approved = await connector.connect({
        namespaces,
        defaultNetwork: { caipNetworkId: 'eip155:1' } as any
      });

      expect(WcController.state.wcUri).toBe('wc:pairing-uri');
      expect(approved).toEqual(createSession().namespaces);
      expect(provider.connect).toHaveBeenCalledWith({ optionalNamespaces: namespaces });
      expect(provider.setDefaultChain).toHaveBeenCalledWith('eip155:1');
      expect(connector.getWalletInfo()?.name).toBe('Test Wallet');
      expect(provider.listenerCount('display_uri')).toBe(0);
    });

    it('removes the display_uri listener when the connection fails', async () => {
      const { connector, provider } = await initConnector();
      provider.connect.mockRejectedValueOnce(new Error('No internet connection'));

      await expect(connector.connect({ namespaces })).rejects.toThrow('No internet connection');

      expect(provider.listenerCount('display_uri')).toBe(0);
    });

    it('authenticates in one step when SIWX is set and only EVM is requested', async () => {
      const { connector, provider } = await initConnector();
      OptionsController.setSiwx({} as any);
      const authSpy = jest
        .spyOn(SIWXUtil, 'universalProviderAuthenticate')
        .mockResolvedValue(createSession() as any);

      await connector.connect({ namespaces });

      expect(authSpy).toHaveBeenCalledWith(
        expect.objectContaining({ chains: ['eip155:1'], universalProvider: provider })
      );
      expect(provider.connect).not.toHaveBeenCalled();
      authSpy.mockRestore();
    });

    it('connects without one-step auth when more than EVM is requested', async () => {
      const { connector, provider } = await initConnector();
      OptionsController.setSiwx({} as any);
      const authSpy = jest.spyOn(SIWXUtil, 'universalProviderAuthenticate');

      await connector.connect({
        namespaces: {
          ...namespaces,
          solana: { chains: [], methods: [], events: [], rpcMap: {} }
        }
      });

      expect(authSpy).not.toHaveBeenCalled();
      expect(provider.connect).toHaveBeenCalled();
      authSpy.mockRestore();
    });
  });

  describe('namespace provider', () => {
    it("sends requests to the namespace's current chain", async () => {
      const { connector, provider } = await initConnector(createSession());
      provider.rpcProviders['eip155']!.getDefaultChain = jest.fn(() => '137');

      await connector.getProvider('eip155').request({ method: 'eth_chainId' });

      expect(provider.request).toHaveBeenCalledWith({ method: 'eth_chainId' }, 'eip155:137');
    });

    it('uses the chain passed to the request when there is one', async () => {
      const { connector, provider } = await initConnector(createSession());

      await connector.getProvider('eip155').request({ method: 'eth_chainId' }, 'eip155:10');

      expect(provider.request).toHaveBeenCalledWith({ method: 'eth_chainId' }, 'eip155:10');
    });

    it('subscribes to the same underlying provider', async () => {
      const { connector, provider } = await initConnector(createSession());
      const listener = jest.fn();

      connector.getProvider('eip155').on('chainChanged', listener);
      provider.emit('chainChanged', '137');
      connector.getProvider('eip155').off('chainChanged', listener);
      provider.emit('chainChanged', '10');

      expect(listener).toHaveBeenCalledTimes(1);
    });
  });

  describe('switchNetwork', () => {
    it('sets the default chain from the CAIP id, or builds an EVM one from the id', async () => {
      const { connector, provider } = await initConnector(createSession());

      await connector.switchNetwork({ id: 137, caipNetworkId: 'eip155:137' } as any);
      await connector.switchNetwork({ id: 10 } as any);

      expect(provider.setDefaultChain).toHaveBeenNthCalledWith(1, 'eip155:137');
      expect(provider.setDefaultChain).toHaveBeenNthCalledWith(2, 'eip155:10');
    });
  });

  describe('disconnect while the wallet is unreachable', () => {
    const KEY = '@appkit/walletconnect/pending_disconnects';
    const OFFLINE = new Error('No internet connection detected');

    // Storage that keeps values, so a "restart" (a second connector) reads what the first saved
    const createMemoryStorage = () => {
      const items = new Map<string, unknown>();

      return {
        items,
        storage: {
          getKeys: jest.fn(async () => [...items.keys()]),
          getEntries: jest.fn(async () => [...items.entries()]),
          getItem: jest.fn(async (key: string) => items.get(key)),
          setItem: jest.fn(async (key: string, value: unknown) => {
            items.set(key, value);
          }),
          removeItem: jest.fn(async (key: string) => {
            items.delete(key);
          })
        } as Storage
      };
    };

    // Like WalletConnect's sign-client: the session is only deleted once the wallet is told
    const createClient = (topics: string[]) => {
      // Only WalletConnect's real event name counts, so listening to the wrong one fails
      const relayerListeners: Array<() => void> = [];
      const client = {
        session: { keys: [...topics] },
        online: false,
        disconnect: jest.fn(async ({ topic }: { topic: string }) => {
          if (!client.online) throw OFFLINE;
          client.session.keys = client.session.keys.filter(t => t !== topic);
        }),
        core: {
          relayer: {
            on: jest.fn((event: string, fn: () => void) => {
              if (event === 'relayer_connect') relayerListeners.push(fn);
            })
          }
        },
        // The relay connects again (e.g. the network is back)
        reconnect: async () => {
          client.online = true;
          relayerListeners.forEach(fn => fn());
          await new Promise(resolve => setImmediate(resolve));
        }
      };

      return client;
    };

    const initWithClient = async (
      storageItems: ReturnType<typeof createMemoryStorage>,
      client: ReturnType<typeof createClient>
    ) => {
      const provider = Object.assign(createUniversalProvider(createSession()), { client });
      // UniversalProvider.disconnect goes through the client, so it fails the same way
      provider.disconnect.mockImplementation(async () => {
        await client.disconnect({ topic: provider.session!.topic });
      });
      (UniversalProvider.init as jest.Mock).mockResolvedValue(provider);
      const connector = new WalletConnectConnector({ projectId: 'test-project-id' });
      await connector.init({ storage: storageItems.storage, metadata });
      await new Promise(resolve => setImmediate(resolve));

      return { connector, provider };
    };

    it('remembers the session and ends it once the relay connects again', async () => {
      const memory = createMemoryStorage();
      const client = createClient(['session-topic']);
      const { connector, provider } = await initWithClient(memory, client);

      // Offline: the error still reaches AppKit, which cleans up its own state
      await expect(connector.disconnect()).rejects.toThrow(OFFLINE);
      expect(memory.items.get(KEY)).toEqual(['session-topic']);
      expect(client.session.keys).toEqual(['session-topic']);

      await client.reconnect();

      // The wallet is told now, and nothing is left pending
      expect(client.disconnect).toHaveBeenLastCalledWith({
        topic: 'session-topic',
        reason: { code: 6000, message: 'User disconnected.' }
      });
      expect(client.session.keys).toEqual([]);
      expect(memory.items.has(KEY)).toBe(false);
      expect(provider.session).toBeUndefined();
    });

    it('keeps the session pending while the wallet is still unreachable', async () => {
      const memory = createMemoryStorage();
      const client = createClient(['session-topic']);
      const { connector } = await initWithClient(memory, client);
      await expect(connector.disconnect()).rejects.toThrow(OFFLINE);

      // A retry while still offline (e.g. the user starts a new connection) fails again
      client.disconnect.mockClear();
      await connector.connect({}).catch(() => {});
      await new Promise(resolve => setImmediate(resolve));

      expect(client.disconnect).toHaveBeenCalledWith(
        expect.objectContaining({ topic: 'session-topic' })
      );
      expect(memory.items.get(KEY)).toEqual(['session-topic']);
    });

    it('retries again when the relay connects during a retry that is still running', async () => {
      const memory = createMemoryStorage();
      const client = createClient(['session-topic']);
      const { connector } = await initWithClient(memory, client);
      await expect(connector.disconnect()).rejects.toThrow(OFFLINE);

      // A retry starts while offline and is still waiting when the relay connects
      let failAttempt!: () => void;
      client.disconnect.mockImplementationOnce(
        () =>
          new Promise<void>((_, reject) => {
            failAttempt = () => reject(OFFLINE);
          })
      );
      connector.connect({}).catch(() => {});
      await new Promise(resolve => setImmediate(resolve));
      await client.reconnect();

      // That attempt fails, but the relay is back, so the session is ended right away
      failAttempt();
      for (let i = 0; i < 5; i++) await new Promise(resolve => setImmediate(resolve));

      expect(client.session.keys).toEqual([]);
      expect(memory.items.has(KEY)).toBe(false);
    });

    it('ends a pending session on the next app launch', async () => {
      const memory = createMemoryStorage();
      memory.items.set(KEY, ['old-topic']);
      const client = createClient(['old-topic']);
      client.online = true;

      await initWithClient(memory, client);

      expect(client.disconnect).toHaveBeenCalledWith(
        expect.objectContaining({ topic: 'old-topic' })
      );
      expect(client.session.keys).toEqual([]);
      expect(memory.items.has(KEY)).toBe(false);
    });

    it('drops a pending session that already ended without sending anything', async () => {
      const memory = createMemoryStorage();
      memory.items.set(KEY, ['expired-topic']);
      const client = createClient([]);
      client.online = true;

      await initWithClient(memory, client);

      expect(client.disconnect).not.toHaveBeenCalled();
      expect(memory.items.has(KEY)).toBe(false);
    });
  });

  describe('with a session left from an earlier connection', () => {
    const PENDING_KEY = '@appkit/walletconnect/pending_disconnects';
    const TOPIC_KEY = '@appkit/walletconnect/session_topic';
    const SOLANA_ACCOUNT = 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp:C8MEsample';

    // An older Trust Wallet session (EVM) and the newer one the user connected last (Solana)
    const trustSession = createSession({
      topic: 'trust-topic',
      expiry: 1_000,
      peer: { metadata: { name: 'Trust Wallet', icons: [] } }
    });
    const sampleSession = createSession({
      topic: 'sample-topic',
      expiry: 2_000,
      namespaces: {
        solana: { accounts: [SOLANA_ACCOUNT], chains: [], methods: [], events: [] }
      },
      peer: { metadata: { name: 'Sample Wallet', icons: [] } }
    });

    const createStorage = (initial: Record<string, unknown> = {}) => {
      const items = new Map<string, unknown>(Object.entries(initial));

      return {
        items,
        storage: {
          getKeys: jest.fn(async () => [...items.keys()]),
          getEntries: jest.fn(async () => [...items.entries()]),
          getItem: jest.fn(async (key: string) => items.get(key)),
          setItem: jest.fn(async (key: string, value: unknown) => {
            items.set(key, value);
          }),
          removeItem: jest.fn(async (key: string) => {
            items.delete(key);
          })
        } as Storage
      };
    };

    // Like WalletConnect: sessions in storage order, and the provider restores the first one
    const createProviderWith = (sessions: Array<ReturnType<typeof createSession>>) => {
      const stored = new Map(sessions.map(session => [session.topic, session]));
      const client = {
        session: {
          getAll: () => [...stored.values()],
          get keys() {
            return [...stored.keys()];
          }
        },
        disconnect: jest.fn(async ({ topic }: { topic: string }) => {
          stored.delete(topic);
        }),
        core: { relayer: { on: jest.fn() } }
      };
      const provider = Object.assign(createUniversalProvider(sessions[0]), {
        client,
        // Builds a chain provider for each namespace of the current session
        createProviders: jest.fn(() => {
          Object.keys(provider.session?.namespaces ?? {}).forEach(namespace => {
            provider.rpcProviders[namespace] = { getDefaultChain: jest.fn(() => '1') };
          });
        })
      });
      provider.rpcProviders = {};
      provider.createProviders();
      provider.createProviders.mockClear();

      return { provider, client, stored };
    };

    const init = async (
      provider: ReturnType<typeof createProviderWith>['provider'],
      storageItems = createStorage()
    ) => {
      (UniversalProvider.init as jest.Mock).mockResolvedValue(provider);
      const connector = new WalletConnectConnector({ projectId: 'test-project-id' });
      await connector.init({ storage: storageItems.storage, metadata });
      await new Promise(resolve => setImmediate(resolve));

      return connector;
    };

    it('uses the session connected last after a relaunch, and ends the older one', async () => {
      const { provider, client, stored } = createProviderWith([trustSession, sampleSession]);

      const connector = await init(provider);

      expect(connector.getWalletInfo()?.name).toBe('Sample Wallet');
      expect(provider.session?.topic).toBe('sample-topic');
      // Requests go to the Solana session, not to the old EVM one
      expect(Object.keys(connector.getNamespaces())).toEqual(['solana']);
      expect(Object.keys(provider.rpcProviders)).toEqual(['solana']);
      // Trust Wallet is told its session ended
      expect(client.disconnect).toHaveBeenCalledWith(
        expect.objectContaining({ topic: 'trust-topic' })
      );
      expect([...stored.keys()]).toEqual(['sample-topic']);
    });

    it("doesn't switch to a session the user already disconnected", async () => {
      // The newer session was disconnected while offline and is only waiting to tell the wallet
      const { provider, client, stored } = createProviderWith([trustSession, sampleSession]);
      const memory = createStorage({ [PENDING_KEY]: ['sample-topic'] });

      const connector = await init(provider, memory);

      expect(connector.getWalletInfo()?.name).toBe('Trust Wallet');
      expect(provider.session?.topic).toBe('trust-topic');
      expect(client.disconnect).toHaveBeenCalledWith(
        expect.objectContaining({ topic: 'sample-topic' })
      );
      expect([...stored.keys()]).toEqual(['trust-topic']);
    });

    it('ends the session left from before when a new wallet connects', async () => {
      const { provider, client, stored } = createProviderWith([trustSession]);
      const connector = await init(provider);
      provider.connect.mockImplementation(async () => {
        stored.set(sampleSession.topic, sampleSession);
        provider.session = sampleSession;

        return sampleSession;
      });

      await connector.connect({ namespaces: {} as any });
      await new Promise(resolve => setImmediate(resolve));

      expect(connector.getWalletInfo()?.name).toBe('Sample Wallet');
      expect(client.disconnect).toHaveBeenCalledWith(
        expect.objectContaining({ topic: 'trust-topic' })
      );
      expect([...stored.keys()]).toEqual(['sample-topic']);
    });

    it('keeps the session connected last even when a wallet extended an older one', async () => {
      // Trust Wallet extended its session, so it now expires later than the newer one
      const extendedTrust = { ...trustSession, expiry: 5_000 };
      const { provider, client, stored } = createProviderWith([extendedTrust, sampleSession]);
      const memory = createStorage({ [TOPIC_KEY]: 'sample-topic' });

      const connector = await init(provider, memory);

      expect(connector.getWalletInfo()?.name).toBe('Sample Wallet');
      expect(client.disconnect).toHaveBeenCalledWith(
        expect.objectContaining({ topic: 'trust-topic' })
      );
      expect([...stored.keys()]).toEqual(['sample-topic']);
    });

    it('saves the session it connects, so the next launch keeps it', async () => {
      const { provider } = createProviderWith([]);
      const memory = createStorage();
      const connector = await init(provider, memory);
      provider.connect.mockResolvedValue(sampleSession);

      await connector.connect({ namespaces: {} as any });

      expect(memory.items.get(TOPIC_KEY)).toBe('sample-topic');
    });

    it('still connects when ending the old session fails', async () => {
      const { provider, stored } = createProviderWith([trustSession]);
      const memory = createStorage();
      const connector = await init(provider, memory);
      provider.connect.mockImplementation(async () => {
        stored.set(sampleSession.topic, sampleSession);
        provider.session = sampleSession;

        return sampleSession;
      });
      // Storage can't be written (e.g. full or not ready)
      (memory.storage.setItem as jest.Mock).mockRejectedValue(new Error('storage unavailable'));

      await expect(connector.connect({ namespaces: {} as any })).resolves.toEqual(
        sampleSession.namespaces
      );
      expect(connector.getWalletInfo()?.name).toBe('Sample Wallet');
    });

    it('still starts when choosing the session fails', async () => {
      const { provider } = createProviderWith([trustSession, sampleSession]);
      const memory = createStorage();
      // Storage can't be read
      (memory.storage.getItem as jest.Mock).mockRejectedValue(new Error('storage unavailable'));

      const connector = await init(provider, memory);

      // Keeps the session WalletConnect restored
      expect(connector.getWalletInfo()?.name).toBe('Trust Wallet');
    });

    it('leaves a single session as it is', async () => {
      const { provider, client } = createProviderWith([trustSession]);

      const connector = await init(provider);

      expect(connector.getWalletInfo()?.name).toBe('Trust Wallet');
      expect(provider.createProviders).not.toHaveBeenCalled();
      expect(client.disconnect).not.toHaveBeenCalled();
    });
  });
});
