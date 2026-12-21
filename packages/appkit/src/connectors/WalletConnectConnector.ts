import { LogController, WcController } from '@reown/appkit-core-react-native';
import UniversalProvider from '@walletconnect/universal-provider';
import {
  SafeStorageKeys,
  WalletConnector,
  type AppKitNetwork,
  type Namespaces,
  type Provider,
  type WalletInfo,
  type ChainNamespace,
  type CaipNetworkId,
  type ConnectOptions,
  type ConnectorInitOptions,
  type Metadata,
  type ConnectionProperties,
  type RequestArguments
} from '@reown/appkit-common-react-native';
import { SIWXUtil } from '../utils/SIWXUtil';

interface WalletConnectConnectorConfig {
  projectId: string;
}

// Same reason as WalletConnect's getSdkError('USER_DISCONNECTED')
const USER_DISCONNECTED = { code: 6000, message: 'User disconnected.' };

export class WalletConnectConnector extends WalletConnector {
  private readonly config: WalletConnectConnectorConfig;
  private retryingDisconnects = false;
  private retryRequested = false;

  constructor(config: WalletConnectConnectorConfig) {
    super({ type: 'walletconnect' });
    this.config = config;
  }

  override async init(ops: ConnectorInitOptions) {
    super.init(ops);

    const provider = await this.getUniversalProvider({
      projectId: this.config.projectId,
      metadata: ops.metadata,
      logger: ops.logger
    });

    this.provider = provider as Provider;

    try {
      await this.useNewestSession(provider);
    } catch (error) {
      // Best effort: the app keeps the session WalletConnect restored, and it's tried again next launch
      LogController.sendError(error, 'WalletConnectConnector.ts', 'useNewestSession');
    }
    await this.restoreSession();

    // A disconnect that failed (e.g. offline) is sent again once the relay connects
    provider.client?.core?.relayer?.on('relayer_connect', () => {
      this.retryPendingDisconnects();
    });
    this.retryPendingDisconnects();
  }

  override async disconnect() {
    const topic = (this.provider as UniversalProvider | undefined)?.session?.topic;

    try {
      await super.disconnect();
    } catch (error) {
      // WalletConnect only deletes the session after the wallet is told, so when that fails (e.g.
      // offline) the session stays alive on both sides. Remember it and end it on the next retry.
      if (topic) {
        await this.updatePendingDisconnects(topics => [...topics, topic]);
      }
      throw error;
    }
  }

  /**
   * WalletConnect restores the oldest stored session, but AppKit uses one at a time. When an older
   * session was never ended (e.g. its disconnect failed), the app would use it instead of the wallet
   * the user connected last. Use the session AppKit connected last and end the others.
   */
  private async useNewestSession(provider: UniversalProvider) {
    const sessions = provider.client?.session?.getAll?.() ?? [];
    if (sessions.length < 2) return;

    // Sessions the user already disconnected are only kept until the wallet is told
    const pending = await this.getPendingDisconnects();
    const candidates = sessions.filter(session => !pending.includes(session.topic));
    if (!candidates.length) return;

    // The session saved on connect. Without one (connected before AppKit saved it), the latest
    // expiry is the best guess: it's set when the session is created, though a wallet can extend it.
    const savedTopic = await this.storage?.getItem<string>(SafeStorageKeys.WC_SESSION_TOPIC);
    const newest =
      candidates.find(session => session.topic === savedTopic) ??
      candidates.reduce((a, b) => (b.expiry > a.expiry ? b : a));
    if (provider.session?.topic !== newest.topic) {
      provider.session = newest;
      // Rebuild the chain providers for the new session (createProviders is private in the types)
      provider.rpcProviders = {};
      (provider as unknown as { createProviders(): void }).createProviders();
    }

    await this.endOtherSessions(newest.topic);
  }

  /** Ends every session except `topic`, telling each wallet (now, or once it's reachable) */
  private async endOtherSessions(topic: string) {
    const provider = this.provider as UniversalProvider;
    const others = (provider.client?.session?.keys ?? []).filter(key => key !== topic);
    if (!others.length) return;

    await this.updatePendingDisconnects(topics => [...topics, ...others]);
    this.retryPendingDisconnects();
  }

