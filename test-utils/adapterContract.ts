/**
 * Behaviour every BlockchainAdapter must keep, whatever chain it serves.
 * Call it from each adapter package's tests: `describeAdapterContract({ ... })`.
 */
import type {
  AdapterType,
  AppKitNetwork,
  BlockchainAdapter,
  CaipAddress,
  ChainNamespace
} from '@reown/appkit-common-react-native';

import { FakeConnector } from './adapterFakes';

export interface AdapterContractOptions {
  name: string;
  createAdapter: () => BlockchainAdapter;
  namespace: ChainNamespace;
  // Two chain references the wallet approved, e.g. ['1', '137'] for EVM
  chains: [string, string];
  // An address the wallet approved on both chains, without the CAIP prefix
  address: string;
  network: AppKitNetwork;
  // A second address the wallet approved on both chains. When given, the account-change case
  // switches to it, so adapters that only report real changes (wagmi) are covered too
  otherAddress?: string;
  // Checked when given
  adapterType?: AdapterType;
  // Titles of cases this adapter is known to fail. They run as it.failing: green while the bug
  // exists, red once it is fixed so the entry gets removed. Each needs a bug report
  knownFailures?: string[];
  // Awaited after init and after each wallet event, for adapters that react asynchronously (wagmi)
  settle?: () => Promise<void>;
}

export function describeAdapterContract({
  name,
  createAdapter,
  namespace,
  chains,
  address,
  network,
  otherAddress,
  adapterType,
  knownFailures = [],
  settle = async () => {}
}: AdapterContractOptions) {
  describe(`${name} adapter contract`, () => {
    const accountsOf = (plainAddress: string) =>
      chains.map(chain => `${namespace}:${chain}:${plainAddress}` as CaipAddress);
    const accounts = [...accountsOf(address), ...(otherAddress ? accountsOf(otherAddress) : [])];
    const it = (title: string, fn: jest.ProvidesCallback) =>
      (knownFailures.includes(title) ? global.it.failing : global.it)(title, fn);

    const setup = async () => {
      const adapter = createAdapter();
      const connector = new FakeConnector({
        namespaces: {
          [namespace]: {
            accounts,
            chains: chains.map(chain => `${namespace}:${chain}`) as any,
            methods: [],
            events: []
          }
        }
      });
      adapter.init({ connector });
      await settle();

      return { adapter, connector, provider: connector.fakeProvider };
    };

    const providerEvents = ['chainChanged', 'accountsChanged', 'disconnect'];

    it('serves its namespace', () => {
      const adapter = createAdapter();

      expect(adapter.getSupportedNamespace()).toBe(namespace);
      if (adapterType) expect(adapter.adapterType).toBe(adapterType);
    });

    it('returns the approved accounts', async () => {
      const { adapter } = await setup();

      expect(adapter.getAccounts()).toEqual(accounts);
    });

    it('listens to the provider once, also when init runs again', async () => {
      const { adapter, connector, provider } = await setup();
      adapter.init({ connector });
      adapter.init({ connector });
      await settle();

      providerEvents.forEach(event => expect(provider.listenerCount(event)).toBe(1));
    });

    it('forwards chain changes to approved chains only', async () => {
      const { adapter, provider } = await setup();
      const listener = jest.fn();
      adapter.on('chainChanged', listener);

      provider.emit('chainChanged', chains[1]);
      provider.emit('chainChanged', 'unapproved-chain');
      await settle();

      expect(listener).toHaveBeenCalledTimes(1);
      expect(listener).toHaveBeenCalledWith({ chainId: chains[1] });
    });

    it('forwards account changes as approved CAIP accounts', async () => {
      const { adapter, provider } = await setup();
      const listener = jest.fn();
      adapter.on('accountsChanged', listener);

      // The wallet moves to the other account, or re-sends the current one
      const incoming = otherAddress ? [otherAddress, address] : [address];
      provider.emit('accountsChanged', incoming);
      await settle();

      expect(listener).toHaveBeenLastCalledWith({ accounts: incoming.flatMap(accountsOf) });
    });

    it('forwards the wallet disconnect once and stops listening', async () => {
      const { adapter, provider } = await setup();
      const listener = jest.fn();
      adapter.on('disconnect', listener);

      provider.emit('disconnect');
      await settle();
      provider.emit('disconnect');
      await settle();

      expect(listener).toHaveBeenCalledTimes(1);
      expect(adapter.connector).toBeUndefined();
      providerEvents.forEach(event => expect(provider.listenerCount(event)).toBe(0));
    });

    it('stops listening to the provider when the connector is removed', async () => {
      const { adapter, provider } = await setup();

      adapter.removeConnector();
      await settle();

      expect(adapter.connector).toBeUndefined();
      providerEvents.forEach(event => expect(provider.listenerCount(event)).toBe(0));
    });

    it('closes the session through the connector', async () => {
      const { adapter, connector } = await setup();

      await adapter.disconnect();

      expect(connector.disconnect).toHaveBeenCalledTimes(1);
    });

    it('rejects switching network and reading balances without a connector', async () => {
      const adapter = createAdapter();

      await expect(adapter.switchNetwork(network)).rejects.toThrow(/connector/i);
      await expect(adapter.getBalance({ network })).rejects.toThrow(/connector/i);
    });
  });
}
