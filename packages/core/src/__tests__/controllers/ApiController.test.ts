import type { CustomWallet, DataWallet, WcWallet } from '@reown/appkit-common-react-native';

import { resetControllers } from '@shared-jest-setup';
import { ApiController, OptionsController } from '../../index';
import { FetchUtil } from '../../utils/FetchUtil';

// -- Helpers ------------------------------------------------------------------
const createDataWallets = (count: number): DataWallet[] =>
  Array.from({ length: count }, (_, i) => ({ id: `w${i}`, ios_schema: `w${i}://` }));

const toWcWallet = (id: string) => ({ id, name: id }) as WcWallet;

function mockApi(dataWallets: DataWallet[]) {
  const getSpy = jest.spyOn(FetchUtil.prototype, 'get').mockImplementation((async (args: {
    path?: string;
    params?: Record<string, string>;
  }) => {
    // The shared Platform.select mock only resolves `ios` keys, so the data path may be undefined
    if (!args.path || args.path === 'getIosData' || args.path === 'getAndroidData') {
      return { data: dataWallets };
    }
    if (args.path === '/getWallets') {
      const include = args.params?.['include']?.split(',').filter(Boolean) ?? [];

      return { data: include.map(toWcWallet), count: include.length };
    }

    return undefined;
  }) as any);
  jest.spyOn(FetchUtil.prototype, 'fetchImage').mockResolvedValue(undefined as any);

  return getSpy;
}

