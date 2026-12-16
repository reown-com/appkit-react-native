import { bitcoin, bitcoinTestnet } from '@reown/appkit-common-react-native';

import { describeAdapterContract } from '@shared-test-utils/adapterContract';
import { FakeConnector } from '@shared-test-utils/adapterFakes';
import { BitcoinAdapter } from '../adapter';

const ADDRESS = 'bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq';

describeAdapterContract({
  name: 'BitcoinAdapter',
  createAdapter: () => new BitcoinAdapter(),
  namespace: 'bip122',
  adapterType: 'bip122',
  chains: [String(bitcoin.id), String(bitcoinTestnet.id)],
  address: ADDRESS,
  otherAddress: 'bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh',
  network: bitcoin
});

describe('BitcoinAdapter', () => {
  const setup = () => {
    const adapter = new BitcoinAdapter();
    const connector = new FakeConnector({
      namespaces: {
        bip122: {
          accounts: [`${bitcoin.caipNetworkId}:${ADDRESS}`],
          chains: [bitcoin.caipNetworkId],
          methods: [],
          events: []
        }
      }
    });
    adapter.init({ connector });

    return { adapter, connector, provider: connector.fakeProvider };
  };

  it('switches network through the connector', async () => {
    const { adapter, connector } = setup();

    await adapter.switchNetwork(bitcoinTestnet);

    expect(connector.switchNetwork).toHaveBeenCalledWith(bitcoinTestnet);
  });

  it('returns a hex wallet signature as base64', async () => {
    const { adapter, provider } = setup();
    // Some wallets answer in hex: 65 bytes of 0x1f
    provider.request.mockResolvedValueOnce({ address: ADDRESS, signature: '1f'.repeat(65) });

    const result = await adapter.signMessage(ADDRESS, 'hello', String(bitcoin.id));

    expect(provider.request).toHaveBeenCalledWith(
      {
        method: 'signMessage',
        params: { message: 'hello', account: ADDRESS, address: ADDRESS, protocol: 'ecdsa' }
      },
      bitcoin.caipNetworkId
    );
    expect(result).toBe(`${'Hx8f'.repeat(21)}Hx8=`);
  });

  it('returns a base64 wallet signature unchanged', async () => {
    const { adapter, provider } = setup();
    const signature = Buffer.alloc(65, 0xab).toString('base64');
    provider.request.mockResolvedValueOnce({ address: ADDRESS, signature });

    await expect(adapter.signMessage(ADDRESS, 'hello', String(bitcoin.id))).resolves.toBe(
      signature
    );
  });

  describe('getBalance', () => {
    const originalFetch = global.fetch;
    let fetchMock: jest.Mock;

    const utxo = (value: number, vout: number) => ({
      txid: 'a'.repeat(64),
      vout,
      value,
      status: { confirmed: true, block_height: 1, block_hash: 'b'.repeat(64), block_time: 1 }
    });

    // The mempool.space UTXO endpoint is the boundary: everything after it runs for real
    const respondWith = (body: unknown, ok = true) =>
      fetchMock.mockResolvedValueOnce({
        ok,
        json: async () => body,
        text: async () => (typeof body === 'string' ? body : JSON.stringify(body))
      });

    beforeEach(() => {
      fetchMock = jest.fn();
      global.fetch = fetchMock as unknown as typeof fetch;
    });

    afterEach(() => {
      global.fetch = originalFetch;
    });

    it('adds up the UTXOs of the connected address and reports the balance in BTC', async () => {
      const { adapter } = setup();
      const onBalance = jest.fn();
      adapter.on('balanceChanged', onBalance);
      respondWith([utxo(1000, 0), utxo(2000, 1)]);

      const balance = await adapter.getBalance({ network: bitcoin });

      expect(fetchMock).toHaveBeenCalledWith(`https://mempool.space/api/address/${ADDRESS}/utxo`);
      expect(balance).toEqual({ amount: '0.00003', symbol: 'BTC' });
      expect(onBalance).toHaveBeenCalledTimes(1);
      expect(onBalance).toHaveBeenCalledWith({
        address: `${bitcoin.caipNetworkId}:${ADDRESS}`,
        balance: { amount: '0.00003', symbol: 'BTC' }
      });
    });

    it('reports a zero balance when the address has no UTXOs', async () => {
      const { adapter } = setup();
      const onBalance = jest.fn();
      adapter.on('balanceChanged', onBalance);
      respondWith([]);

      await expect(adapter.getBalance({ network: bitcoin })).resolves.toEqual({
        amount: '0',
        symbol: 'BTC'
      });
      expect(onBalance).toHaveBeenCalledWith({
        address: `${bitcoin.caipNetworkId}:${ADDRESS}`,
        balance: { amount: '0', symbol: 'BTC' }
      });
    });

    it.each([
      ['answers with an error status', () => respondWith('Too Many Requests', false)],
      ['cannot be reached', () => fetchMock.mockRejectedValueOnce(new TypeError('Network error'))]
    ])(
      'falls back to 0.00 without a balanceChanged event when the UTXO API %s',
      async (_case, fail) => {
        const { adapter } = setup();
        const onBalance = jest.fn();
        adapter.on('balanceChanged', onBalance);
        fail();

        await expect(adapter.getBalance({ network: bitcoin })).resolves.toEqual({
          amount: '0.00',
          symbol: 'BTC'
        });
        expect(onBalance).not.toHaveBeenCalled();
      }
    );
  });
});
