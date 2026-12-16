import { resetControllers } from '@shared-jest-setup';
import {
  SafeStorageKeys,
  type AppKitNetwork,
  type BlockchainAdapter,
  type CaipNetworkId,
  type SIWXSession,
  type Storage
} from '@reown/appkit-common-react-native';

import {
  BlockchainApiController,
  ConnectionsController,
  LogController,
  OptionsController,
  ReownAuthentication,
  ReownAuthenticationMessenger
} from '../../index';

// -- Storage (fake at the storage boundary) ------------------------------------------ //
function createStorage() {
  const data = new Map<string, unknown>();

  return {
    data,
    storage: {
      getKeys: jest.fn(async () => Array.from(data.keys())),
      getEntries: jest.fn(async () => Array.from(data.entries()) as [string, any][]),
      getItem: jest.fn(async (key: string) => data.get(key) as any),
      setItem: jest.fn(async (key: string, value: unknown) => {
        data.set(key, value);
      }),
      removeItem: jest.fn(async (key: string) => {
        data.delete(key);
      })
    } satisfies Storage
  };
}

// -- Reown auth API (fake at the fetch boundary) ------------------------------------- //
type AuthCall = {
  method: string;
  path: string;
  params: Record<string, string>;
  headers: Record<string, string>;
  body?: any;
};
type Reply = { status?: number; json?: unknown; text?: string };

const API_URL = 'https://api.web3modal.org';
const originalFetch = global.fetch;
let calls: AuthCall[] = [];
let routes: Record<string, (call: AuthCall) => Reply> = {};

const parseParams = (query = '') =>
  Object.fromEntries(
    query
      .split('&')
      .filter(Boolean)
      .map(pair => pair.split('=').map(decodeURIComponent) as [string, string])
  );

const fakeFetch = jest.fn(
  async (input: unknown, init?: { method?: string; body?: string; headers?: any }) => {
    const url = String(input);
    const [path = '', query] = url.slice(API_URL.length).split('?');
    const call: AuthCall = {
      method: init?.method ?? 'GET',
      path,
      params: parseParams(query),
      headers: init?.headers ?? {},
      body: init?.body ? JSON.parse(init.body) : undefined
    };
    calls.push(call);

    const handler = routes[`${call.method} ${call.path}`];
    const reply: Reply = handler ? handler(call) : { status: 404, text: 'Not found' };
    const status = reply.status ?? 200;
    const isJson = reply.json !== undefined;

    return {
      ok: status < 400,
      status,
      headers: {
        get: (key: string) => (key === 'content-type' && isJson ? 'application/json' : null)
      },
      json: async () => reply.json,
      text: async () => reply.text ?? JSON.stringify(reply.json)
    };
  }
);

const callsTo = (method: string, path: string) =>
  calls.filter(c => c.method === method && c.path === path);

// -- Fixtures ------------------------------------------------------------------------ //
const ADDRESS = '0xAbCdEf0000000000000000000000000000000001';
const MAINNET_ID: CaipNetworkId = 'eip155:1';
const POLYGON_ID: CaipNetworkId = 'eip155:137';

const polygon = {
  id: 137,
  name: 'Polygon',
  chainNamespace: 'eip155',
  caipNetworkId: POLYGON_ID,
  nativeCurrency: { name: 'POL', symbol: 'POL', decimals: 18 },
  rpcUrls: { default: { http: [] } }
} as unknown as AppKitNetwork;

const meResponse = (overrides: Record<string, unknown> = {}) => ({
  address: ADDRESS,
  caip2Network: MAINNET_ID,
  chainId: 1,
  chainNamespace: 'eip155',
  ...overrides
});

const session = (chainId: CaipNetworkId, message: string): SIWXSession => ({
  data: {
    accountAddress: ADDRESS,
    chainId,
    domain: 'com.example.app',
    uri: 'example://',
    version: '1',
    nonce: 'nonce'
  },
  message,
  signature: `0xsig-${chainId}`
});

const flush = () => new Promise(resolve => setImmediate(resolve));

let store: ReturnType<typeof createStorage>;
const globalAny = global as any;
const originalApplication = globalAny.Application;

beforeEach(() => {
  calls = [];
  routes = {};
  fakeFetch.mockClear();
  global.fetch = fakeFetch as unknown as typeof fetch;
  store = createStorage();
  OptionsController.setStorage(store.storage);
  OptionsController.setProjectId('test-project-id');
  jest.spyOn(LogController, 'sendError').mockImplementation(() => {});
});

