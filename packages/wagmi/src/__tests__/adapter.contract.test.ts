import type { AppKitNetwork } from '@reown/appkit-common-react-native';
import { mainnet, polygon } from 'viem/chains';

import { describeAdapterContract } from '@shared-test-utils/adapterContract';
import { WagmiAdapter } from '../adapter';

// The `wagmi` package pulls in React; the connector only needs what it re-exports from @wagmi/core
jest.mock('wagmi', () => jest.requireActual('@wagmi/core'));

const ADDRESS = '0x1234567890123456789012345678901234567890';

const polygonNetwork = {
  ...polygon,
  chainNamespace: 'eip155',
  caipNetworkId: `eip155:${polygon.id}`
} as unknown as AppKitNetwork;

describeAdapterContract({
  name: 'WagmiAdapter',
  createAdapter: () => new WagmiAdapter({ networks: [mainnet, polygon], projectId: 'test' }),
  namespace: 'eip155',
  adapterType: 'wagmi',
  chains: [String(mainnet.id), String(polygon.id)],
  address: ADDRESS,
  otherAddress: '0xabcdefabcdefabcdefabcdefabcdefabcdefabcd',
  network: polygonNetwork,
  // Known bug: removeConnector() leaves UniversalConnector's listeners on the provider.
  // Runs as it.failing, so it turns red once the bug is fixed and must be removed from here
  knownFailures: ['stops listening to the provider when the connector is removed'],
  // wagmi connects the AppKit connector and forwards wallet events asynchronously
  settle: () => new Promise(resolve => setTimeout(resolve, 0))
});
