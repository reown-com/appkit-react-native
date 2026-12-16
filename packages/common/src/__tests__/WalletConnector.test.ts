import { WalletConnector, type Namespaces } from '../types/wallet/connector';
import type { Provider } from '../types/blockchain/adapter';
import type { WalletInfo } from '../types/wallet/wallet-info';
import type { ConnectionProperties } from '../types/wallet/connection';

// -- Helpers ------------------------------------------------------------------
// The smallest connector that keeps the base `disconnect` and exposes the session it clears
class TestConnector extends WalletConnector {
  constructor() {
    super({ type: 'walletconnect' });
  }

  setSession(provider: Provider) {
    this.provider = provider;
    this.namespaces = {
      eip155: { accounts: ['eip155:1:0x1'], chains: ['eip155:1'], methods: [], events: [] }
    } as Namespaces;
    this.wallet = { name: 'Test Wallet' } as WalletInfo;
    this.properties = {} as ConnectionProperties;
  }

  connect = jest.fn();
  getProvider = () => this.provider as Provider;
  getNamespaces = () => this.namespaces as Namespaces;
  getChainId = jest.fn();
  getWalletInfo = () => this.wallet;
  getProperties = () => this.properties;
  switchNetwork = jest.fn();
  restoreSession = jest.fn();
}

const createProvider = (disconnect: () => Promise<void>) =>
  ({ disconnect: jest.fn(disconnect) }) as unknown as Provider;

// -- Tests --------------------------------------------------------------------
describe('WalletConnector.disconnect', () => {
  it('clears the session after the wallet disconnects', async () => {
    const connector = new TestConnector();
    const provider = createProvider(async () => {});
    connector.setSession(provider);

    await connector.disconnect();

    expect(provider.disconnect).toHaveBeenCalledTimes(1);
    expect(connector.getNamespaces()).toBeUndefined();
    expect(connector.getWalletInfo()).toBeUndefined();
    expect(connector.getProperties()).toBeUndefined();
  });

  it('clears the session and still throws when the wallet fails to disconnect', async () => {
    const connector = new TestConnector();
    connector.setSession(
      createProvider(async () => {
        throw new Error('Relay unreachable');
      })
    );

    await expect(connector.disconnect()).rejects.toThrow('Relay unreachable');

    expect(connector.getNamespaces()).toBeUndefined();
    expect(connector.getWalletInfo()).toBeUndefined();
    expect(connector.getProperties()).toBeUndefined();
  });
});