afterEach(() => {
  global.fetch = originalFetch;
  globalAny.Application = originalApplication;
  jest.restoreAllMocks();
  jest.useRealTimers();
  resetControllers();
});

// -- Tests --------------------------------------------------------------------------- //
describe('ReownAuthentication', () => {
  describe('getSessions', () => {
    it('returns no sessions and does not call the API without an auth token', async () => {
      const auth = new ReownAuthentication();

      await expect(auth.getSessions(MAINNET_ID, ADDRESS)).resolves.toEqual([]);
      expect(fakeFetch).not.toHaveBeenCalled();
    });

    it('returns the session when /me matches the address (ignoring case) and network', async () => {
      store.data.set(SafeStorageKeys.SIWX_AUTH_TOKEN, 'auth-jwt');
      routes['GET /auth/v1/me'] = () => ({ json: meResponse() });
      const auth = new ReownAuthentication();
      const listener = jest.fn();
      auth.on('sessionChanged', listener);

      const sessions = await auth.getSessions(MAINNET_ID, ADDRESS.toLowerCase());

      expect(sessions).toEqual([
        {
          data: { accountAddress: ADDRESS, chainId: MAINNET_ID },
          message: '',
          signature: ''
        }
      ]);
      expect(callsTo('GET', '/auth/v1/me')[0]?.headers['Authorization']).toBe('Bearer auth-jwt');
      expect(listener).toHaveBeenCalledWith(sessions[0]);
    });

    it.each([
      [
        'a different address',
        meResponse({ address: '0x0000000000000000000000000000000000000002' })
      ],
      ['a different network', meResponse({ caip2Network: POLYGON_ID })],
      ['no account (non-JSON response)', undefined]
    ])('returns no sessions when /me returns %s', async (_, json) => {
      store.data.set(SafeStorageKeys.SIWX_AUTH_TOKEN, 'auth-jwt');
      routes['GET /auth/v1/me'] = () => ({ json });
      const auth = new ReownAuthentication();
      const listener = jest.fn();
      auth.on('sessionChanged', listener);

      await expect(auth.getSessions(MAINNET_ID, ADDRESS)).resolves.toEqual([]);
      expect(callsTo('GET', '/auth/v1/me')).toHaveLength(1);
      expect(listener).not.toHaveBeenCalled();
      // A missing account must be handled, not crash into the catch block
      expect(LogController.sendError).not.toHaveBeenCalled();
    });

    it('returns no sessions without throwing when the API request fails', async () => {
      store.data.set(SafeStorageKeys.SIWX_AUTH_TOKEN, 'auth-jwt');
      routes['GET /auth/v1/me'] = () => ({ status: 401, text: 'Unauthorized' });
      const auth = new ReownAuthentication();

      await expect(auth.getSessions(MAINNET_ID, ADDRESS)).resolves.toEqual([]);
      expect(LogController.sendError).toHaveBeenCalledWith(
        new Error('Unauthorized'),
        'ReownAuthentication.ts',
        'getSessions'
      );
    });
  });

  describe('setSessions', () => {
    it('authenticates the session for the active network instead of the first one', async () => {
      routes['POST /auth/v1/authenticate'] = () => ({ json: { token: 'auth-jwt' } });
      ConnectionsController.setConnection({
        namespace: 'eip155',
        adapter: {} as BlockchainAdapter,
        accounts: [`${POLYGON_ID}:${ADDRESS}`],
        caipNetwork: POLYGON_ID
      });
      ConnectionsController.setActiveNamespace('eip155');
      await flush(); // derived state (activeCaipNetworkId) updates asynchronously
      const auth = new ReownAuthentication();

      await auth.setSessions([
        session(MAINNET_ID, 'mainnet message'),
        session(POLYGON_ID, 'polygon message')
      ]);

      const [authenticate] = callsTo('POST', '/auth/v1/authenticate');
      expect(authenticate?.body.message).toBe('polygon message');
      expect(authenticate?.body.signature).toBe(`0xsig-${POLYGON_ID}`);
    });

    it('clears the stored tokens and notifies listeners when given no sessions', async () => {
      store.data.set(SafeStorageKeys.SIWX_AUTH_TOKEN, 'auth-jwt');
      store.data.set(SafeStorageKeys.SIWX_NONCE_TOKEN, 'nonce-jwt');
      const auth = new ReownAuthentication();
      const listener = jest.fn();
      auth.on('sessionChanged', listener);

      await auth.setSessions([]);

      expect(store.data.has(SafeStorageKeys.SIWX_AUTH_TOKEN)).toBe(false);
      expect(store.data.has(SafeStorageKeys.SIWX_NONCE_TOKEN)).toBe(false);
      expect(listener).toHaveBeenCalledWith(undefined);
      expect(fakeFetch).not.toHaveBeenCalled();
    });
  });

  describe('sign in flow', () => {
    it('sends the nonce token from createMessage when authenticating and stores the auth token', async () => {
      routes['GET /auth/v1/nonce'] = () => ({
        json: { nonce: 'server-nonce', token: 'nonce-jwt' }
      });
      routes['POST /auth/v1/authenticate'] = () => ({ json: { token: 'auth-jwt' } });
      BlockchainApiController.setClientId('client-123');
      const auth = new ReownAuthentication();
      const listener = jest.fn();
      auth.on('sessionChanged', listener);

      const message = await auth.createMessage({ accountAddress: ADDRESS, chainId: MAINNET_ID });
      expect(message.nonce).toBe('server-nonce');
      expect(store.data.get(SafeStorageKeys.SIWX_NONCE_TOKEN)).toBe('nonce-jwt');

      const signed: SIWXSession = {
        data: message,
        message: message.toString(),
        signature: '0xsig'
      };
      await auth.addSession(signed);

      const [authenticate] = callsTo('POST', '/auth/v1/authenticate');
      expect(authenticate?.headers['x-nonce-jwt']).toBe('Bearer nonce-jwt');
      expect(authenticate?.params['projectId']).toBe('test-project-id');
      expect(authenticate?.body).toMatchObject({
        message: message.toString(),
        signature: '0xsig',
        clientId: 'client-123'
      });
      expect(store.data.get(SafeStorageKeys.SIWX_AUTH_TOKEN)).toBe('auth-jwt');
      expect(listener).toHaveBeenCalledWith(signed);
    });

    it('rejects with the response body and stores no token when authentication fails', async () => {
      store.data.set(SafeStorageKeys.SIWX_NONCE_TOKEN, 'nonce-jwt');
      routes['POST /auth/v1/authenticate'] = () => ({ status: 401, text: 'Invalid signature' });
      const auth = new ReownAuthentication();
      const listener = jest.fn();
      auth.on('sessionChanged', listener);

      await expect(auth.addSession(session(MAINNET_ID, 'message'))).rejects.toThrow(
        'Invalid signature'
      );
      expect(store.data.has(SafeStorageKeys.SIWX_AUTH_TOKEN)).toBe(false);
      expect(listener).not.toHaveBeenCalled();
    });
  });
});

