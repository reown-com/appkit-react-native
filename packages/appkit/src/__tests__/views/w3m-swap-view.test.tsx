import { act, fireEvent, render } from '@testing-library/react-native';
import {
  EVMAdapter,
  type AppKitNetwork,
  type CaipAddress,
  type Provider
} from '@reown/appkit-common-react-native';
import {
  ConnectionsController,
  OptionsController,
  RouterController,
  SwapController
} from '@reown/appkit-core-react-native';
import { SwapView } from '../../views/w3m-swap-view';
import { SwapPreviewView } from '../../views/w3m-swap-preview-view';

// The shared setup stubs react-native with only a few primitives; this flow renders real UI components
jest.mock('react-native', () => jest.requireActual('react-native'));
// Every SVG element renders as a host element named after it
jest.mock(
  'react-native-svg',
  () =>
    new Proxy(
      {},
      {
        get: (_, name) => (name === '__esModule' ? true : name === 'default' ? 'Svg' : String(name))
      }
    )
);
jest.mock('../../hooks/useKeyboard', () => ({
  useKeyboard: () => ({ keyboardShown: false, keyboardHeight: 0 })
}));
// The token picker is its own screen-sized modal; this flow keeps the preselected tokens
jest.mock('../../views/w3m-swap-view/components/select-token-modal', () => ({
  SwapSelectTokenModal: () => null
}));

// -- Wallet (fake at the provider boundary) ------------------------------------------ //
type WalletRequest = { method: string; params: any[]; chainId?: string };

class TestEvmAdapter extends EVMAdapter {
  public walletRequests: WalletRequest[] = [];

  private provider = {
    request: async ({ method, params }: { method: string; params: any[] }, chainId?: string) => {
      this.walletRequests.push({ method, params, chainId });

      return '0xtxhash';
    }
  } as unknown as Provider;

  constructor() {
    super({ supportedNamespace: 'eip155', adapterType: 'wagmi' });
  }

