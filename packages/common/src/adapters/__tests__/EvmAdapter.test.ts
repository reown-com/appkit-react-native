import { FakeConnector, FakeProvider } from '@shared-test-utils/adapterFakes';
import { EVMAdapter } from '../EvmAdapter';
import type {
  AppKitNetwork,
  CaipAddress,
  ChainNamespace,
  Provider,
  WalletConnector
} from '../../types';

const FROM = '0x1234567890123456789012345678901234567890';
const RECEIVER = '0xAbCdEfabcdefabcdefabcdefabcdefabcdefABCD';
const TOKEN = '0xdac17f958d2ee523a2206206994597c13d831ec7';
const SPENDER = '0x5555555555555555555555555555555555555555';

const polygon = {
  id: 137,
  name: 'Polygon',
  nativeCurrency: { name: 'POL', symbol: 'POL', decimals: 18 },
  rpcUrls: { default: { http: ['https://rpc.test'] } },
  chainNamespace: 'eip155',
  caipNetworkId: 'eip155:137'
} as AppKitNetwork;

// The abstract parts every real EVM adapter (ethers, wagmi) adds; signing and sending are EVMAdapter's own
class TestEvmAdapter extends EVMAdapter {
  constructor() {
    super({ supportedNamespace: 'eip155', adapterType: 'ethers' });
  }
  async disconnect() {}
  getSupportedNamespace(): ChainNamespace {
    return 'eip155';
  }
  async getBalance() {
    return { amount: '0', symbol: 'POL' };
  }
  getAccounts(): CaipAddress[] | undefined {
    return this.connector?.getNamespaces()['eip155']?.accounts;
  }
  async switchNetwork() {}
}

// A session with an EVM and a Solana wallet, each behind its own provider (like Phantom).
// The EVM provider is only handed out when the eip155 namespace is asked for.
class MultiNamespaceConnector extends FakeConnector {
  public solanaProvider = new FakeProvider();

  override getProvider(namespace?: ChainNamespace): Provider {
    return namespace === 'eip155' ? this.fakeProvider : this.solanaProvider;
  }
}

const setup = () => {
  const adapter = new TestEvmAdapter();
  const connector = new MultiNamespaceConnector({
    namespaces: {
      eip155: {
        accounts: [`eip155:137:${FROM}`],
        chains: ['eip155:137'],
        methods: [],
        events: []
      }
    }
  });
  // FakeConnector is typed against the published entry point, this test against the source files
  adapter.init({ connector: connector as unknown as WalletConnector });

  return { adapter, connector, provider: connector.fakeProvider };
};

// Decodes eth_sendTransaction calldata into its 4-byte selector and 32-byte words
const decodeCall = (data: string) => ({
  selector: data.slice(0, 10),
  words: data.slice(10).match(/.{64}/g)
});
const word = (hex: string) => hex.toLowerCase().replace(/^0x/, '').padStart(64, '0');

describe('EVMAdapter.signMessage', () => {
  it('asks the EVM wallet for personal_sign on the requested chain and returns its signature', async () => {
    const { adapter, connector, provider } = setup();
    provider.request.mockResolvedValueOnce('0xsigned');

    await expect(adapter.signMessage(FROM, 'Sign in to AppKit', '137')).resolves.toBe('0xsigned');

    expect(provider.request).toHaveBeenCalledWith(
      { method: 'personal_sign', params: ['Sign in to AppKit', FROM] },
      'eip155:137'
    );
    expect(connector.solanaProvider.request).not.toHaveBeenCalled();
  });

  it('rejects without asking any wallet when the adapter has no connection', async () => {
    const { adapter, connector, provider } = setup();
    adapter.removeConnector();

    await expect(adapter.signMessage(FROM, 'hello', '137')).rejects.toThrow('No active connector');

    expect(provider.request).not.toHaveBeenCalled();
    expect(connector.solanaProvider.request).not.toHaveBeenCalled();
  });
});

