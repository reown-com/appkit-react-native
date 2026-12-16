/**
 * The WalletConnect namespaces AppKit asks the wallet for, built from the app's networks and its
 * `universalProviderConfigOverride`.
 */
import {
  solana,
  solanaDevnet,
  type AppKitNetwork,
  type UniversalProviderConfigOverride
} from '@reown/appkit-common-react-native';

import { DEFAULT_METHODS, WcHelpersUtil } from '../../utils/HelpersUtil';

const evmNetwork = (id: number, rpcUrl: string) =>
  ({
    id,
    name: `Chain ${id}`,
    chainNamespace: 'eip155',
    caipNetworkId: `eip155:${id}`,
    nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
    rpcUrls: { default: { http: [rpcUrl] } }
  }) as unknown as AppKitNetwork;

const mainnet = evmNetwork(1, 'https://mainnet.rpc.test');
const polygon = evmNetwork(137, 'https://polygon.rpc.test');

const DEFAULT_EVENTS = ['accountsChanged', 'chainChanged'];

describe('WcHelpersUtil.createNamespaces', () => {
  it('builds one namespace per chain namespace with its chains, RPC URLs and default methods', () => {
    const namespaces = WcHelpersUtil.createNamespaces([mainnet, polygon, solana]);

    expect(namespaces).toEqual({
      eip155: {
        chains: ['eip155:1', 'eip155:137'],
        rpcMap: { 1: 'https://mainnet.rpc.test', 137: 'https://polygon.rpc.test' },
        methods: DEFAULT_METHODS.eip155,
        events: DEFAULT_EVENTS
      },
      solana: {
        chains: [solana.caipNetworkId, solana.deprecatedCaipNetworkId],
        rpcMap: { [solana.id]: solana.rpcUrls.default.http[0] },
        methods: DEFAULT_METHODS.solana,
        events: DEFAULT_EVENTS
      }
    });
  });

  it('also asks for the deprecated chain id of Solana devnet', () => {
    const namespaces = WcHelpersUtil.createNamespaces([solanaDevnet]);

    expect(namespaces['solana']?.chains).toEqual([
      solanaDevnet.caipNetworkId,
      solanaDevnet.deprecatedCaipNetworkId
    ]);
  });

  it('replaces the methods, chains and events of the overridden namespace only', () => {
    const override: UniversalProviderConfigOverride = {
      methods: { eip155: ['personal_sign'] },
      chains: { eip155: ['eip155:1'] },
      events: { eip155: ['accountsChanged'] }
    };

    const namespaces = WcHelpersUtil.createNamespaces([mainnet, polygon, solana], override);

    expect(namespaces['eip155']).toEqual({
      methods: ['personal_sign'],
      chains: ['eip155:1'],
      events: ['accountsChanged'],
      // rpcMap is not overridden, so it keeps both networks
      rpcMap: { 1: 'https://mainnet.rpc.test', 137: 'https://polygon.rpc.test' }
    });
    expect(namespaces['solana']).toEqual(WcHelpersUtil.createNamespaces([solana])['solana']);
  });

  it('replaces the whole rpcMap of a namespace with the overridden RPC URLs', () => {
    const namespaces = WcHelpersUtil.createNamespaces([mainnet, polygon, solana], {
      rpcMap: { 'eip155:1': 'https://custom.rpc.test' }
    });

    expect(namespaces['eip155']?.rpcMap).toEqual({ 1: 'https://custom.rpc.test' });
    expect(namespaces['solana']?.rpcMap).toEqual({ [solana.id]: solana.rpcUrls.default.http[0] });
  });

  it('adds a namespace that only the override asks for, with that namespace default methods', () => {
    const bitcoinChain = 'bip122:000000000019d6689c085ae165831e93';

    const namespaces = WcHelpersUtil.createNamespaces([mainnet], {
      chains: { bip122: [bitcoinChain] }
    });

    expect(namespaces['bip122']).toEqual({
      chains: [bitcoinChain],
      methods: DEFAULT_METHODS.bip122,
      events: DEFAULT_EVENTS,
      rpcMap: {}
    });
    expect(namespaces['eip155']?.chains).toEqual(['eip155:1']);
  });
});