  override getProvider() {
    return this.provider;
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

// -- Blockchain API (fake at the fetch boundary) ------------------------------------- //
type ApiCall = { method: string; path: string; params: Record<string, string>; body?: any };

const API_URL = 'https://rpc.walletconnect.org';
const ACCOUNT = '0x1111111111111111111111111111111111111111';
const CAIP_ACCOUNT: CaipAddress = `eip155:1:${ACCOUNT}`;
const ROUTER = '0x2222222222222222222222222222222222222222';
const ETH: CaipAddress = 'eip155:1:0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee';
const USDC: CaipAddress = 'eip155:1:0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48';
const SWAP_DATA = '0x12aa3caeswap';

let apiCalls: ApiCall[] = [];
const originalFetch = global.fetch;

const routes: Record<string, (call: ApiCall) => unknown> = {
  'GET /v1/supported-chains': () => ({ http: ['eip155:1'], ws: [] }),
  'GET /v1/convert/tokens': () => ({
    tokens: [
      { name: 'USD Coin', symbol: 'USDC', address: USDC, decimals: 6, logoUri: '' },
      { name: 'Ether', symbol: 'ETH', address: ETH, decimals: 18, logoUri: '' }
    ]
  }),
  'POST /v1/fungible/price': ({ body }) => ({
    fungibles: body.addresses.map((address: string) =>
      address === ETH
        ? { name: 'Ether', symbol: 'ETH', iconUrl: '', price: 2000 }
        : { name: 'USD Coin', symbol: 'USDC', iconUrl: '', price: 1 }
    )
  }),
  [`GET /v1/account/${ACCOUNT}/balance`]: () => ({
    balances: [
      {
        name: 'Ether',
        symbol: 'ETH',
        chainId: 'eip155:1',
        price: 2000,
        quantity: { decimals: '18', numeric: '2' },
        iconUrl: ''
      }
    ]
  }),
  'GET /v1/convert/gas-price': () => ({ standard: '20000000000', fast: '0', instant: '0' }),
  // 1 ETH = 1,983 USDC
  'GET /v1/convert/quotes': ({ params }) => ({
    quotes: [
      {
        id: null,
        fromAmount: params['amount'],
        toAmount: ((BigInt(params['amount']!) * 1983n) / 10n ** 12n).toString()
      }
    ]
  }),
  'GET /v1/convert/allowance': () => ({ allowance: (2n ** 256n - 1n).toString() }),
  'POST /v1/convert/build-transaction': ({ body }) => ({
    tx: {
      from: CAIP_ACCOUNT,
      to: `eip155:1:${ROUTER}`,
      data: SWAP_DATA,
      amount: body.amount,
      eip155: { gas: '210000', gasPrice: '20000000000' }
    }
  })
};

const response = (status: number, body: unknown) => ({
  ok: status < 400,
  status,
  statusText: status < 400 ? 'OK' : 'Error',
  headers: { get: (key: string) => (key === 'content-type' ? 'application/json' : null) },
  json: async () => body,
  text: async () => JSON.stringify(body)
});

const fakeFetch = jest.fn(async (input: unknown, init?: { method?: string; body?: string }) => {
  const url = String(input);
  if (!url.startsWith(API_URL)) return response(200, {});

  const [path = '', query = ''] = url.slice(API_URL.length).split('?');
  const call: ApiCall = {
    method: init?.method ?? 'GET',
    path,
    params: Object.fromEntries(
      query
        .split('&')
        .filter(Boolean)
        .map(pair => pair.split('=').map(decodeURIComponent) as [string, string])
    ),
    body: init?.body ? JSON.parse(init.body) : undefined
  };
  apiCalls.push(call);
  const handler = routes[`${call.method} ${call.path}`];

  return handler ? response(200, handler(call)) : response(404, { message: 'not found' });
});

const mainnet: AppKitNetwork = {
  id: 1,
  name: 'Ethereum',
  nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
  rpcUrls: { default: { http: ['https://rpc.example'] } },
  chainNamespace: 'eip155',
  caipNetworkId: 'eip155:1'
};

// Lets pending requests and the state updates they trigger finish
const settle = () =>
  act(async () => {
    for (let i = 0; i < 30; i++) await new Promise(resolve => setImmediate(resolve));
  });

// -- Tests --------------------------------------------------------------------------- //
describe('Swap flow', () => {
  let wallet: TestEvmAdapter;

  beforeEach(async () => {
    jest.useFakeTimers({ doNotFake: ['setImmediate', 'nextTick', 'queueMicrotask'] });
    global.fetch = fakeFetch as unknown as typeof fetch;
    apiCalls = [];
    OptionsController.setProjectId('test-project-id');

    wallet = new TestEvmAdapter();
    ConnectionsController.setNetworks([mainnet]);
    ConnectionsController.setConnection({
      namespace: 'eip155',
      adapter: wallet,
      accounts: [CAIP_ACCOUNT],
      caipNetwork: 'eip155:1'
    });
    ConnectionsController.setActiveNamespace('eip155');
    RouterController.reset('Account');
    RouterController.push('Swap');
    await settle();
  });

  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
    global.fetch = originalFetch;
    SwapController.resetState();
  });

  it('quotes the typed amount, opens the preview and sends the swap built for it', async () => {
    const view = render(<SwapView />);
    await settle();

    // Opens with the native token and no output token yet
    expect(view.getByTestId('swap-input-source').props.value).toBe('1');
    expect(view.getByText('Select token')).toBeTruthy();

    // Output token picked in the token modal
    await act(async () => {
      SwapController.setToToken(SwapController.state.tokens!.find(t => t.address === USDC));
    });
    await settle();
    expect(view.getByTestId('swap-input-to').props.value).toBe('1,983.000000');

    fireEvent.changeText(view.getByTestId('swap-input-source'), '0,5');
    // Quotes are debounced while typing
    await act(async () => {
      jest.advanceTimersByTime(400);
    });
    await settle();

    const lastQuote = apiCalls.filter(c => c.path === '/v1/convert/quotes').at(-1);
    expect(lastQuote?.params['amount']).toBe('500000000000000000');
    expect(view.getByTestId('swap-input-to').props.value).toBe('991.500000');

    fireEvent.press(view.getByText('Review swap'));
    expect(RouterController.state.view).toBe('SwapPreview');
    view.unmount();

    const preview = render(<SwapPreviewView />);
    await settle();

    expect(preview.getByText(/^\s*0\.5 ETH$/)).toBeTruthy();
    expect(preview.getByText(/^\s*991\.500000 USDC$/)).toBeTruthy();

    fireEvent.press(preview.getByText('Swap'));
    await settle();

    expect(wallet.walletRequests).toEqual([
      {
        method: 'eth_sendTransaction',
        params: [
          {
            from: ACCOUNT,
            to: ROUTER,
            data: SWAP_DATA,
            value: '0x6f05b59d3b20000', // 0.5 ETH
            type: '0x0'
          }
        ],
        chainId: 'eip155:1'
      }
    ]);
    expect(RouterController.state.view).toBe('AccountDefault');
    preview.unmount();
  });
});
