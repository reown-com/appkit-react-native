import { fireEvent, render, act } from '@testing-library/react-native';
import { Linking } from 'react-native';
import {
  LogController,
  OptionsController,
  RouterController,
  StorageUtil,
  WcController
} from '@reown/appkit-core-react-native';
import type { Storage } from '@reown/appkit-common-react-native';
import { ConnectingWeb } from '../../partials/w3m-connecting-web';

jest.mock('valtio', () => ({
  ...jest.requireActual('valtio'),
  useSnapshot: jest.fn((state: Record<string, unknown>) => state)
}));

jest.mock(
  '@reown/appkit-ui-react-native',
  () => {
    const { TouchableOpacity, Text } = require('react-native');
    const Passthrough = ({ children }: any) => children ?? null;

    return {
      Button: ({ children, onPress }: any) => (
        <TouchableOpacity onPress={onPress}>
          <Text>{children}</Text>
        </TouchableOpacity>
      ),
      FlexView: Passthrough,
      LoadingThumbnail: Passthrough,
      WalletImage: () => null,
      Link: () => null,
      IconBox: () => null,
      Spacing: new Proxy({}, { get: () => 0 })
    };
  },
  { virtual: true }
);

jest.mock('../../partials/w3m-connecting-body', () => ({
  ConnectingBody: () => null,
  getMessage: () => ({ title: '' })
}));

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

const wallet = { id: 'web-wallet', name: 'Web Wallet', webapp_link: 'https://wallet.example' };
const WC_URI = 'wc:topic@2?relay-protocol=irn&symKey=key';

describe('ConnectingWeb', () => {
  beforeEach(() => {
    OptionsController.setStorage(createMemoryStorage());
    WcController.resetState();
    WcController.setRecentWallets([]);
    RouterController.state.data = { wallet: wallet as any };
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  const pressOpen = async () => {
    const view = render(<ConnectingWeb onCopyUri={() => {}} />);

    await act(async () => {
      fireEvent.press(view.getByText('Open'));
    });
  };

  it('opens the web wallet and remembers it once the wallet approves', async () => {
    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    WcController.setWcPromise(Promise.resolve());
    WcController.setWcUri(WC_URI);

    await pressOpen();

    expect(openURL).toHaveBeenCalledWith(
      `https://wallet.example/wc?uri=${encodeURIComponent(WC_URI)}`
    );
    expect(await StorageUtil.getWalletConnectDeepLink()).toEqual({
      name: 'Web Wallet',
      href: 'https://wallet.example/'
    });
    expect(WcController.state.recentWallets?.map(w => w.id)).toEqual(['web-wallet']);
  });

  it('leaves logging a failed connection to ConnectingView and remembers nothing', async () => {
    const sendError = jest.spyOn(LogController, 'sendError').mockImplementation(() => {});
    jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    const failedAttempt = Promise.reject(new Error('relay error'));
    failedAttempt.catch(() => {});
    WcController.setWcPromise(failedAttempt);
    WcController.setWcUri(WC_URI);

    await pressOpen();

    expect(await StorageUtil.getWalletConnectDeepLink()).toBeUndefined();
    expect(WcController.state.recentWallets).toEqual([]);
    expect(sendError).not.toHaveBeenCalled();
  });
});
