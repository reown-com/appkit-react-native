/**
 * EVM wallet fake for controller and view flow tests. Not part of the public API.
 *
 * It is a real EVMAdapter with only the wallet provider faked, so the adapter code that
 * builds the RPC requests runs as in the app, and tests check the requests the wallet got.
 */
// Imported by package name, so every package's tests get the same class declarations they use
import { EVMAdapter, type AppKitNetwork, type Provider } from '@reown/appkit-common-react-native';

export type WalletRequest = { method: string; params: any[]; chainId?: string };

export const mainnet: AppKitNetwork = {
  id: 1,
  name: 'Ethereum',
  nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
  rpcUrls: { default: { http: ['https://rpc.example'] } },
  chainNamespace: 'eip155',
  caipNetworkId: 'eip155:1'
};

/**
 * Records every wallet request. `eth_estimateGas` answers 60,000 gas and `eth_sendTransaction`
 * answers `0xtxhash`, or throws `rejectWith` when a test sets it.
 */
export class TestEvmAdapter extends EVMAdapter {
  public walletRequests: WalletRequest[] = [];
  public rejectWith?: unknown;

  private provider = {
    request: async ({ method, params }: { method: string; params: any[] }, chainId?: string) => {
      this.walletRequests.push({ method, params, chainId });
      if (method === 'eth_estimateGas') return '0xea60'; // 60,000
      if (method === 'eth_sendTransaction') {
        if (this.rejectWith) throw this.rejectWith;

        return '0xtxhash';
      }

      return undefined;
    }
  } as unknown as Provider;

  constructor() {
    super({ supportedNamespace: 'eip155', adapterType: 'wagmi' });
  }

  override getProvider() {
    return this.provider;
  }

  sentTransactions() {
    return this.walletRequests.filter(r => r.method === 'eth_sendTransaction');
  }

  async disconnect() {}
  getSupportedNamespace() {
    return 'eip155' as const;
  }
  async getBalance() {
    return { amount: '0', symbol: 'ETH' };
  }
  getAccounts() {
    return undefined;
  }
  async switchNetwork() {}
}
