/**
 * ConnectingView in deeplink (mobile) mode, with the real ConnectingMobile partial, controllers and
 * StorageUtil over an in-memory storage. AppKit.connect is replaced by a pending wallet approval.
 */
import { act, fireEvent, render } from '@testing-library/react-native';
import { Linking } from 'react-native';
import {
  OptionsController,
  RouterController,
  SnackController,
  StorageUtil,
  WcController
} from '@reown/appkit-core-react-native';
import type { Storage, WcWallet } from '@reown/appkit-common-react-native';
import { ConnectingView } from '../../views/w3m-connecting-view';

const mockConnect = jest.fn();

jest.mock('../../AppKitContext', () => ({
  useInternalAppKit: jest.fn(() => ({ connect: mockConnect }))
}));

jest.mock('../../partials/w3m-connecting-qrcode', () => ({ ConnectingQrCode: () => null }));
jest.mock('../../partials/w3m-connecting-web', () => ({ ConnectingWeb: () => null }));
jest.mock('../../partials/w3m-connecting-header', () => ({ ConnectingHeader: () => null }));

jest.mock(
  '@reown/appkit-ui-react-native',
  () => {
    const { TouchableOpacity, Text: MockText } = require('react-native');
    const Passthrough = ({ children }: any) => children ?? null;

    return {
      Button: ({ children, onPress }: any) => (
        <TouchableOpacity onPress={onPress}>
          <MockText>{children}</MockText>
        </TouchableOpacity>
      ),
      Text: ({ children }: any) => <MockText>{children}</MockText>,
      FlexView: Passthrough,
      ActionEntry: Passthrough,
      LoadingThumbnail: Passthrough,
      WalletImage: () => null,
      Link: () => null,
      IconBox: () => null,
      useCustomDimensions: () => ({ padding: 0 }),
      Spacing: new Proxy({}, { get: () => 0 })
    };
  },
  { virtual: true }
);

const WC_URI = 'wc:topic@2?relay-protocol=irn&symKey=key';
const RETRY_URI = 'wc:retry-topic@2?relay-protocol=irn&symKey=key';

const wallet = {
  id: 'mobile-wallet',
  name: 'Mobile Wallet',
  mobile_link: 'mobilewallet://'
} as WcWallet;

const createMemoryStorage = (): Storage => {
  const items = new Map<string, unknown>();

  return {
    getKeys: async () => [...items.keys()],
    getEntries: async <T,>() => [...items.entries()] as [string, T][],
    getItem: async <T,>(key: string) => items.get(key) as T | undefined,
    setItem: async (key, value) => {
      items.set(key, value);
    },
    removeItem: async key => {
      items.delete(key);
    }
  };
};

// A connection attempt the wallet approves or rejects later. Like WalletConnectConnector, it shares
// the pairing URI as soon as the proposal is created.
const pendingApproval = (uri = WC_URI) => {
  let approve!: () => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<void>((res, rej) => {
    approve = res;
    reject = rej;
  });
  mockConnect.mockImplementationOnce(() => {
    WcController.setWcUri(uri);

    return promise;
  });

  return { approve, reject };
};

describe('ConnectingView in deeplink mode', () => {
  let openURL: jest.SpyInstance;

  beforeEach(() => {
    jest.useFakeTimers();
    mockConnect.mockReset();
    OptionsController.setStorage(createMemoryStorage());
    WcController.resetState();
    WcController.setRecentWallets([]);
    RouterController.state.data = { wallet };
    openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    jest.spyOn(SnackController, 'showError').mockImplementation(() => {});
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('opens the wallet with the pairing URI and remembers it once the wallet approves', async () => {
    const attempt = pendingApproval();

    const view = render(<ConnectingView />);
    await act(async () => {});

    expect(openURL).toHaveBeenCalledWith(`mobilewallet://wc?uri=${encodeURIComponent(WC_URI)}`);
    // Not approved yet, so the wallet isn't remembered
    expect(await StorageUtil.getWalletConnectDeepLink()).toBeUndefined();

    await act(async () => {
      attempt.approve();
    });

    expect(await StorageUtil.getWalletConnectDeepLink()).toEqual({
      name: 'Mobile Wallet',
      href: 'mobilewallet://'
    });
    expect(WcController.state.recentWallets?.map(w => w.id)).toEqual(['mobile-wallet']);

    view.unmount();
  });

  it('shows the declined state when the wallet rejects, and starts a new attempt on retry', async () => {
    const attempt = pendingApproval();

    const view = render(<ConnectingView />);
    await act(async () => {});

    await act(async () => {
      attempt.reject({ code: 5000, message: 'User rejected.' });
    });

    expect(view.getByText('Connection declined')).toBeTruthy();
    expect(await StorageUtil.getWalletConnectDeepLink()).toBeUndefined();

    // Retrying is rate limited to once per second
    act(() => {
      jest.advanceTimersByTime(1100);
    });
    pendingApproval(RETRY_URI);

    await act(async () => {
      fireEvent.press(view.getByText('Try again'));
    });

    expect(view.queryByText('Connection declined')).toBeNull();
    expect(view.getByText('Continue in Mobile Wallet')).toBeTruthy();
    // The new attempt opens the wallet again with its own pairing URI
    expect(openURL).toHaveBeenLastCalledWith(
      `mobilewallet://wc?uri=${encodeURIComponent(RETRY_URI)}`
    );

    view.unmount();
  });
});
