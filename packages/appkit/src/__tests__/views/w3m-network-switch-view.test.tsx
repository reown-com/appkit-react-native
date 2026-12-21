/**
 * NetworkSwitchView, NetworksView and UnsupportedChainView with a real AppKit, real controllers and the fake adapter from
 * `@shared-test-utils/adapterFakes`. Only the wallet's answer to the switch request is faked.
 */
import { act, fireEvent, render } from '@testing-library/react-native';
import {
  BlockchainApiController,
  ConnectionsController,
  LogController,
  ModalController,
  OptionsController,
  RouterController,
  SnackController,
  StorageUtil,
  TransactionsController
} from '@reown/appkit-core-react-native';
import type { AppKitNetwork, Namespaces, Storage } from '@reown/appkit-common-react-native';

import { FakeAdapter, FakeConnector } from '@shared-test-utils/adapterFakes';
import { AppKit } from '../../AppKit';
import { AppKitProvider } from '../../AppKitContext';
import { NetworkSwitchView } from '../../views/w3m-network-switch-view';
import { NetworksView } from '../../views/w3m-networks-view';
import { UnsupportedChainView } from '../../views/w3m-unsupported-chain-view';

const ADDRESS = '0x1234567890123456789012345678901234567890';

const mockWc: { connector?: FakeConnector } = {};

jest.mock('../../connectors/WalletConnectConnector', () => ({
  WalletConnectConnector: jest.fn().mockImplementation(() => mockWc.connector)
}));

jest.mock(
  '@reown/appkit-ui-react-native',
  () => {
    const { Pressable: RNPressable, Text: MockText } = require('react-native');
    const Passthrough = ({ children }: any) => children ?? null;
    // Passes onPress through, so `fireEvent.press` returns what the view's handler returns
    const Pressable = ({ children, onPress, testID }: any) => (
      <RNPressable onPress={onPress} testID={testID}>
        {children}
      </RNPressable>
    );

    return {
      Button: ({ children, onPress }: any) => (
        <RNPressable onPress={onPress}>
          <MockText>{children}</MockText>
        </RNPressable>
      ),
      Text: ({ children }: any) => <MockText>{children}</MockText>,
      FlexView: Passthrough,
      LoadingHexagon: Passthrough,
      NetworkImage: () => null,
      IconBox: () => null,
      ListItem: Pressable,
      CardSelect: ({ name, onPress, testID, selected }: any) => (
        <RNPressable onPress={onPress} testID={testID} accessibilityState={{ selected }}>
          <MockText>{name}</MockText>
        </RNPressable>
      ),
      CardSelectWidth: 0,
      Separator: () => null,
      Link: Pressable,
      useCustomDimensions: () => ({ padding: 0 }),
      Spacing: new Proxy({}, { get: () => 0 })
    };
  },
  { virtual: true }
);

const network = (id: number, name: string) =>
  ({
    id,
    name,
    chainNamespace: 'eip155',
    caipNetworkId: `eip155:${id}`,
    nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
    rpcUrls: { default: { http: ['https://rpc.test'] } }
  }) as unknown as AppKitNetwork;

const mainnet = network(1, 'Ethereum');
const polygon = network(137, 'Polygon');

const flushPromises = () => new Promise(resolve => setImmediate(resolve));

const storage: Storage = {
  getKeys: jest.fn().mockResolvedValue([]),
  getEntries: jest.fn().mockResolvedValue([]),
  getItem: jest.fn().mockResolvedValue(undefined),
  setItem: jest.fn().mockResolvedValue(undefined),
  removeItem: jest.fn().mockResolvedValue(undefined)
};

// A wallet answer the test settles later
const pendingSwitch = (adapter: FakeAdapter) => {
  let approve!: () => void;
  let reject!: (error: unknown) => void;
  adapter.switchNetwork.mockImplementationOnce(
    () =>
      new Promise<void>((res, rej) => {
        approve = res;
        reject = rej;
      })
  );

  return {
    approve: () => approve(),
    reject: (error: unknown) => reject(error)
  };
};

