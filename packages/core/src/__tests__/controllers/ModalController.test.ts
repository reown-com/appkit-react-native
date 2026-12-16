import { resetControllers } from '@shared-jest-setup';
import type {
  BlockchainAdapter,
  ConnectionProperties,
  SocialProvider
} from '@reown/appkit-common-react-native';
import {
  ApiController,
  ConnectionsController,
  EventsController,
  ModalController,
  PublicStateController,
  RouterController,
  type RouterControllerState
} from '../../index';

// -- Helpers ------------------------------------------------------------------
type View = RouterControllerState['view'];

// Derived connection state (isConnected, connection) updates asynchronously
const flush = () => new Promise(resolve => setImmediate(resolve));

const connect = async (properties?: ConnectionProperties) => {
  ConnectionsController.setConnection({
    namespace: 'eip155',
    adapter: { connector: { type: 'walletconnect' } } as unknown as BlockchainAdapter,
    accounts: ['eip155:1:0x0000000000000000000000000000000000000001'],
    caipNetwork: 'eip155:1',
    properties
  });
  ConnectionsController.setActiveNamespace('eip155');
  await flush();
};

const universalWallet: ConnectionProperties = { provider: 'google' as SocialProvider };

// -- Tests --------------------------------------------------------------------
describe('ModalController', () => {
  beforeEach(() => {
    // Start from a view open() never picks on its own, so each case proves it routed
    RouterController.reset('Networks');
  });

  afterEach(() => {
    resetControllers();
  });

  describe('open', () => {
    it.each<{
      name: string;
      connection?: ConnectionProperties | 'eoa';
      view?: View;
      expected: View;
    }>([
      { name: 'not connected', expected: 'Connect' },
      { name: 'connected with a wallet', connection: 'eoa', expected: 'AccountDefault' },
      {
        name: 'connected with a universal wallet',
        connection: universalWallet,
        expected: 'Account'
      },
      {
        name: "view 'Account' with a wallet",
        connection: 'eoa',
        view: 'Account',
        expected: 'AccountDefault'
      },
      {
        name: "view 'Account' with a universal wallet",
        connection: universalWallet,
        view: 'Account',
        expected: 'Account'
      },
      {
        name: 'a requested view while connected',
        connection: 'eoa',
        view: 'UnsupportedChain',
        expected: 'UnsupportedChain'
      }
    ])('$name → $expected', async ({ connection, view, expected }) => {
      if (connection) await connect(connection === 'eoa' ? undefined : connection);

      await ModalController.open(view ? { view } : undefined);

      expect(RouterController.state.view).toBe(expected);
      expect(RouterController.state.history).toEqual([expected]);
      expect(ModalController.state.open).toBe(true);
      expect(PublicStateController.state.open).toBe(true);
      expect(EventsController.state.data).toEqual({
        type: 'track',
        event: 'MODAL_OPEN',
        properties: { connected: !!connection }
      });
    });

    it('opens without waiting for the prefetch, and a close() keeps it closed', async () => {
      let finishPrefetch!: () => void;
      ApiController.state.prefetchPromise = new Promise<void>(resolve => {
        finishPrefetch = resolve;
      });

      const opening = ModalController.open();
      expect(ModalController.state.open).toEqual(true);

      ModalController.close();
      finishPrefetch();
      await opening;
      expect(ModalController.state.open).toEqual(false);
    });
  });

  describe('close', () => {
    it('closes the modal and tracks MODAL_CLOSE with the connection status', async () => {
      await connect();
      await ModalController.open();

      ModalController.close();

      expect(ModalController.state.open).toBe(false);
      expect(PublicStateController.state.open).toBe(false);
      expect(EventsController.state.data).toEqual({
        type: 'track',
        event: 'MODAL_CLOSE',
        properties: { connected: true }
      });
    });
  });

  it('should shake for a moment and ignore shakes while shaking', () => {
    jest.useFakeTimers();

    ModalController.shake();
    expect(ModalController.state.shake).toEqual(true);

    ModalController.shake();
    jest.advanceTimersByTime(500);
    expect(ModalController.state.shake).toEqual(false);

    jest.useRealTimers();
  });
});