// -- Tests --------------------------------------------------------------------
describe('ApiController', () => {
  describe('fetchInstalledWallets', () => {
    const globalAny = global as any;
    const originalApplication = globalAny.Application;

    afterEach(() => {
      jest.restoreAllMocks();
      globalAny.Application = originalApplication;
      OptionsController.setIncludeWalletIds(undefined);
      OptionsController.setExcludeWalletIds(undefined);
      OptionsController.setCustomWallets(undefined);
      ApiController.state.installed = [];
    });

    it('should check every wallet in batches and request the installed ones', async () => {
      const installed = new Set(['w0', 'w25', 'w59']);
      globalAny.Application = {
        isAppInstalled: jest.fn(async (scheme: string) => installed.has(scheme))
      };
      const getSpy = mockApi(createDataWallets(60));

      await ApiController.fetchInstalledWallets();

      expect(globalAny.Application.isAppInstalled).toHaveBeenCalledTimes(60);
      const walletsCall = getSpy.mock.calls.find(([args]) => args.path === '/getWallets');
      expect(walletsCall?.[0].params?.['include']).toBe('w0,w25,w59');
      expect(ApiController.state.installed.map(({ id }) => id)).toEqual(['w0', 'w25', 'w59']);
    });

    it('should not check wallets listed in excludeWalletIds', async () => {
      const isAppInstalled = jest.fn().mockResolvedValue(true);
      globalAny.Application = { isAppInstalled };
      OptionsController.setExcludeWalletIds(['w1', 'w3']);
      const getSpy = mockApi(createDataWallets(5));

      await ApiController.fetchInstalledWallets();

      const checkedSchemes = isAppInstalled.mock.calls.map(([scheme]) => scheme);
      expect(checkedSchemes).toEqual(['w0', 'w2', 'w4']);
      const walletsCall = getSpy.mock.calls.find(([args]) => args.path === '/getWallets');
      expect(walletsCall?.[0].params?.['include']).toBe('w0,w2,w4');
      expect(walletsCall?.[0].params?.['exclude']).toBe('w1,w3');
    });

    it('should only check wallets listed in includeWalletIds', async () => {
      const isAppInstalled = jest.fn().mockResolvedValue(true);
      globalAny.Application = { isAppInstalled };
      OptionsController.setIncludeWalletIds(['w2', 'w4']);
      mockApi(createDataWallets(5));

      await ApiController.fetchInstalledWallets();

      expect(isAppInstalled.mock.calls.map(([scheme]) => scheme)).toEqual(['w2', 'w4']);
    });

    it('should still check custom wallets and merge them after API wallets', async () => {
      const installed = new Set(['w1', 'custom-a']);
      globalAny.Application = {
        isAppInstalled: jest.fn(async (scheme: string) => installed.has(scheme))
      };
      const customWallets = [
        { id: 'custom-a', name: 'Custom A', ios_schema: 'custom-a://' },
        { id: 'custom-b', name: 'Custom B', ios_schema: 'custom-b://' }
      ] as unknown as CustomWallet[];
      OptionsController.setCustomWallets(customWallets);
      mockApi(createDataWallets(3));

      await ApiController.fetchInstalledWallets();

      expect(globalAny.Application.isAppInstalled).toHaveBeenCalledWith('custom-a');
      expect(globalAny.Application.isAppInstalled).toHaveBeenCalledWith('custom-b');
      expect(ApiController.state.installed.map(({ id }) => id)).toEqual(['w1', 'custom-a']);
    });

    it('should use one getInstalledApps call for API wallets and one for custom wallets', async () => {
      const installed = new Set(['w1', 'w40', 'custom-b']);
      const getInstalledApps = jest.fn(async (ids: string[]) =>
        ids.filter(id => installed.has(id))
      );
      const isAppInstalled = jest.fn();
      globalAny.Application = { getInstalledApps, isAppInstalled };
      OptionsController.setCustomWallets([
        { id: 'custom-a', name: 'Custom A', ios_schema: 'custom-a://' },
        { id: 'custom-b', name: 'Custom B', ios_schema: 'custom-b://' }
      ] as unknown as CustomWallet[]);
      const getSpy = mockApi(createDataWallets(60));

      await ApiController.fetchInstalledWallets();

      expect(getInstalledApps).toHaveBeenCalledTimes(2);
      expect(getInstalledApps.mock.calls[0]?.[0]).toHaveLength(60);
      expect(getInstalledApps.mock.calls[1]?.[0]).toEqual(['custom-a', 'custom-b']);
      expect(isAppInstalled).not.toHaveBeenCalled();
      const walletsCall = getSpy.mock.calls.find(([args]) => args.path === '/getWallets');
      expect(walletsCall?.[0].params?.['include']).toBe('w1,w40');
      expect(ApiController.state.installed.map(({ id }) => id)).toEqual(['w1', 'w40', 'custom-b']);
    });

    it('should not request /getWallets when nothing is installed', async () => {
      globalAny.Application = { isAppInstalled: jest.fn().mockResolvedValue(false) };
      const getSpy = mockApi(createDataWallets(3));

      await ApiController.fetchInstalledWallets();

      expect(getSpy.mock.calls.some(([args]) => args.path === '/getWallets')).toBe(false);
      expect(ApiController.state.installed).toEqual([]);
    });
  });
  describe('searchWallet', () => {
    afterEach(() => {
      jest.restoreAllMocks();
    });

    // BUG: searchWallet sends the search text untrimmed, so '  rainbow  ' is a different query. Fixed in a separate PR; then change it.failing to it.
    it.failing('should send the same search for text typed with surrounding spaces', async () => {
      const getSpy = mockApi([]);

      await ApiController.searchWallet({ search: '  rainbow  ' });

      const walletsCall = getSpy.mock.calls.find(([args]) => args.path === '/getWallets');
      expect(walletsCall?.[0].params?.['search']).toBe('rainbow');
    });
  });
  describe('featured and recommended wallets', () => {
    const originalFetch = global.fetch;
    let getWalletsParams: Record<string, string>[] = [];
    let apiWallets: WcWallet[] = [];

    const parseParams = (url: string) =>
      Object.fromEntries(new URLSearchParams(url.split('?')[1] ?? '').entries());

    beforeEach(() => {
      getWalletsParams = [];
      OptionsController.setStorage({
        getKeys: async () => [],
        getEntries: async () => [],
        getItem: async () => undefined,
        setItem: async () => {},
        removeItem: async () => {}
      });
      // Fake only the API boundary; FetchUtil and ApiController run for real
      global.fetch = jest.fn(async (input: unknown) => {
        const url = String(input);
        if (url.includes('/getWallets?')) getWalletsParams.push(parseParams(url));

        return {
          ok: true,
          status: 200,
          headers: { get: (key: string) => (key === 'content-type' ? 'application/json' : null) },
          json: async () => ({ data: apiWallets, count: apiWallets.length })
        };
      }) as unknown as typeof fetch;
    });

    afterEach(() => {
      global.fetch = originalFetch;
      resetControllers();
    });

    it('should keep the featuredWalletIds order when the API returns another order', async () => {
      OptionsController.setFeaturedWalletIds(['rainbow', 'metamask', 'trust']);
      ApiController.state.installed = [toWcWallet('installed-1')];
      apiWallets = ['metamask', 'trust', 'rainbow'].map(toWcWallet);

      await ApiController.fetchFeaturedWallets();

      expect(ApiController.state.featured.map(({ id }) => id)).toEqual([
        'rainbow',
        'metamask',
        'trust'
      ]);
      expect(getWalletsParams[0]).toMatchObject({
        include: 'rainbow,metamask,trust',
        exclude: 'installed-1',
        entries: '3'
      });
    });

    it('should exclude installed, excluded and featured wallets from the recommended request', async () => {
      ApiController.state.installed = [toWcWallet('installed-1')];
      OptionsController.setExcludeWalletIds(['excluded-1']);
      OptionsController.setFeaturedWalletIds(['featured-1', 'featured-2']);
      apiWallets = [toWcWallet('recommended-1')];

      await ApiController.fetchRecommendedWallets();

      expect(getWalletsParams[0]?.['exclude']).toBe('installed-1,excluded-1,featured-1,featured-2');
      expect(ApiController.state.recommended.map(({ id }) => id)).toEqual(['recommended-1']);
    });
  });
});
