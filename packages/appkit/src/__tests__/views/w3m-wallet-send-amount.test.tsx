import { render } from '@testing-library/react-native';
import type { Balance } from '@reown/appkit-common-react-native';
import { SendController } from '@reown/appkit-core-react-native';
import { WalletSendPreviewView } from '../../views/w3m-wallet-send-preview-view';
import { SendInputToken } from '../../partials/w3m-send-input-token';

// The shared setup stubs react-native with only a few primitives; these screens render real UI components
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

const ETH: Balance = {
  name: 'Ether',
  symbol: 'ETH',
  amount: '0.004938',
  chainId: 'eip155:1',
  address: 'eip155:1:0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee',
  value: 7.12,
  price: 1443,
  quantity: { decimals: '18', numeric: '0.004938' },
  iconUrl: ''
};

describe('send amount on screen', () => {
  beforeEach(() => {
    SendController.resetState();
    SendController.setToken(ETH);
    SendController.setReceiverAddress('0x1111111111111111111111111111111111111111');
  });

  it('shows a tiny amount on Review send as 0.0000001, not 1e-7', () => {
    SendController.setTokenAmount(0.0000001);

    const { queryByText } = render(<WalletSendPreviewView />);

    expect(queryByText('0.0000001 ETH')).toBeTruthy();
    expect(queryByText(/1e-7/)).toBeNull();
  });

  it('shows a tiny amount back in the Send input as 0.0000001, not 1e-7', () => {
    const { getByDisplayValue, queryByDisplayValue } = render(
      <SendInputToken token={ETH} sendTokenAmount={0.0000001} onTokenPress={jest.fn()} />
    );

    expect(getByDisplayValue('0.0000001')).toBeTruthy();
    expect(queryByDisplayValue('1e-7')).toBeNull();
  });
});

describe('leaving Review send while the wallet has not answered', () => {
  beforeEach(() => {
    SendController.resetState();
    SendController.setToken(ETH);
    SendController.setTokenAmount(0.001);
    SendController.setReceiverAddress('0x1111111111111111111111111111111111111111');
  });

  it('stops the loading when the screen goes away (back or close)', () => {
    const view = render(<WalletSendPreviewView />);
    // Waiting for the wallet
    SendController.setLoading(true);

    view.unmount();

    expect(SendController.state.loading).toBe(false);
  });
});
