import { act, render, within } from '@testing-library/react-native';
import {
  ApiController,
  EventsController,
  ModalController,
  OptionsController,
  RouterController
} from '@reown/appkit-core-react-native';

const mockClose = jest.fn();
let mockModalProps: any;

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: jest.fn(() => ({ top: 0, bottom: 0 }))
}));

jest.mock('../../AppKitContext', () => ({
  useInternalAppKit: jest.fn(() => ({
    close: mockClose
  }))
}));

jest.mock('../../partials/w3m-header', () => ({
  Header: () => 'Header'
}));

jest.mock('../../partials/w3m-snackbar', () => ({
  Snackbar: () => 'Snackbar'
}));

jest.mock('../../modal/w3m-router', () => ({
  AppKitRouter: () => 'Router'
}));

jest.mock(
  '@reown/appkit-ui-react-native',
  () => {
    const { View: MockView } = require('react-native');

    return {
      Card: ({ children, ...props }: any) => (
        <MockView {...props} testID="mock-card">
          {children}
        </MockView>
      ),
      // Keeps the props so tests can press the hardware back button (onRequestClose).
      // Wraps the content in contentWrapper like the real wui-modal does
      Modal: (props: any) => {
        const { children, testID, visible, contentWrapper: Wrapper } = props;
        mockModalProps = props;
        if (!visible) return null;

        return (
          <MockView testID={testID}>{Wrapper ? <Wrapper>{children}</Wrapper> : children}</MockView>
        );
      },
      ThemeProvider: ({ children }: any) => <>{children}</>
    };
  },
  { virtual: true }
);

const { AppKit } = require('../../modal/w3m-modal');

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>(res => {
    resolve = res;
  });

  return { promise, resolve };
}

describe('AppKit modal', () => {
  let prefetch: { promise: Promise<void>; resolve: () => void };

  beforeEach(() => {
    jest.clearAllMocks();
    prefetch = deferred();
    // The API request boundary
    jest.spyOn(ApiController, 'prefetch').mockReturnValue(prefetch.promise);
    OptionsController.setProjectId('');
    EventsController.resetState();
    RouterController.reset('Connect');
    ModalController.state.open = false;
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('sends MODAL_LOADED once the wallet data is prefetched when there is a project id', async () => {
    OptionsController.setProjectId('project-id');

    render(<AppKit />);
    await act(async () => {});

    expect(EventsController.state.data.event).not.toBe('MODAL_LOADED');

    await act(async () => {
      prefetch.resolve();
    });

    expect(EventsController.state.data.event).toBe('MODAL_LOADED');
  });

  it('renders the modal content inside the app-provided modalContentWrapper', () => {
    const { View } = require('react-native');
    const ContentWrapper = ({ children }: { children: React.ReactNode }) => (
      <View testID="app-wrapper">{children}</View>
    );
    ModalController.state.open = true;

    const { getByTestId } = render(<AppKit modalContentWrapper={ContentWrapper} />);

    expect(within(getByTestId('app-wrapper')).getByTestId('mock-card')).toBeTruthy();
  });

  it('goes back on back press when there is history', () => {
    RouterController.reset('Account');
    RouterController.push('Networks');
    render(<AppKit />);

    act(() => {
      mockModalProps.onRequestClose();
    });

    expect(RouterController.state.view).toBe('Account');
    expect(mockClose).not.toHaveBeenCalled();
  });

  it('does not go back from the unsupported network view, it calls close instead', () => {
    RouterController.reset('Account');
    RouterController.push('UnsupportedChain');
    render(<AppKit />);

    act(() => {
      mockModalProps.onRequestClose();
    });

    expect(RouterController.state.view).toBe('UnsupportedChain');
    expect(mockClose).toHaveBeenCalled();
  });

  it('does not go back from the sign in view, which would skip it, it calls close instead', () => {
    RouterController.reset('Networks');
    RouterController.push('SIWXSignMessage');
    render(<AppKit />);

    act(() => {
      mockModalProps.onRequestClose();
    });

    expect(RouterController.state.view).toBe('SIWXSignMessage');
    expect(mockClose).toHaveBeenCalled();
  });
});