  /** Ends the sessions whose disconnect failed earlier. Each one is retried until it succeeds. */
  private async retryPendingDisconnects() {
    // A trigger during a running retry (e.g. the relay connects while it still fails offline)
    // runs it once more, instead of waiting for the next launch or connect
    if (this.retryingDisconnects) {
      this.retryRequested = true;

      return;
    }
    this.retryingDisconnects = true;

    try {
      do {
        this.retryRequested = false;
        await this.sendPendingDisconnects();
      } while (this.retryRequested);
    } finally {
      this.retryingDisconnects = false;
    }
  }

  private async sendPendingDisconnects() {
    try {
      const pending = await this.getPendingDisconnects();
      if (!pending.length) return;

      const provider = this.provider as UniversalProvider;
      const done: string[] = [];

      for (const topic of pending) {
        // Already ended (expired, or deleted by the wallet): nothing left to send
        if (!provider.client.session.keys.includes(topic)) {
          done.push(topic);
          continue;
        }

        try {
          await provider.client.disconnect({ topic, reason: USER_DISCONNECTED });
          done.push(topic);
          if (provider.session?.topic === topic) {
            provider.session = undefined;
          }
        } catch {
          // Still unreachable: keep it for the next retry
        }
      }

      if (done.length) {
        await this.updatePendingDisconnects(topics => topics.filter(t => !done.includes(t)));
      }
    } catch {
      // Storage or client not ready: try again on the next trigger
    }
  }

  private async getPendingDisconnects(): Promise<string[]> {
    const topics = await this.storage?.getItem<string[]>(SafeStorageKeys.WC_PENDING_DISCONNECTS);

    return Array.isArray(topics) ? topics : [];
  }

  private async updatePendingDisconnects(update: (topics: string[]) => string[]) {
    const topics = [...new Set(update(await this.getPendingDisconnects()))];
    if (topics.length) {
      await this.storage?.setItem(SafeStorageKeys.WC_PENDING_DISCONNECTS, topics);
    } else {
      await this.storage?.removeItem(SafeStorageKeys.WC_PENDING_DISCONNECTS);
    }
  }

  override async restoreSession(): Promise<boolean> {
    const provider = this.getProvider() as UniversalProvider;
    if (!provider) {
      return false;
    }

    if (provider.session?.namespaces) {
      this.namespaces = provider.session.namespaces as Namespaces;
    }

    if (provider.session?.sessionProperties) {
      this.properties = {
        ...provider.session.sessionProperties,
        smartAccounts: provider.session.sessionProperties['smartAccounts']
          ? JSON.parse(provider.session.sessionProperties['smartAccounts'])
          : [],
        sessionTopic: provider.session.topic
      };
    }

    if (provider.session?.peer?.metadata) {
      const metadata = provider.session?.peer.metadata;
      if (metadata) {
        this.wallet = {
          ...metadata,
          name: metadata.name,
          icon: metadata.icons?.[0],
          type: 'walletconnect'
        };
      }
    } else {
      this.wallet = {
        name: 'Unknown Wallet',
        type: 'walletconnect'
      };
    }

    return true;
  }

  private async getUniversalProvider({
    projectId,
    metadata,
    logger
  }: {
    projectId: string;
    metadata: Metadata;
    logger?: ConnectorInitOptions['logger'];
  }): Promise<UniversalProvider> {
    if (!this.provider) {
      this.provider = (await UniversalProvider.init({
        projectId,
        metadata,
        storage: this.storage,
        ...(logger !== undefined && { logger })
      })) as Provider;
    }

    return this.provider as UniversalProvider;
  }

