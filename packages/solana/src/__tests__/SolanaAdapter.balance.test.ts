/**
 * @jest-environment node
 */
// The node environment resolves the CommonJS builds of @solana/kit (see SolanaAdapter.test.ts)
import http from 'http';
import type { AddressInfo } from 'net';
import { solana, solanaDevnet, type AppKitNetwork } from '@reown/appkit-common-react-native';
import { FakeConnector } from '@shared-test-utils/adapterFakes';
import { SolanaAdapter } from '../adapter';

const ADDRESS = 'AKnL4NNf3DGWZJS6cPknBuEGnVsV4A4m5tgebLHaRSZ9';
const DEVNET_ADDRESS = '9hSR6S7WPtxmTojgo6GG3k4yDPecgJY292j7xrsUGWBu';
const USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';

type RpcHandler = (method: string, params: any[]) => unknown;

// JSON-RPC server that answers with `handler`
async function startRpc(handler: RpcHandler) {
  const calls: { method: string; params: any[] }[] = [];
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', chunk => (body += chunk));
    req.on('end', () => {
      const { id, method, params } = JSON.parse(body);
      calls.push({ method, params });
      let reply;
      try {
        reply = { jsonrpc: '2.0', id, result: handler(method, params) };
      } catch (error) {
        reply = { jsonrpc: '2.0', id, error: { code: -32000, message: (error as Error).message } };
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(reply));
    });
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;

  return {
    url: `http://127.0.0.1:${port}`,
    calls,
    stop: () =>
      new Promise<void>(resolve => {
        server.closeAllConnections();
        server.close(() => resolve());
      })
  };
}

describe('SolanaAdapter getBalance', () => {
  let rpc: Awaited<ReturnType<typeof startRpc>>;
  let adapter: SolanaAdapter;

  const withRpc = (network: AppKitNetwork, url: string) =>
    ({ ...network, rpcUrls: { default: { http: [url] } } }) as AppKitNetwork;

  const setup = async (handler: RpcHandler) => {
    rpc = await startRpc(handler);
    adapter = new SolanaAdapter();
    adapter.init({
      connector: new FakeConnector({
        namespaces: {
          solana: {
            accounts: [
              `${solana.caipNetworkId}:${ADDRESS}`,
              `${solanaDevnet.caipNetworkId}:${DEVNET_ADDRESS}`
            ],
            chains: [solana.caipNetworkId, solanaDevnet.caipNetworkId],
            methods: [],
            events: []
          }
        }
      })
    });
  };

  afterEach(async () => {
    jest.restoreAllMocks();
    await rpc?.stop();
  });

  it("returns the SOL balance of the network's account, in SOL, and reports it", async () => {
    await setup(method => {
      if (method === 'getBalance') return { context: { slot: 1 }, value: 1_500_000_000 };
      throw new Error(`unexpected ${method}`);
    });
    const listener = jest.fn();
    adapter.on('balanceChanged', listener);

    const balance = await adapter.getBalance({ network: withRpc(solanaDevnet, rpc.url) });

    expect(balance).toEqual({ amount: '1.5', symbol: 'SOL' });
    expect(rpc.calls).toEqual([{ method: 'getBalance', params: [DEVNET_ADDRESS] }]);
    expect(listener).toHaveBeenCalledWith({
      address: `${solanaDevnet.caipNetworkId}:${DEVNET_ADDRESS}`,
      balance
    });
  });

  it('returns the balance of the configured token for the network', async () => {
    await setup(method => {
      if (method !== 'getTokenAccountsByOwner') throw new Error(`unexpected ${method}`);

      return {
        context: { slot: 1 },
        value: [{ account: { data: { parsed: { info: { tokenAmount: { uiAmount: 12.34 } } } } } }]
      };
    });
    // Token metadata comes from the Jupiter token list
    const fetch = global.fetch;
    jest.spyOn(global, 'fetch').mockImplementation((input, init) => {
      if (String(input).includes('jup.ag')) {
        return Promise.resolve(
          new Response(JSON.stringify([{ address: USDC_MINT, symbol: 'USDC', decimals: 6 }]))
        );
      }

      return fetch(input, init);
    });

    const balance = await adapter.getBalance({
      network: withRpc(solana, rpc.url),
      tokens: { [solana.caipNetworkId]: { address: USDC_MINT } }
    });

    expect(balance).toEqual({ amount: '12.34', symbol: 'USDC' });
    expect(rpc.calls).toEqual([
      {
        method: 'getTokenAccountsByOwner',
        params: [ADDRESS, { mint: USDC_MINT }, { encoding: 'jsonParsed' }]
      }
    ]);
  });

  it('returns a zero balance instead of failing when the RPC fails', async () => {
    await setup(() => {
      throw new Error('RPC unavailable');
    });

    await expect(adapter.getBalance({ network: withRpc(solana, rpc.url) })).resolves.toEqual({
      amount: '0.00',
      symbol: 'SOL'
    });
  });
});