describe('ReownAuthenticationMessenger', () => {
  const ISSUED_AT = new Date('2026-01-02T03:04:05.000Z');

  beforeEach(() => {
    jest.useFakeTimers({ now: ISSUED_AT });
  });

  it('builds the SIWX message with the app bundle id, universal link and network name', async () => {
    globalAny.Application = { applicationId: 'com.example.app' };
    OptionsController.setMetadata({
      name: 'Example',
      description: 'Example app',
      url: 'https://example.com',
      icons: [],
      redirect: { native: 'example://', universal: 'https://example.com/app' }
    });
    ConnectionsController.setNetworks([polygon]);
    const getNonce = jest.fn().mockResolvedValue('abc123');
    const messenger = new ReownAuthenticationMessenger({ getNonce });

    const message = await messenger.createMessage({ accountAddress: ADDRESS, chainId: POLYGON_ID });

    expect(message.toString()).toBe(
      [
        'com.example.app wants you to sign in with your Polygon account:',
        ADDRESS,
        '',
        'URI: https://example.com/app',
        'Version: 1',
        `Chain ID: ${POLYGON_ID}`,
        'Nonce: abc123',
        'Issued At: 2026-01-02T03:04:05.000Z'
      ].join('\n')
    );
    expect(getNonce).toHaveBeenCalledWith({ accountAddress: ADDRESS, chainId: POLYGON_ID });
  });

  it('falls back to the native redirect and unknown domain/network when they are missing', async () => {
    globalAny.Application = undefined;
    OptionsController.setMetadata({
      name: 'Example',
      description: 'Example app',
      url: 'https://example.com',
      icons: [],
      redirect: { native: 'example://' }
    });
    const messenger = new ReownAuthenticationMessenger({
      getNonce: jest.fn().mockResolvedValue('abc123')
    });

    const message = await messenger.createMessage({ accountAddress: ADDRESS, chainId: MAINNET_ID });

    expect(message.domain).toBe('Unknown Domain');
    expect(message.uri).toBe('example://');
    expect(message.toString()).toMatch(
      /^Unknown Domain wants you to sign in with your Unknown Network account:\n/
    );
  });
});