describe('EVMAdapter.sendTransaction', () => {
  it('sends the bigint value as hex wei on the transaction network', async () => {
    const { adapter, provider } = setup();
    provider.request.mockResolvedValueOnce('0xhash');

    const hash = await adapter.sendTransaction({
      address: FROM,
      to: RECEIVER,
      value: 1500000000000000000n as unknown as string,
      data: '0x',
      network: polygon
    });

    expect(hash).toBe('0xhash');
    expect(provider.request).toHaveBeenCalledWith(
      {
        method: 'eth_sendTransaction',
        params: [{ from: FROM, to: RECEIVER, value: '0x14d1120d7b160000', data: '0x', type: '0x0' }]
      },
      'eip155:137'
    );
  });
});

describe('EVMAdapter.estimateGas', () => {
  it('returns the wallet estimate as a bigint', async () => {
    const { adapter, provider } = setup();
    provider.request.mockResolvedValueOnce('0x5208');

    await expect(adapter.estimateGas({ address: FROM, to: TOKEN, data: '0xabcd' })).resolves.toBe(
      21000n
    );
    expect(provider.request).toHaveBeenCalledWith({
      method: 'eth_estimateGas',
      params: [{ from: FROM, to: TOKEN, data: '0xabcd', type: '0x0' }]
    });
  });
});

describe('EVMAdapter.writeContract', () => {
  const send = (
    adapter: TestEvmAdapter,
    data: Partial<Parameters<EVMAdapter['writeContract']>[0]>
  ) =>
    adapter.writeContract({
      tokenAddress: TOKEN,
      receiverAddress: RECEIVER,
      fromAddress: FROM,
      tokenAmount: 1000000n, // 1 USDT, 6 decimals
      method: 'transfer',
      network: polygon,
      ...data
    });

  const sentTransaction = (provider: FakeProvider) => {
    const [[request, chain]] = provider.request.mock.calls;

    return { tx: request.params[0], chain };
  };

  it.each([
    {
      kind: 'a plain { code, message } object (WalletConnect)',
      error: { code: 5000, message: 'User rejected.' }
    },
    {
      kind: 'an Error with a code (EIP-1193)',
      error: Object.assign(new Error('User rejected the request.'), { code: 4001 })
    }
  ])(
    'keeps the wallet error code and message when the wallet rejects with $kind',
    async ({ error }) => {
      const { adapter, provider } = setup();
      provider.request.mockRejectedValueOnce(error);

      await expect(send(adapter, { method: 'transfer' })).rejects.toMatchObject({
        code: error.code,
        message: expect.stringContaining(error.message)
      });
    }
  );

  it('sends an ERC-20 transfer(receiver, amount) to the token contract', async () => {
    const { adapter, provider } = setup();
    provider.request.mockResolvedValueOnce('0xhash');

    await expect(send(adapter, { method: 'transfer' })).resolves.toBe('0xhash');

    const { tx, chain } = sentTransaction(provider);
    expect(chain).toBe('eip155:137');
    expect(tx).toMatchObject({ from: FROM, to: TOKEN, value: '0x0' });
    expect(decodeCall(tx.data)).toEqual({
      selector: '0xa9059cbb',
      words: [word(RECEIVER), word('f4240')]
    });
  });

  it('sends transferFrom(owner, receiver, amount) from the approved spender', async () => {
    const { adapter, provider } = setup();
    provider.request.mockResolvedValueOnce('0xhash');

    await send(adapter, { method: 'transferFrom', spenderAddress: SPENDER });

    const { tx } = sentTransaction(provider);
    // The approved spender is msg.sender; fromAddress is the token owner whose allowance is spent
    expect(tx).toMatchObject({ from: SPENDER, to: TOKEN });
    expect(decodeCall(tx.data)).toEqual({
      selector: '0x23b872dd',
      words: [word(FROM), word(RECEIVER), word('f4240')]
    });
  });

  it('sends approve(spender, amount) from the token owner', async () => {
    const { adapter, provider } = setup();
    provider.request.mockResolvedValueOnce('0xhash');

    await send(adapter, { method: 'approve', spenderAddress: SPENDER });

    const { tx } = sentTransaction(provider);
    expect(tx).toMatchObject({ from: FROM, to: TOKEN });
    expect(decodeCall(tx.data)).toEqual({
      selector: '0x095ea7b3',
      words: [word(SPENDER), word('f4240')]
    });
  });
});
