/* eslint-disable no-bitwise */

import { Linking, Platform } from 'react-native';
import {
  BlockchainAdapter,
  ConstantsUtil as CommonConstants,
  NumberUtil,
  type AdapterType,
  type Balance,
  type CaipAddress,
  type CaipNetwork,
  type ChainNamespace,
  type SocialProvider,
  type LinkingRecord,
  type DataWallet,
  type SdkVersion
} from '@reown/appkit-common-react-native';

import * as ct from 'countries-and-timezones';

import { ConstantsUtil } from './ConstantsUtil';
import { OptionsController } from '../controllers/OptionsController';

// -- Helpers -----------------------------------------------------------------
/**
 * Returns the bare scheme of an iOS deep link: `phantom://` -> `phantom`.
 */
function getIosScheme(deepLink?: string): string | undefined {
  const scheme = deepLink?.split(':')[0]?.trim();

  return scheme || undefined;
}

/**
 * Prefer the native `isAppInstalled` from `@walletconnect/react-native-compat` (available on iOS
 * since 2.10.5). It resolves a boolean, while `Linking.canOpenURL` rejects for every scheme not
 * listed in `LSApplicationQueriesSchemes`, and each rejection symbolicates a native stack on the
 * JS thread. Falls back to `Linking.canOpenURL` when compat's native module is not linked
 * (e.g. Expo Go, where `global.Application` may be `expo-application`).
 */
async function isAppInstalledIos(deepLink?: string): Promise<boolean> {
  try {
    const scheme = getIosScheme(deepLink);
    if (!deepLink || !scheme) {
      return false;
    }

    //@ts-ignore
    if (typeof global?.Application?.isAppInstalled === 'function') {
      //@ts-ignore
      return Boolean(await global.Application.isAppInstalled(scheme));
    }

    // canOpenURL needs a URL, so a bare scheme like `zerion` becomes `zerion://`
    return await Linking.canOpenURL(deepLink.includes('://') ? deepLink : `${scheme}://`);
  } catch (error) {
    return false;
  }
}

/**
 * Returns the id the platform checks for a wallet: the bare iOS scheme or the Android package name.
 */
function getPlatformAppId(wallet: DataWallet): string | undefined {
  if (Platform.OS === 'ios') {
    return getIosScheme(wallet.ios_schema);
  }

  if (Platform.OS === 'android') {
    return wallet.android_app_id?.trim() || undefined;
  }

  return undefined;
}

/**
 * Batch lookup from `@walletconnect/react-native-compat` (>= 2.26.2). It is only set when compat's
 * native module provides it, so older compat versions and `expo-application` don't have it.
 */
function getInstalledAppsFn(): ((ids: string[]) => Promise<unknown>) | undefined {
  //@ts-ignore
  const fn = global?.Application?.getInstalledApps;

  return typeof fn === 'function' ? fn : undefined;
}

async function isAppInstalledAndroid(packageName?: string): Promise<boolean> {
  try {
    //@ts-ignore
    if (!packageName || typeof global?.Application?.isAppInstalled !== 'function') {
      return Promise.resolve(false);
    }

    //@ts-ignore
    return global?.Application?.isAppInstalled(packageName);
  } catch (error) {
    return Promise.resolve(false);
  }
}

