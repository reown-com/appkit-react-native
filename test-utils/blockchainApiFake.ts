/**
 * Blockchain API fake at the fetch boundary. Not part of the public API.
 *
 * Each test file gives its own routes; the fake records every call to the API origin so tests
 * check the requests the SDK sent, and answers the rest of the network with an empty 200.
 */
export const BLOCKCHAIN_API_ORIGIN = 'https://rpc.walletconnect.org';

export type ApiCall = { method: string; path: string; params: Record<string, string>; body?: any };
export type ApiHandler = (call: ApiCall) => unknown;
/** Keyed `'METHOD /path'`, e.g. `'GET /v1/convert/quotes'` */
export type ApiRoutes = Record<string, ApiHandler>;

const response = (status: number, body: unknown) => ({
  ok: status < 400,
  status,
  statusText: status < 400 ? 'OK' : 'Error',
  headers: { get: (key: string) => (key === 'content-type' ? 'application/json' : null) },
  json: async () => body,
  text: async () => JSON.stringify(body)
});

const parseUrl = (url: string) => {
  try {
    return new URL(url);
  } catch {
    return undefined;
  }
};

/**
 * An unknown route answers 404 and a handler that throws answers 500 with its message.
 * `routes` and `calls` are stable objects, so tests can destructure them.
 */
export function createBlockchainApiFake(initialRoutes: ApiRoutes = {}) {
  const calls: ApiCall[] = [];
  const routes: ApiRoutes = { ...initialRoutes };
  let installed = false;
  let originalFetch: typeof fetch | undefined;

  const fakeFetch = jest.fn(async (input: unknown, init?: { method?: string; body?: string }) => {
    const url = parseUrl(String(input));
    if (url?.origin !== BLOCKCHAIN_API_ORIGIN) return response(200, {});

    const call: ApiCall = {
      method: init?.method ?? 'GET',
      path: url.pathname,
      params: Object.fromEntries(url.searchParams),
      body: init?.body ? JSON.parse(init.body) : undefined
    };
    calls.push(call);

    const handler = routes[`${call.method} ${call.path}`];
    if (!handler) return response(404, { message: `No route for ${call.method} ${call.path}` });
    try {
      return response(200, handler(call));
    } catch (error) {
      return response(500, { message: (error as Error).message });
    }
  });

  return {
    fetch: fakeFetch,
    calls,
    routes,
    /** Replaces every route */
    setRoutes(next: ApiRoutes) {
      Object.keys(routes).forEach(key => delete routes[key]);
      Object.assign(routes, next);
    },
    requestsTo: (method: string, path: string) =>
      calls.filter(c => c.method === method && c.path === path),
    /** Forgets the recorded calls */
    reset() {
      calls.length = 0;
    },
    /** Puts the fake in place of global fetch and forgets the recorded calls */
    install() {
      if (!installed) originalFetch = global.fetch;
      installed = true;
      global.fetch = fakeFetch as unknown as typeof fetch;
      calls.length = 0;
    },
    /** Puts back the fetch that was in place before `install` */
    uninstall() {
      if (!installed) return;
      global.fetch = originalFetch as typeof fetch;
      installed = false;
    }
  };
}