let adapter: FakeAdapter;
let appKit: AppKit;

beforeEach(async () => {
  jest.clearAllMocks();
  adapter = new FakeAdapter('eip155');
  mockWc.connector = new FakeConnector({
    type: 'walletconnect',
    namespaces: {
      eip155: {
        accounts: [`eip155:1:${ADDRESS}`, `eip155:137:${ADDRESS}`],
        chains: ['eip155:1', 'eip155:137'],
        methods: [],
        events: []
      }
    } as Namespaces
  });
  OptionsController.setSiwx(undefined);
  ModalController.setLoading(false);
  SnackController.hide();
  jest.spyOn(StorageUtil, 'setConnectedConnectors').mockResolvedValue();
  jest.spyOn(StorageUtil, 'getConnectedConnectors').mockResolvedValue([]);
  jest.spyOn(BlockchainApiController, 'fetchIdentity').mockResolvedValue(undefined as any);
  jest.spyOn(TransactionsController, 'fetchTransactions').mockResolvedValue();
  jest.spyOn(LogController, 'sendError').mockImplementation(() => {});

  appKit = new AppKit({
    projectId: 'test-project-id',
    metadata: { name: 'Test', description: 'Test', url: 'https://test.com', icons: [] },
    adapters: [adapter],
    networks: [mainnet, polygon],
    storage
  });
  await flushPromises();
  await appKit.connect();

  // The user opened the account, then the network list, and picked Polygon
  RouterController.reset('Account');
  RouterController.push('Networks');
  RouterController.push('SwitchNetwork', { network: polygon });
});

afterEach(async () => {
  for (const namespace of ConnectionsController.state.connections.keys()) {
    await ConnectionsController.disconnect(namespace, false);
  }
  // Also clears the snackbar's auto-hide timer
  SnackController.hide();
  jest.restoreAllMocks();
});

describe('NetworkSwitchView', () => {
  const renderView = () =>
    render(
      <AppKitProvider instance={appKit}>
        <NetworkSwitchView />
      </AppKitProvider>
    );

  it('shows the declined state when the wallet rejects, and goes back once the retry succeeds', async () => {
    const firstAttempt = pendingSwitch(adapter);

    const view = renderView();
    await act(async () => {});

    expect(adapter.switchNetwork).toHaveBeenCalledWith(polygon);
    expect(view.getByText('Approve in your wallet')).toBeTruthy();
    expect(view.queryByText('Try again')).toBeNull();

    await act(async () => {
      firstAttempt.reject(new Error('User rejected'));
    });

    expect(view.getByText('Switch declined')).toBeTruthy();
    expect(view.getByText('Try again')).toBeTruthy();
    // The user stays on this view, on the previous network
    expect(RouterController.state.view).toBe('SwitchNetwork');
    expect(ConnectionsController.state.activeNetwork?.id).toBe(1);

    const retry = pendingSwitch(adapter);
    await act(async () => {
      fireEvent.press(view.getByText('Try again'));
    });

    expect(adapter.switchNetwork).toHaveBeenCalledTimes(2);
    expect(adapter.switchNetwork).toHaveBeenLastCalledWith(polygon);
    expect(view.queryByText('Switch declined')).toBeNull();
    expect(view.getByText('Approve in your wallet')).toBeTruthy();

    await act(async () => {
      retry.approve();
    });

    expect(ConnectionsController.state.activeNetwork?.id).toBe(137);
    // One step back, to the network list
    expect(RouterController.state.view).toBe('Networks');
    expect(RouterController.state.history).toEqual(['Account', 'Networks']);

    view.unmount();
  });
});

