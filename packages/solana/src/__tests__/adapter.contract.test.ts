/**
 * @jest-environment node
 */
// The node environment resolves the CommonJS builds of @solana/kit (see SolanaAdapter.test.ts)
import { solana, solanaDevnet } from '@reown/appkit-common-react-native';

import { describeAdapterContract } from '@shared-test-utils/adapterContract';
import { SolanaAdapter } from '../adapter';

const ADDRESS = 'AKnL4NNf3DGWZJS6cPknBuEGnVsV4A4m5tgebLHaRSZ9';

describeAdapterContract({
  name: 'SolanaAdapter',
  createAdapter: () => new SolanaAdapter(),
  namespace: 'solana',
  chains: [String(solana.id), String(solanaDevnet.id)],
  address: ADDRESS,
  network: solana,
  adapterType: 'solana'
});