  override async connect(opts: ConnectOptions) {
    const { namespaces, defaultNetwork, universalLink } = opts;
    function onUri(uri: string) {
      WcController.setWcUri(uri);
    }

    const provider = this.getProvider() as UniversalProvider;

    // The network is likely back if the user is connecting again
    this.retryPendingDisconnects();

    // @ts-ignore
    provider.on('display_uri', onUri);

    let session: UniversalProvider['session'];

    // SIWE
    const isEVMOnly = Object.keys(namespaces ?? {}).length === 1 && namespaces?.['eip155'];

    try {
      if (isEVMOnly && SIWXUtil.getSIWX()) {
        // 1CA is only supported on EVM

        session = await SIWXUtil.universalProviderAuthenticate({
          universalProvider: this.provider as UniversalProvider,
          chains: namespaces?.['eip155']?.chains ?? [],
          methods: namespaces?.['eip155']?.methods ?? [],
          universalLink
        });
      } else {
        session = await (this.provider as UniversalProvider).connect({
          optionalNamespaces: namespaces
        });
      }
    } finally {
      // Also remove it when the attempt fails, otherwise every failed attempt leaks a listener
      provider.off('display_uri', onUri);
    }

    // Only one session is used at a time, so one left from an earlier connection is ended
    if (session?.topic) {
      try {
        await this.storage?.setItem(SafeStorageKeys.WC_SESSION_TOPIC, session.topic);
        await this.endOtherSessions(session.topic);
      } catch (error) {
        // Best effort: the connection already succeeded, and leftovers are ended on the next launch
        LogController.sendError(error, 'WalletConnectConnector.ts', 'endOtherSessions');
      }
    }

    const metadata = session?.peer?.metadata;
    if (metadata) {
      this.wallet = {
        ...metadata,
        name: metadata?.name,
        icon: metadata?.icons?.[0],
        type: 'walletconnect'
      };
    } else {
      this.wallet = {
        name: 'Unknown Wallet',
        type: 'walletconnect'
      };
    }

    if (defaultNetwork?.caipNetworkId) {
      (this.provider as UniversalProvider).setDefaultChain(defaultNetwork.caipNetworkId);
    }

    if (session?.sessionProperties) {
      this.properties = {
        ...session.sessionProperties,
        smartAccounts: session.sessionProperties['smartAccounts']
          ? JSON.parse(session.sessionProperties['smartAccounts'])
          : [],
        sessionTopic: session.topic
      };
    }

    this.namespaces = session?.namespaces as Namespaces;

    return (session?.namespaces as Namespaces) ?? {};
  }

  override getProvider(namespace?: ChainNamespace): Provider {
    if (!this.provider) {
      throw new Error('WalletConnectConnector: Provider not initialized. Call init() first.');
    }

    const provider = this.provider;

    if (namespace) {
      return {
        ...this.provider,
        connect: async (params?: any) => provider.connect(params) as Promise<any>,
        disconnect: provider.disconnect.bind(provider),
        on: provider.on.bind(provider),
        off: provider.off.bind(provider),
        request: async (args: RequestArguments, chainId?: CaipNetworkId) => {
          const _chainId = this.getChainId(namespace);

          return provider.request(args, chainId || _chainId);
        }
      };
    }

    return this.provider;
  }

  override getNamespaces(): Namespaces {
    const namespaces =
      ((this.provider as UniversalProvider)?.session?.namespaces as Namespaces) ?? {};
    this.namespaces = namespaces;

    return namespaces;
  }

  override getProperties(): ConnectionProperties | undefined {
    return this.properties;
  }

  override switchNetwork(network: AppKitNetwork): Promise<void> {
    if (!network) throw new Error('No network provided');

    let caipNetworkId = network.caipNetworkId ?? `eip155:${network.id}`;

    (this.provider as UniversalProvider).setDefaultChain(caipNetworkId);

    return Promise.resolve();
  }

  override getWalletInfo(): WalletInfo | undefined {
    return this.wallet;
  }

  override getChainId(namespace: ChainNamespace): CaipNetworkId | undefined {
    const namespaces = this.getNamespaces();
    if (!namespaces || !namespaces[namespace]) {
      return undefined;
    }

    const chainId = (this.provider as UniversalProvider).rpcProviders[
      namespace
    ]?.getDefaultChain?.();

    if (!chainId) {
      return undefined;
    }

    return `${namespace}:${chainId}` as CaipNetworkId;
  }
}
