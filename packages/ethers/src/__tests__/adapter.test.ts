import type { AppKitNetwork, CaipAddress } from '@reown/appkit-common-react-native';

import { FakeConnector } from '@shared-test-utils/adapterFakes';
import { EthersAdapter } from '../adapter';
import { formatEther } from '../helpers';

const ADDRESS = '0x1234567890123456789012345678901234567890';
const CAIP_ADDRESS: CaipAddress = `eip155:137:${ADDRESS}`;
const RPC_URL = 'https://polygon-rpc.test';

const polygon = {
  id: 137,
  name: 'Polygon',
  nativeCurrency: { name: 'POL', symbol: 'POL', decimals: 18 },
  rpcUrls: { default: { http: [RPC_URL] } },
  chainNamespace: 'eip155',
  caipNetworkId: 'eip155:137'
} as AppKitNetwork;

describe('formatEther', () => {
  it('converts wei to ether', () => {
    expect(formatEther(1500000000000000000n)).toBe('1.5');
    expect(formatEther(0n)).toBe('0');
  });
});

describe('EthersAdapter getBalance', () => {
  const fetchMock = jest.fn();
  const originalFetch = global.fetch;

  // The RPC node's JSON-RPC answer
  const rpcAnswers = (json: object) =>
    fetchMock.mockResolvedValueOnce({ json: async () => json } as Response);

  const setup = () => {
    const adapter = new EthersAdapter();
    adapter.init({
      connector: new FakeConnector({
        namespaces: {
          eip155: { accounts: [CAIP_ADDRESS], chains: ['eip155:137'], methods: [], events: [] }
        }
      })
    });
    const balanceChanged = jest.fn();
    adapter.on('balanceChanged', balanceChanged);

    return { adapter, balanceChanged };
  };

  beforeEach(() => {
    fetchMock.mockReset();
    global.fetch = fetchMock;
  });

  afterAll(() => {
    global.fetch = originalFetch;
  });

  it('reads the native balance from the network RPC and reports it', async () => {
    const { adapter, balanceChanged } = setup();
    rpcAnswers({ jsonrpc: '2.0', id: 1, result: '0x14d1120d7b160000' }); // 1.5 * 10^18 wei

    const balance = await adapter.getBalance({ network: polygon, address: CAIP_ADDRESS });

    expect(balance).toEqual({ amount: '1.5', symbol: 'POL' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(RPC_URL);
    expect(JSON.parse(init.body)).toMatchObject({
      method: 'eth_getBalance',
      params: [ADDRESS, 'latest']
    });
    expect(balanceChanged).toHaveBeenCalledWith({
      address: CAIP_ADDRESS,
      balance: { amount: '1.5', symbol: 'POL' }
    });
  });

  it.each([
    ['the RPC returns an error', () => rpcAnswers({ error: { message: 'rate limited' } })],
    ['the request fails', () => fetchMock.mockRejectedValueOnce(new Error('Network error'))]
  ])('falls back to 0.00 without reporting a balance when %s', async (_, failRpc) => {
    const { adapter, balanceChanged } = setup();
    failRpc();

    await expect(adapter.getBalance({ network: polygon, address: CAIP_ADDRESS })).resolves.toEqual({
      amount: '0.00',
      symbol: 'POL'
    });
    expect(balanceChanged).not.toHaveBeenCalled();
  });
});
