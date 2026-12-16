import { LogController } from '../../controllers/LogController';
import { FetchUtil } from '../../utils/FetchUtil';

describe('FetchUtil', () => {
  const baseUrl = 'https://api.example.com';
  const clientId = 'test-client-id';

  describe('createUrl', () => {
    it('should construct a simple URL with a relative path', () => {
      const fetchUtil = new FetchUtil({ baseUrl });
      const url = fetchUtil.createUrl({ path: 'test' });
      expect(url).toBe('https://api.example.com/test');
    });

    it('should handle base URL with a trailing slash', () => {
      const fetchUtil = new FetchUtil({ baseUrl: 'https://api.example.com/' });
      const url = fetchUtil.createUrl({ path: 'test' });
      expect(url).toBe('https://api.example.com/test');
    });

    it('should handle relative path with a leading slash', () => {
      const fetchUtil = new FetchUtil({ baseUrl });
      const url = fetchUtil.createUrl({ path: '/test' });
      expect(url).toBe('https://api.example.com/test');
    });

    it('should use the path as is if it is an absolute URL', () => {
      const fetchUtil = new FetchUtil({ baseUrl });
      const url = fetchUtil.createUrl({ path: 'https://another.com/test' });
      expect(url).toBe('https://another.com/test');
    });

    it('should add query parameters to the URL', () => {
      const fetchUtil = new FetchUtil({ baseUrl });
      const params = { foo: 'bar', baz: 'qux' };
      const url = fetchUtil.createUrl({ path: 'test', params });
      expect(url).toBe('https://api.example.com/test?foo=bar&baz=qux');
    });

    it('should add clientId as a query parameter if provided', () => {
      const fetchUtil = new FetchUtil({ baseUrl, clientId });
      const url = fetchUtil.createUrl({ path: 'test' });
      expect(url).toBe('https://api.example.com/test?clientId=test-client-id');
    });

    it('should combine clientId and other query parameters', () => {
      const fetchUtil = new FetchUtil({ baseUrl, clientId });
      const params = { foo: 'bar' };
      const url = fetchUtil.createUrl({ path: 'test', params });
      expect(url).toBe('https://api.example.com/test?foo=bar&clientId=test-client-id');
    });

    it('should append to existing query parameters in the path', () => {
      const fetchUtil = new FetchUtil({ baseUrl });
      const params = { baz: 'qux' };
      const url = fetchUtil.createUrl({ path: 'test?foo=bar', params });
      expect(url).toBe('https://api.example.com/test?foo=bar&baz=qux');
    });

    it('should correctly encode special characters in parameters', () => {
      const fetchUtil = new FetchUtil({ baseUrl });
      const params = { 'key with space': 'value with &' };
      const url = fetchUtil.createUrl({ path: 'test', params });
      const expectedUrl = 'https://api.example.com/test?key%20with%20space=value%20with%20%26';
      expect(url).toBe(expectedUrl);
    });

    it('should ignore undefined parameter values', () => {
      const fetchUtil = new FetchUtil({ baseUrl });
      const params = { foo: 'bar', baz: undefined };
      const url = fetchUtil.createUrl({ path: 'test', params });
      expect(url).toBe('https://api.example.com/test?foo=bar');
    });

    it('should handle absolute URL with params', () => {
      const fetchUtil = new FetchUtil({ baseUrl });
      const params = { foo: 'bar' };
      const url = fetchUtil.createUrl({ path: 'https://another.com/test', params });
      expect(url).toBe('https://another.com/test?foo=bar');
    });

    it('should handle absolute URL with existing params and new params', () => {
      const fetchUtil = new FetchUtil({ baseUrl, clientId });
      const params = { bar: 'baz' };
      const url = fetchUtil.createUrl({ path: 'https://another.com/test?foo=bar', params });
      expect(url).toBe('https://another.com/test?foo=bar&bar=baz&clientId=test-client-id');
    });
  });

  describe('fetchImage', () => {
    const originalFetch = global.fetch;

    afterEach(() => {
      global.fetch = originalFetch;
    });

    it('should build a base64 data URL from the response ArrayBuffer', async () => {
      // "foobar" -> base64 "Zm9vYmFy"
      const bytes = new Uint8Array([0x66, 0x6f, 0x6f, 0x62, 0x61, 0x72]);
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        arrayBuffer: async () => bytes.buffer,
        headers: { get: () => 'image/png' }
      }) as unknown as typeof fetch;

      const fetchUtil = new FetchUtil({ baseUrl });
      const result = await fetchUtil.fetchImage('/getWalletImage/1');

      expect(result).toBe('data:image/png;base64,Zm9vYmFy');
    });

    it('should return undefined for a non-ok response', async () => {
      const arrayBuffer = jest.fn();
      global.fetch = jest.fn().mockResolvedValue({
        ok: false,
        arrayBuffer,
        headers: { get: () => 'application/json' }
      }) as unknown as typeof fetch;

      const fetchUtil = new FetchUtil({ baseUrl });
      const result = await fetchUtil.fetchImage('/getWalletImage/1');

      expect(result).toBeUndefined();
      expect(arrayBuffer).not.toHaveBeenCalled();
    });

    it('should produce correct double-char padding (==) for a one-byte remainder', async () => {
      // 'f' -> base64 "Zg=="
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        arrayBuffer: async () => new Uint8Array([0x66]).buffer,
        headers: { get: () => 'image/png' }
      }) as unknown as typeof fetch;

      const fetchUtil = new FetchUtil({ baseUrl });
      const result = await fetchUtil.fetchImage('/getWalletImage/1');

      expect(result).toBe('data:image/png;base64,Zg==');
    });

    it('should produce correct single-char padding (=) for a two-byte remainder', async () => {
      // 'fo' -> base64 "Zm8="
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        arrayBuffer: async () => new Uint8Array([0x66, 0x6f]).buffer,
        headers: { get: () => 'image/png' }
      }) as unknown as typeof fetch;

      const fetchUtil = new FetchUtil({ baseUrl });
      const result = await fetchUtil.fetchImage('/getWalletImage/1');

      expect(result).toBe('data:image/png;base64,Zm8=');
    });

    it('should strip content-type parameters when building the data URL', async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        arrayBuffer: async () => new Uint8Array([0x66, 0x6f, 0x6f, 0x62, 0x61, 0x72]).buffer,
        headers: { get: () => 'image/svg+xml; charset=utf-8' }
      }) as unknown as typeof fetch;

      const fetchUtil = new FetchUtil({ baseUrl });
      const result = await fetchUtil.fetchImage('/getWalletImage/1');

      expect(result).toBe('data:image/svg+xml;base64,Zm9vYmFy');
    });

    it('should default the content type to image/png when the header is missing', async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        arrayBuffer: async () => new Uint8Array([0x66, 0x6f, 0x6f, 0x62, 0x61, 0x72]).buffer,
        headers: { get: () => null }
      }) as unknown as typeof fetch;

      const fetchUtil = new FetchUtil({ baseUrl });
      const result = await fetchUtil.fetchImage('/getWalletImage/1');

      expect(result).toBe('data:image/png;base64,Zm9vYmFy');
    });

    it('should return undefined when the request throws', async () => {
      global.fetch = jest
        .fn()
        .mockRejectedValue(new Error('network error')) as unknown as typeof fetch;

      const fetchUtil = new FetchUtil({ baseUrl });
      const result = await fetchUtil.fetchImage('/getWalletImage/1');

      expect(result).toBeUndefined();
    });
  });
  describe('response handling', () => {
    const originalFetch = global.fetch;

    const respond = ({
      status = 200,
      statusText = 'OK',
      headers = {},
      json = async () => ({ fromJson: true }),
      text = async () => ''
    }: {
      status?: number;
      statusText?: string;
      headers?: Record<string, string>;
      json?: () => Promise<unknown>;
      text?: () => Promise<string>;
    }) => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: status < 400,
        status,
        statusText,
        headers: { get: (key: string) => headers[key] ?? null },
        json,
        text
      }) as unknown as typeof fetch;
    };

    beforeEach(() => {
      jest.spyOn(LogController, 'sendError').mockImplementation(() => {});
    });

    afterEach(() => {
      global.fetch = originalFetch;
      jest.restoreAllMocks();
    });

    it('should reject with the parsed error body when an error response is JSON', async () => {
      const errorBody = { code: 'INVALID_PROJECT', message: 'Project not found' };
      respond({
        status: 500,
        statusText: 'Internal Server Error',
        headers: { 'content-type': 'application/json; charset=utf-8' },
        json: async () => errorBody
      });

      const fetchUtil = new FetchUtil({ baseUrl });

      await expect(fetchUtil.get({ path: '/getWallets' })).rejects.toEqual(errorBody);
    });

    it('should reject with status and statusText when a JSON error body cannot be parsed', async () => {
      respond({
        status: 502,
        statusText: 'Bad Gateway',
        headers: { 'content-type': 'application/json' },
        json: async () => {
          throw new SyntaxError('Unexpected token <');
        }
      });

      const fetchUtil = new FetchUtil({ baseUrl });

      await expect(fetchUtil.get({ path: '/getWallets' })).rejects.toBe('Code: 502 - Bad Gateway');
    });

    it('should reject with status, statusText and body text when an error response is not JSON', async () => {
      respond({
        status: 500,
        statusText: 'Internal Server Error',
        headers: { 'content-type': 'text/plain' },
        text: async () => 'upstream timeout'
      });

      const fetchUtil = new FetchUtil({ baseUrl });

      await expect(fetchUtil.post({ path: '/getWallets', body: {} })).rejects.toBe(
        'Code: 500 - Internal Server Error - upstream timeout'
      );
      expect(LogController.sendError).toHaveBeenCalledWith(
        'upstream timeout',
        'FetchUtil.ts',
        'processResponse'
      );
    });

    it('should resolve undefined without reading the body when content-length is 0', async () => {
      const json = jest.fn(async () => ({ fromJson: true }));
      respond({
        status: 200,
        headers: { 'content-type': 'application/json', 'content-length': '0' },
        json
      });

      const fetchUtil = new FetchUtil({ baseUrl });

      await expect(fetchUtil.post({ path: '/event' })).resolves.toBeUndefined();
      expect(json).not.toHaveBeenCalled();
    });

    it('should resolve undefined for a successful non-JSON response', async () => {
      const json = jest.fn(async () => ({ fromJson: true }));
      respond({ status: 200, headers: { 'content-type': 'text/html' }, json });

      const fetchUtil = new FetchUtil({ baseUrl });

      await expect(fetchUtil.get({ path: '/getWallets' })).resolves.toBeUndefined();
      expect(json).not.toHaveBeenCalled();
    });

    it('should resolve the parsed body for a successful JSON response', async () => {
      respond({ status: 200, headers: { 'content-type': 'application/json' } });

      const fetchUtil = new FetchUtil({ baseUrl });

      await expect(fetchUtil.get({ path: '/getWallets' })).resolves.toEqual({ fromJson: true });
    });
  });
});