// The views call `onPress={() => onNetworkPress(network)}`, so `fireEvent.press` returns the
// handler's promise. A fixed handler catches the wallet's rejection, so that promise resolves;
// today it rejects, which in the app is an unhandled promise rejection.
describe('NetworksView', () => {
  it('handles the wallet rejecting the switch and keeps the current network', async () => {
    RouterController.reset('Account');
    RouterController.push('Networks');
    adapter.switchNetwork.mockRejectedValueOnce(new Error('User rejected'));
    const view = render(
      <AppKitProvider instance={appKit}>
        <NetworksView />
      </AppKitProvider>
    );

    const pressed = fireEvent.press(view.getByTestId('w3m-network-switch-Polygon'));

    await expect(Promise.resolve(pressed)).resolves.toBeUndefined();
    expect(adapter.switchNetwork).toHaveBeenCalledWith(polygon);
    expect(ConnectionsController.state.activeNetwork?.id).toBe(1);
    // Stays on the list and tells the user the switch didn't happen
    expect(RouterController.state.view).toBe('Networks');
    expect(SnackController.state).toMatchObject({
      open: true,
      variant: 'error',
      message: 'Switch declined'
    });
    view.unmount();
  });
});

describe('NetworksView without a connection', () => {
  // A dApp that requires sign in (SIWX), like the examples app with "Sign in" turned on
  const requireSignIn = () =>
    OptionsController.setSiwx({
      getRequired: () => true,
      getSessions: jest.fn().mockResolvedValue([])
    } as any);

  const renderFromNetworkButton = async () => {
    for (const namespace of ConnectionsController.state.connections.keys()) {
      await ConnectionsController.disconnect(namespace, false);
    }
    OptionsController.setDefaultNetwork(mainnet);
    // What the network button does
    ModalController.open({ view: 'Networks' });

    return render(
      <AppKitProvider instance={appKit}>
        <NetworksView />
      </AppKitProvider>
    );
  };

  const isSelected = (view: ReturnType<typeof render>, name: string) =>
    view.getByTestId(`w3m-network-switch-${name}`).props.accessibilityState?.selected;

  it('picks the network and closes the modal when sign in is required', async () => {
    requireSignIn();
    const view = await renderFromNetworkButton();
    expect(ConnectionsController.state.isConnected).toBe(false);

    await act(async () => {
      fireEvent.press(view.getByTestId('w3m-network-switch-Polygon'));
    });

    expect(OptionsController.state.defaultNetwork?.id).toBe(137);
    expect(ModalController.state.open).toBe(false);
    view.unmount();
  });

  it('marks the picked network right away', async () => {
    const view = await renderFromNetworkButton();
    expect(isSelected(view, 'Ethereum')).toBe(true);

    // Changed while the list is on screen (e.g. by the app), without any connection
    await act(async () => {
      OptionsController.setDefaultNetwork(polygon);
    });

    expect(isSelected(view, 'Polygon')).toBe(true);
    expect(isSelected(view, 'Ethereum')).toBe(false);
    view.unmount();
  });

  it('keeps the modal open while a connected user still has to sign in', async () => {
    requireSignIn();
    // Connected (from beforeEach), and the sign in view is the only one in the modal
    ModalController.open({ view: 'SIWXSignMessage' });

    appKit.back();

    expect(ModalController.state.open).toBe(true);
  });
});

describe('UnsupportedChainView', () => {
  it('handles the wallet rejecting the switch and stays on the view', async () => {
    RouterController.reset('UnsupportedChain');
    adapter.switchNetwork.mockRejectedValueOnce(new Error('User rejected'));
    const view = render(
      <AppKitProvider instance={appKit}>
        <UnsupportedChainView />
      </AppKitProvider>
    );

    const pressed = fireEvent.press(view.getByText('Polygon'));

    await expect(Promise.resolve(pressed)).resolves.toBeUndefined();
    expect(adapter.switchNetwork).toHaveBeenCalledWith(polygon);
    // The user can still pick another network or disconnect
    expect(RouterController.state.view).toBe('UnsupportedChain');
    expect(view.getByTestId('button-disconnect')).toBeTruthy();
    expect(SnackController.state).toMatchObject({
      open: true,
      variant: 'error',
      message: 'Switch declined'
    });
    view.unmount();
  });
});