// -- Utility --------------------------------------------------------------------
export const CoreHelperUtil = {
  isPairingExpired(expiry?: number) {
    return expiry ? expiry - Date.now() <= ConstantsUtil.TEN_SEC_MS : true;
  },

  isAllowedRetry(lastRetry: number) {
    return Date.now() - lastRetry >= ConstantsUtil.ONE_SEC_MS;
  },

  isCaipAddress(address?: unknown): address is CaipAddress {
    if (typeof address !== 'string') {
      return false;
    }

    const sections = address.split(':');
    const namespace = sections[0];

    return (
      sections.filter(Boolean).length === 3 &&
      (namespace as string) in CommonConstants.CHAIN_NAME_MAP
    );
  },

  getPairingExpiry() {
    return Date.now() + ConstantsUtil.FOUR_MINUTES_MS;
  },

  getNetworkId(caipAddress: CaipAddress | undefined) {
    return caipAddress?.split(':')[1];
  },

  getPlainAddress(address: CaipAddress | string | undefined) {
    if (this.isCaipAddress(address)) {
      return address?.split(':')[2];
    }

    return address;
  },

  async wait(milliseconds: number) {
    return new Promise(resolve => {
      setTimeout(resolve, milliseconds);
    });
  },

  isHttpUrl(url: string) {
    return url.startsWith('http://') || url.startsWith('https://');
  },

  isLinkModeURL(url?: string) {
    if (!url) {
      return false;
    }

    return CoreHelperUtil.isHttpUrl(url) && url.includes('wc_ev');
  },

  formatNativeUrl(appUrl: string, wcUri: string): LinkingRecord {
    if (CoreHelperUtil.isLinkModeURL(wcUri)) {
      return {
        redirect: wcUri,
        href: wcUri
      };
    }

    if (CoreHelperUtil.isHttpUrl(appUrl)) {
      return this.formatUniversalUrl(appUrl, wcUri);
    }
    let safeAppUrl = appUrl;
    if (!safeAppUrl.includes('://')) {
      safeAppUrl = appUrl.replaceAll('/', '').replaceAll(':', '');
      safeAppUrl = `${safeAppUrl}://`;
    }
    if (!safeAppUrl.endsWith('/')) {
      safeAppUrl = `${safeAppUrl}/`;
    }
    const encodedWcUrl = encodeURIComponent(wcUri);

    return {
      redirect: `${safeAppUrl}wc?uri=${encodedWcUrl}`,
      href: safeAppUrl
    };
  },

  formatUniversalUrl(appUrl: string, wcUri: string, provider?: SocialProvider): LinkingRecord {
    if (CoreHelperUtil.isLinkModeURL(wcUri)) {
      return {
        redirect: wcUri,
        href: wcUri
      };
    }

    if (!CoreHelperUtil.isHttpUrl(appUrl)) {
      return this.formatNativeUrl(appUrl, wcUri);
    }
    let safeAppUrl = appUrl;
    if (!safeAppUrl.endsWith('/')) {
      safeAppUrl = `${safeAppUrl}/`;
    }
    const encodedWcUrl = encodeURIComponent(wcUri);
    let redirect = `${safeAppUrl}wc?uri=${encodedWcUrl}`;

    if (provider) {
      redirect = `${redirect}&provider=${encodeURIComponent(provider)}`;
      const projectId = OptionsController.state.projectId.trim();
      if (projectId) {
        redirect = `${redirect}&projectId=${encodeURIComponent(projectId)}`;
      }
    }

    return {
      redirect,
      href: safeAppUrl
    };
  },

  async openLink(url: string) {
    try {
      await Linking.openURL(url);
    } catch (error) {
      throw new Error(ConstantsUtil.LINKING_ERROR);
    }
  },

  formatBalance(balance: string | undefined, symbol: string | undefined, decimals = 3) {
    let formattedBalance;

    if (balance === '0') {
      formattedBalance = '0.000';
    } else if (typeof balance === 'string') {
      const number = NumberUtil.bigNumber(balance);
      if (!number.isZero()) {
        const regex = new RegExp(`^-?\\d+(?:\\.\\d{0,${decimals}})?`, 'u');
        // toFixed() writes every digit. toString() would turn 0.0000003673 into 3.673e-7, which
        // the regex cuts to 3.673
        formattedBalance = number.toFixed().match(regex)?.[0];
      }
    }

    return formattedBalance ? `${formattedBalance} ${symbol}` : `0.000 ${symbol || ''}`;
  },

  isAddress(address: string, namespace: ChainNamespace = 'eip155'): boolean {
    switch (namespace) {
      case 'eip155':
        if (!/^(?:0x)?[0-9a-f]{40}$/iu.test(address)) {
          return false;
        } else if (
          /^(?:0x)?[0-9a-f]{40}$/iu.test(address) ||
          /^(?:0x)?[0-9A-F]{40}$/iu.test(address)
        ) {
          return true;
        }

        return false;
      case 'solana':
        return /[1-9A-HJ-NP-Za-km-z]{32,44}$/iu.test(address);

      default:
        return false;
    }
  },

  getApiUrl() {
    return CommonConstants.API_URL;
  },

  getBlockchainApiUrl() {
    return CommonConstants.BLOCKCHAIN_API_RPC_URL;
  },

  getBlockchainStagingApiUrl() {
    return CommonConstants.BLOCKCHAIN_API_RPC_URL_STAGING;
  },

  getAnalyticsUrl() {
    return CommonConstants.PULSE_API_URL;
  },

  getCountryFromTimezone() {
    try {
      const { timeZone } = new Intl.DateTimeFormat().resolvedOptions();
      const country = ct.getCountryForTimezone(timeZone);

      return country ? country.id : 'US'; // 'id' is the ISO country code (e.g., "US" for United States)
    } catch (error) {
      return 'US';
    }
  },

  getUUID() {
    if ((global as any)?.crypto.getRandomValues) {
      const buffer = new Uint8Array(16);
      (global as any)?.crypto.getRandomValues(buffer);

      // Set the version (4) and variant (8, 9, A, or B) bits
      buffer[6] = (buffer[6] ?? 0 & 0x0f) | 0x40;
      buffer[8] = (buffer[8] ?? 0 & 0x3f) | 0x80;

      // Convert the buffer to a hexadecimal string
      const hexString = Array.from(buffer, byte => byte.toString(16).padStart(2, '0')).join('');
      const formatted = `${hexString.slice(0, 8)}-${hexString.slice(8, 12)}-${hexString.slice(
        12,
        16
      )}-${hexString.slice(16, 20)}-${hexString.slice(20)}`;

      return formatted;
    }

    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/gu, c => {
      const r = (Math.random() * 16) | 0;
      const v = c === 'x' ? r : (r & 0x3) | 0x8;

      return v.toString(16);
    });
  },

  getBundleId(): string | undefined {
    if ((global as any)?.Application?.applicationId) {
      return (global as any)?.Application?.applicationId;
    }

    return undefined;
  },

  parseError(error: any): string {
    if (typeof error === 'string') {
      return error;
    } else if (typeof error?.issues?.[0]?.message === 'string') {
      return error.issues[0].message;
    } else if (error instanceof Error) {
      return error.message;
    }

    return 'Unknown error';
  },

  async checkInstalled(wallet: DataWallet): Promise<boolean> {
    let isInstalled = false;
    const scheme = wallet.ios_schema;
    const appId = wallet.android_app_id;
    try {
      isInstalled = await Platform.select({
        ios: isAppInstalledIos(scheme),
        android: isAppInstalledAndroid(appId),
        default: Promise.resolve(false)
      });
    } catch {
      isInstalled = false;
    }

    return isInstalled;
  },

  /**
   * Checks wallets in batches, yielding the JS thread between batches so a long list
   * doesn't block it in a single chunk.
   */
  async checkInstalledInBatches(
    wallets: DataWallet[] = [],
    batchSize: number = ConstantsUtil.INSTALLED_CHECK_BATCH_SIZE
  ): Promise<{ id: string; isInstalled: boolean }[]> {
    const results: { id: string; isInstalled: boolean }[] = [];

    for (let i = 0; i < wallets.length; i += batchSize) {
      if (i > 0) {
        await new Promise(resolve => setTimeout(resolve, 0));
      }

      const batch = wallets.slice(i, i + batchSize);
      const batchResults = await Promise.all(
        batch.map(async wallet => ({
          id: wallet.id,
          isInstalled: await CoreHelperUtil.checkInstalled(wallet)
        }))
      );
      results.push(...batchResults);
    }

    return results;
  },

  /**
   * Checks which wallets are installed with a single native call when compat provides
   * `getInstalledApps`, instead of one `isAppInstalled` call per wallet. Falls back to
   * `checkInstalledInBatches` when it isn't available, rejects or returns something unexpected.
   */
  async checkInstalledWallets(
    wallets: DataWallet[] = []
  ): Promise<{ id: string; isInstalled: boolean }[]> {
    const getInstalledApps = getInstalledAppsFn();
    if (!wallets.length || !getInstalledApps) {
      return CoreHelperUtil.checkInstalledInBatches(wallets);
    }

    try {
      const appIds = wallets.map(getPlatformAppId);
      const uniqueAppIds = [...new Set(appIds.filter((id): id is string => !!id))];
      const installedAppIds = uniqueAppIds.length ? await getInstalledApps(uniqueAppIds) : [];

      if (!Array.isArray(installedAppIds)) {
        return CoreHelperUtil.checkInstalledInBatches(wallets);
      }

      const installed = new Set(installedAppIds);

      return wallets.map((wallet, index) => {
        const appId = appIds[index];

        return { id: wallet.id, isInstalled: !!appId && installed.has(appId) };
      });
    } catch {
      return CoreHelperUtil.checkInstalledInBatches(wallets);
    }
  },

  isValidEmail(email: string) {
    return ConstantsUtil.EMAIL_REGEX.test(email);
  },

  allSettled(promises: Promise<unknown>[]) {
    return Promise.all(
      promises.map(promise =>
        promise
          .then(value => ({ status: 'fulfilled', value }))
          .catch(reason => ({ status: 'rejected', reason }))
      )
    );
  },

  calculateAndFormatBalance(array?: Balance[]) {
    if (!array?.length) {
      return { dollars: '0', pennies: '00' };
    }

    let sum = 0;
    for (const item of array) {
      sum += item?.value ?? 0;
    }

    const roundedNumber = sum.toFixed(2);
    const [dollars, pennies] = roundedNumber.split('.');

    return { dollars, pennies };
  },

  sortNetworks(
    approvedCaipNetworkIds: `${string}:${string}`[] | undefined,
    requestedCaipNetworks: CaipNetwork[] = []
  ) {
    const approvedIds = approvedCaipNetworkIds;
    const requested = [...requestedCaipNetworks];

    if (approvedIds?.length) {
      requested?.sort((a, b) => {
        if (approvedIds.includes(a.id) && !approvedIds.includes(b.id)) return -1;
        if (approvedIds.includes(b.id) && !approvedIds.includes(a.id)) return 1;

        return 0;
      });
    }

    return requested;
  },

  debounce<F extends (...args: any[]) => any>(func: F, wait: number) {
    let timeout: ReturnType<typeof setTimeout> | null = null;

    return function (...args: Parameters<F>) {
      if (timeout) {
        clearTimeout(timeout);
      }

      timeout = setTimeout(() => {
        func(...args);
      }, wait);
    };
  },

  generateSdkVersion(adapters: BlockchainAdapter[], version: string): SdkVersion {
    const hasNoAdapters = adapters.length === 0;
    const universalType: AdapterType = 'universal';

    const adapterNames = hasNoAdapters
      ? universalType
      : adapters
          .sort((a, b) => a.adapterType.localeCompare(b.adapterType))
          .map(adapter => adapter.adapterType)
          .join(',');

    return `react-native-${adapterNames}-${version}`;
  },

  getRequestedCaipNetworkIds() {
    const chains = OptionsController.state.requestedNetworks;
    if (!chains) return [];

    const requestedIds = chains.map(caipNetwork => caipNetwork.caipNetworkId);

    return requestedIds;
  }
};
