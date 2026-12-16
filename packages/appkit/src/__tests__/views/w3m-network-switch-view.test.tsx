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
    const { TouchableOpacity, Text: MockText } = require('react-native');
    const Passthrough = ({ children }: any) => children ?? null;
    // Passes onPress through, so `fireEvent.press` returns what the view's handler returns
    const Pressable = ({ children, onPress, testID }: any) => (
      <TouchableOpacity onPress={onPress} testID={testID}>
        {children}
      </TouchableOpacity>
    );

    return {
      Button: ({ children, onPress }: any) => (
        <TouchableOpacity onPress={onPress}>
          <MockText>{children}</MockText>
        </TouchableOpacity>
      ),
      Text: ({ children }: any) => <MockText>{children}</MockText>,
      FlexView: Passthrough,
      LoadingHexagon: Passthrough,
      NetworkImage: () => null,
      IconBox: () => null,
      ListItem: Pressable,
      CardSelect: ({ name, onPress, testID }: any) => (
        <Pressable onPress={onPress} testID={testID}>
          <MockText>{name}</MockText>
        </Pressable>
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

// The shared react-native mock has no useWindowDimensions or FlatList, which the network views use
const ReactNativeMock = require('react-native');
ReactNativeMock.useWindowDimensions = () => ({ width: 375, height: 812 });
ReactNativeMock.FlatList = ({
  data,
  renderItem,
  ListHeaderComponent,
  ListFooterComponent
}: any) => (
  <>
    {ListHeaderComponent}
    {data.map((item: unknown, index: number) => renderItem({ item, index }))}
    {ListFooterComponent}
  </>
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
  // BUG: tapping a connected network doesn't catch the wallet's switch rejection. Fixed in a separate PR; then change it.failing to it.
  it.failing('handles the wallet rejecting the switch and keeps the current network', async () => {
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
    view.unmount();
  });
});

describe('UnsupportedChainView', () => {
  // BUG: tapping a network doesn't catch the wallet's switch rejection. Fixed in a separate PR; then change it.failing to it.
  it.failing('handles the wallet rejecting the switch and stays on the view', async () => {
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
    view.unmount();
  });
});
