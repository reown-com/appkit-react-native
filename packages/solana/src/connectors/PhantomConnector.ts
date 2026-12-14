import { ConstantsUtil, type Metadata, type WalletInfo } from '@reown/appkit-common-react-native';
import { DeeplinkConnector } from './DeeplinkConnector';
import type { PhantomConnectorConfig } from '../types';
import { getDeeplinkAppUrl } from '../utils/deeplinkAppUrl';

// phantom.app no longer publishes an Apple app association. phantom.com does, for /ul/*.
const PHANTOM_BASE_URL = 'https://phantom.com/ul/v1';
const PHANTOM_CONNECTOR_STORAGE_KEY = '@appkit/phantom-connector-data';
const PHANTOM_DAPP_KEYPAIR_STORAGE_KEY = '@appkit/phantom-dapp-secret-key';

export class PhantomConnector extends DeeplinkConnector {
  constructor(config?: PhantomConnectorConfig) {
    super({ type: 'phantom', cluster: config?.cluster });
  }

  override getWalletInfo(): WalletInfo {
    return {
      name: ConstantsUtil.PHANTOM_CUSTOM_WALLET.name,
      type: 'external'
    };
  }

  protected getBaseUrl(): string {
    return PHANTOM_BASE_URL;
  }

  protected getStorageKey(): string {
    return PHANTOM_CONNECTOR_STORAGE_KEY;
  }

  protected getDappKeypairStorageKey(): string {
    return PHANTOM_DAPP_KEYPAIR_STORAGE_KEY;
  }

  protected getEncryptionKeyFieldName(): string {
    return 'phantom_encryption_public_key';
  }

  // Phantom rejects `connect` unless `app_url` shares the redirect link's origin or custom scheme
  protected getAppUrl(_metadata: Metadata, redirectLink: string): string {
    return getDeeplinkAppUrl(redirectLink);
  }
}
