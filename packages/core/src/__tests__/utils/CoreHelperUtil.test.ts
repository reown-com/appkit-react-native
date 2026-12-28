import { Linking, Platform } from 'react-native';
import type { DataWallet, SocialProvider } from '@reown/appkit-common-react-native';

import { CoreHelperUtil } from '../../utils/CoreHelperUtil';
import { OptionsController } from '../../controllers/OptionsController';

const WEB_WALLET_URL = 'https://web-wallet.walletconnect.org';
const WC_URI = 'wc:topic@2?relay-protocol=irn&symKey=key';
const ENCODED_WC_URI = encodeURIComponent(WC_URI);

describe('CoreHelperUtil', () => {
  afterEach(() => {
    OptionsController.setProjectId('');
  });

  describe('formatUniversalUrl', () => {
    it('should add the encoded provider and project id for social login', () => {
      OptionsController.setProjectId('test-project-id');
      const { redirect, href } = CoreHelperUtil.formatUniversalUrl(
        WEB_WALLET_URL,
        WC_URI,
        'google'
      );
      expect(redirect).toBe(
        `${WEB_WALLET_URL}/wc?uri=${ENCODED_WC_URI}&provider=google&projectId=test-project-id`
      );
      expect(href).toBe(`${WEB_WALLET_URL}/`);
    });

    it('should encode special characters in the provider and project id', () => {
      OptionsController.setProjectId('proj+id=1&x');
      const { redirect } = CoreHelperUtil.formatUniversalUrl(
        WEB_WALLET_URL,
        WC_URI,
        'email+test' as SocialProvider
      );
      expect(redirect).toBe(
        `${WEB_WALLET_URL}/wc?uri=${ENCODED_WC_URI}&provider=email%2Btest&projectId=proj%2Bid%3D1%26x`
      );
    });

    it('should omit the project id when it is blank', () => {
      OptionsController.setProjectId('  ');
      const { redirect } = CoreHelperUtil.formatUniversalUrl(WEB_WALLET_URL, WC_URI, 'email');
      expect(redirect).toBe(`${WEB_WALLET_URL}/wc?uri=${ENCODED_WC_URI}&provider=email`);
    });

    it('should not add the project id without a provider', () => {
      OptionsController.setProjectId('test-project-id');
      const { redirect } = CoreHelperUtil.formatUniversalUrl('https://wallet.example.com', WC_URI);
      expect(redirect).toBe(`https://wallet.example.com/wc?uri=${ENCODED_WC_URI}`);
    });
  });

  describe('formatNativeUrl', () => {
    it('should not add the project id to a native deep link', () => {
      OptionsController.setProjectId('test-project-id');
      const { redirect, href } = CoreHelperUtil.formatNativeUrl('wallet://', WC_URI);
      expect(redirect).toBe(`wallet://wc?uri=${ENCODED_WC_URI}`);
      expect(href).toBe('wallet://');
    });

    it('should not add the project id to a universal deep link', () => {
      OptionsController.setProjectId('test-project-id');
      const { redirect } = CoreHelperUtil.formatNativeUrl('https://wallet.example.com', WC_URI);
      expect(redirect).toBe(`https://wallet.example.com/wc?uri=${ENCODED_WC_URI}`);
    });

    it.each(['rainbow:', 'rainbow'])(
      'should turn the incomplete scheme %p into a valid deep link',
      appUrl => {
        const { redirect, href } = CoreHelperUtil.formatNativeUrl(appUrl, WC_URI);
        expect(href).toBe('rainbow://');
        expect(redirect).toBe(`rainbow://wc?uri=${ENCODED_WC_URI}`);
      }
    );

    it('should open a link mode URI as is instead of wrapping it in the wallet scheme', () => {
      const linkModeUri = 'https://wallet.example.com/wc?wc_ev=encoded-envelope&topic=abc';
      const { redirect, href } = CoreHelperUtil.formatNativeUrl('wallet://', linkModeUri);
      expect(redirect).toBe(linkModeUri);
      expect(href).toBe(linkModeUri);
    });
  });

  describe('checkInstalled (iOS)', () => {
    const globalAny = global as any;
    const originalApplication = globalAny.Application;
    const canOpenURL = Linking.canOpenURL as jest.Mock;

    afterEach(() => {
      globalAny.Application = originalApplication;
      canOpenURL.mockReset();
      canOpenURL.mockResolvedValue(false);
    });

    it('should use Application.isAppInstalled with the bare scheme when available', async () => {
      const isAppInstalled = jest.fn().mockResolvedValue(true);
      globalAny.Application = { isAppInstalled };

      const result = await CoreHelperUtil.checkInstalled({ id: '1', ios_schema: 'phantom://' });

      expect(result).toBe(true);
      expect(isAppInstalled).toHaveBeenCalledWith('phantom');
      expect(canOpenURL).not.toHaveBeenCalled();
    });

    it('should return false when Application.isAppInstalled resolves false', async () => {
      globalAny.Application = { isAppInstalled: jest.fn().mockResolvedValue(false) };

      await expect(
        CoreHelperUtil.checkInstalled({ id: '1', ios_schema: 'phantom://' })
      ).resolves.toBe(false);
    });

    it('should return false when Application.isAppInstalled rejects', async () => {
      globalAny.Application = { isAppInstalled: jest.fn().mockRejectedValue(new Error('boom')) };

      await expect(
        CoreHelperUtil.checkInstalled({ id: '1', ios_schema: 'phantom://' })
      ).resolves.toBe(false);
    });

    it.each([
      ['metamask://', 'metamask'],
      ['metamask://wc?uri=abc', 'metamask'],
      ['  trust://  ', 'trust'],
      ['rainbow:', 'rainbow'],
      ['zerion', 'zerion']
    ])('should normalize %p to %p', async (deepLink, expected) => {
      const isAppInstalled = jest.fn().mockResolvedValue(true);
      globalAny.Application = { isAppInstalled };

      await CoreHelperUtil.checkInstalled({ id: '1', ios_schema: deepLink });

      expect(isAppInstalled).toHaveBeenCalledWith(expected);
    });

    it.each([undefined, '', '://'])('should return false without checking for %p', async scheme => {
      const isAppInstalled = jest.fn().mockResolvedValue(true);
      globalAny.Application = { isAppInstalled };

      const result = await CoreHelperUtil.checkInstalled({ id: '1', ios_schema: scheme });

      expect(result).toBe(false);
      expect(isAppInstalled).not.toHaveBeenCalled();
      expect(canOpenURL).not.toHaveBeenCalled();
    });

    it('should fall back to Linking.canOpenURL when isAppInstalled is not available', async () => {
      // e.g. expo-application owns global.Application (Expo Go)
      globalAny.Application = { applicationName: 'expo' };
      canOpenURL.mockResolvedValue(true);

      const result = await CoreHelperUtil.checkInstalled({ id: '1', ios_schema: 'phantom://' });

      expect(result).toBe(true);
      expect(canOpenURL).toHaveBeenCalledWith('phantom://');
    });

    it.each([
      ['zerion', 'zerion://'],
      ['rainbow:', 'rainbow://'],
      ['metamask://wc?uri=abc', 'metamask://wc?uri=abc']
    ])('should pass a valid URL to Linking.canOpenURL for %p', async (deepLink, expected) => {
      globalAny.Application = undefined;
      canOpenURL.mockResolvedValue(true);

      await CoreHelperUtil.checkInstalled({ id: '1', ios_schema: deepLink });

      expect(canOpenURL).toHaveBeenCalledWith(expected);
    });

    it('should fall back to Linking.canOpenURL when global.Application is undefined', async () => {
      globalAny.Application = undefined;
      canOpenURL.mockResolvedValue(true);

      await expect(
        CoreHelperUtil.checkInstalled({ id: '1', ios_schema: 'phantom://' })
      ).resolves.toBe(true);
    });

    it('should return false when Linking.canOpenURL rejects', async () => {
      globalAny.Application = undefined;
      canOpenURL.mockRejectedValue(new Error('Add phantom to LSApplicationQueriesSchemes'));

      await expect(
        CoreHelperUtil.checkInstalled({ id: '1', ios_schema: 'phantom://' })
      ).resolves.toBe(false);
    });
  });

  describe('checkInstalledInBatches', () => {
    const globalAny = global as any;
    const originalApplication = globalAny.Application;

    beforeEach(() => {
      jest.useFakeTimers();
    });

    afterEach(() => {
      jest.useRealTimers();
      globalAny.Application = originalApplication;
    });

    // Runs the batch check while flushing the setTimeout(0) the util uses between batches
    const runBatches = async (
      ...args: Parameters<typeof CoreHelperUtil.checkInstalledInBatches>
    ) => {
      const promise = CoreHelperUtil.checkInstalledInBatches(...args);
      await jest.runAllTimersAsync();

      return promise;
    };

    const createWallets = (count: number): DataWallet[] =>
      Array.from({ length: count }, (_, i) => ({ id: `w${i}`, ios_schema: `w${i}://` }));

    it('should check every wallet and keep the input order', async () => {
      const installed = new Set(['w3', 'w21', 'w44']);
      const isAppInstalled = jest.fn(async (scheme: string) => installed.has(scheme));
      globalAny.Application = { isAppInstalled };

      const wallets = createWallets(45);
      const results = await runBatches(wallets, 20);

      expect(isAppInstalled).toHaveBeenCalledTimes(45);
      expect(results.map(({ id }) => id)).toEqual(wallets.map(({ id }) => id));
      expect(results.filter(r => r.isInstalled).map(r => r.id)).toEqual(['w3', 'w21', 'w44']);
    });

    it('should not run more than batchSize checks at the same time', async () => {
      let inFlight = 0;
      let maxInFlight = 0;
      globalAny.Application = {
        isAppInstalled: jest.fn(async () => {
          inFlight++;
          maxInFlight = Math.max(maxInFlight, inFlight);
          await Promise.resolve();
          inFlight--;

          return false;
        })
      };

      await runBatches(createWallets(45), 20);

      expect(maxInFlight).toBe(20);
    });

    it('should yield to the event loop between batches', async () => {
      const isAppInstalled = jest.fn().mockResolvedValue(false);
      globalAny.Application = { isAppInstalled };

      let callsWhenTimerFired = -1;
      setTimeout(() => {
        callsWhenTimerFired = isAppInstalled.mock.calls.length;
      }, 0);

      await runBatches(createWallets(45), 20);

      // The timer queued before the checks runs after the first batch, not after all of them
      expect(callsWhenTimerFired).toBe(20);
    });

    it('should return an empty array for no wallets', async () => {
      await expect(runBatches([])).resolves.toEqual([]);
      await expect(runBatches(undefined)).resolves.toEqual([]);
    });
  });

  describe('checkInstalledWallets', () => {
    const globalAny = global as any;
    const originalApplication = globalAny.Application;
    const originalOS = Platform.OS;

    afterEach(() => {
      jest.restoreAllMocks();
      globalAny.Application = originalApplication;
      (Platform as any).OS = originalOS;
    });

    it('should check all wallets with a single getInstalledApps call on iOS', async () => {
      const getInstalledApps = jest.fn().mockResolvedValue(['metamask', 'zerion']);
      const isAppInstalled = jest.fn();
      globalAny.Application = { getInstalledApps, isAppInstalled };

      const results = await CoreHelperUtil.checkInstalledWallets([
        { id: 'mm', ios_schema: 'metamask://' },
        { id: 'trust', ios_schema: 'trust://' },
        { id: 'zerion', ios_schema: 'zerion' },
        { id: 'none' }
      ]);

      expect(getInstalledApps).toHaveBeenCalledTimes(1);
      expect(getInstalledApps).toHaveBeenCalledWith(['metamask', 'trust', 'zerion']);
      expect(isAppInstalled).not.toHaveBeenCalled();
      expect(results).toEqual([
        { id: 'mm', isInstalled: true },
        { id: 'trust', isInstalled: false },
        { id: 'zerion', isInstalled: true },
        { id: 'none', isInstalled: false }
      ]);
    });

    it('should use Android package names on Android', async () => {
      (Platform as any).OS = 'android';
      const getInstalledApps = jest.fn().mockResolvedValue(['io.metamask']);
      globalAny.Application = { getInstalledApps };

      const results = await CoreHelperUtil.checkInstalledWallets([
        { id: 'mm', ios_schema: 'metamask://', android_app_id: ' io.metamask ' },
        { id: 'trust', android_app_id: 'com.wallet.crypto.trustapp' },
        { id: 'ios-only', ios_schema: 'zerion://' }
      ]);

      expect(getInstalledApps).toHaveBeenCalledWith(['io.metamask', 'com.wallet.crypto.trustapp']);
      expect(results.filter(r => r.isInstalled).map(r => r.id)).toEqual(['mm']);
    });

    it('should send each app id once when wallets share it', async () => {
      const getInstalledApps = jest.fn().mockResolvedValue(['metamask']);
      globalAny.Application = { getInstalledApps };

      const results = await CoreHelperUtil.checkInstalledWallets([
        { id: 'a', ios_schema: 'metamask://' },
        { id: 'b', ios_schema: 'metamask://wc' }
      ]);

      expect(getInstalledApps).toHaveBeenCalledWith(['metamask']);
      expect(results.every(r => r.isInstalled)).toBe(true);
    });

    it('should not call native code when no wallet has an app id', async () => {
      const getInstalledApps = jest.fn();
      globalAny.Application = { getInstalledApps };

      const results = await CoreHelperUtil.checkInstalledWallets([{ id: 'a' }, { id: 'b' }]);

      expect(getInstalledApps).not.toHaveBeenCalled();
      expect(results).toEqual([
        { id: 'a', isInstalled: false },
        { id: 'b', isInstalled: false }
      ]);
    });

    it('should fall back to checkInstalledInBatches when getInstalledApps is not available', async () => {
      const isAppInstalled = jest.fn(async (scheme: string) => scheme === 'trust');
      globalAny.Application = { isAppInstalled };
      const batchSpy = jest.spyOn(CoreHelperUtil, 'checkInstalledInBatches');
      const wallets = [
        { id: 'mm', ios_schema: 'metamask://' },
        { id: 'trust', ios_schema: 'trust://' }
      ];

      const results = await CoreHelperUtil.checkInstalledWallets(wallets);

      expect(batchSpy).toHaveBeenCalledWith(wallets);
      expect(results.filter(r => r.isInstalled).map(r => r.id)).toEqual(['trust']);
    });

    it.each([
      ['rejects', () => Promise.reject(new Error('boom'))],
      [
        'throws',
        () => {
          throw new Error('boom');
        }
      ],
      ['resolves a non-array', () => Promise.resolve(null)]
    ])('should fall back to per-wallet checks when getInstalledApps %s', async (_, impl) => {
      const isAppInstalled = jest.fn(async (scheme: string) => scheme === 'metamask');
      globalAny.Application = { getInstalledApps: jest.fn(impl), isAppInstalled };

      const results = await CoreHelperUtil.checkInstalledWallets([
        { id: 'mm', ios_schema: 'metamask://' },
        { id: 'trust', ios_schema: 'trust://' }
      ]);

      expect(isAppInstalled).toHaveBeenCalledTimes(2);
      expect(results).toEqual([
        { id: 'mm', isInstalled: true },
        { id: 'trust', isInstalled: false }
      ]);
    });

    it('should return an empty array for no wallets', async () => {
      const getInstalledApps = jest.fn();
      globalAny.Application = { getInstalledApps };

      await expect(CoreHelperUtil.checkInstalledWallets([])).resolves.toEqual([]);
      await expect(CoreHelperUtil.checkInstalledWallets(undefined)).resolves.toEqual([]);
      expect(getInstalledApps).not.toHaveBeenCalled();
    });
  });

  describe('formatBalance', () => {
    it.each([
      // Tiny balances that JavaScript prints as 3.673e-7 and 9e-7
      { balance: '0.0000003673', button: '0.000 ETH', account: '0.000000 ETH' },
      { balance: '0.0000009', button: '0.000 ETH', account: '0.000000 ETH' },
      { balance: '0.000001', button: '0.000 ETH', account: '0.000001 ETH' },
      { balance: '0.004938271', button: '0.004 ETH', account: '0.004938 ETH' },
      { balance: '0.0020', button: '0.002 ETH', account: '0.002 ETH' },
      { balance: '12', button: '12 ETH', account: '12 ETH' },
      // The Solana adapter already sends it like this
      { balance: '5e-7', button: '0.000 ETH', account: '0.000000 ETH' },
      // The Bitcoin adapter separates thousands with commas
      { balance: '1,234.56', button: '1234.56 ETH', account: '1234.56 ETH' },
      // Printed as 2.5e+21
      {
        balance: '2500000000000000000000.5',
        button: '2500000000000000000000.5 ETH',
        account: '2500000000000000000000.5 ETH'
      }
    ])('shows $balance as $button and $account', ({ balance, button, account }) => {
      expect(CoreHelperUtil.formatBalance(balance, 'ETH')).toBe(button);
      expect(CoreHelperUtil.formatBalance(balance, 'ETH', 6)).toBe(account);
    });

    it.each(['0', '0.00', '', 'not a number', undefined])('shows %p as 0.000', balance => {
      expect(CoreHelperUtil.formatBalance(balance, 'ETH')).toBe('0.000 ETH');
    });
  });
});
