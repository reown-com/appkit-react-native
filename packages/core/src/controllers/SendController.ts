import { subscribeKey as subKey } from 'valtio/utils';
import { proxy, ref, subscribe as sub } from 'valtio';
import {
  ContractUtil,
  ErrorUtil,
  NumberUtil,
  type Balance
} from '@reown/appkit-common-react-native';

import { SnackController } from './SnackController';
import { CoreHelperUtil } from '../utils/CoreHelperUtil';
import { EventsController } from './EventsController';
import { RouterController } from './RouterController';
import { ConnectionsController } from './ConnectionsController';
import { SwapController } from './SwapController';
import { ConstantsUtil as CoreConstantsUtil } from '../utils/ConstantsUtil';
import { LogController } from './LogController';

// -- Types --------------------------------------------- //
// Shown as is: the amount is below the token's smallest unit, so there is nothing to send
const AMOUNT_TOO_SMALL_MESSAGE = 'Amount is too small to send';

export interface TxParams {
  receiverAddress: string;
  sendTokenAmount: number;
  decimals: string;
}

export interface ContractWriteParams {
  receiverAddress: string;
  tokenAddress: string;
  sendTokenAmount: number;
  decimals: string;
}

export interface SendControllerState {
  token?: Balance;
  sendTokenAmount?: number;
  receiverAddress?: string;
  receiverProfileName?: string;
  receiverProfileImageUrl?: string;
  loading: boolean;
}

type StateKey = keyof SendControllerState;

// -- State --------------------------------------------- //
const state = proxy<SendControllerState>({
  loading: false
});

// The send the review screen is waiting for. Leaving the screen stops waiting for it.
let currentSend = 0;

const SEND_VIEWS: Array<typeof RouterController.state.view> = [
  'WalletSend',
  'WalletSendSelectToken',
  'WalletSendPreview'
];

// -- Controller ---------------------------------------- //
export const SendController = {
  state,

  subscribe(callback: (newState: SendControllerState) => void) {
    return sub(state, () => callback(state));
  },

  subscribeKey<K extends StateKey>(key: K, callback: (value: SendControllerState[K]) => void) {
    return subKey(state, key, callback);
  },

  setToken(token: SendControllerState['token']) {
    if (token) {
      state.token = ref(token);
    }
  },

  setTokenAmount(sendTokenAmount: SendControllerState['sendTokenAmount']) {
    state.sendTokenAmount = sendTokenAmount;
  },

  setReceiverAddress(receiverAddress: SendControllerState['receiverAddress']) {
    state.receiverAddress = receiverAddress;
  },

  setReceiverProfileImageUrl(
    receiverProfileImageUrl: SendControllerState['receiverProfileImageUrl']
  ) {
    state.receiverProfileImageUrl = receiverProfileImageUrl;
  },

  setReceiverProfileName(receiverProfileName: SendControllerState['receiverProfileName']) {
    state.receiverProfileName = receiverProfileName;
  },

  setLoading(loading: SendControllerState['loading']) {
    state.loading = loading;
  },

  async sendToken() {
    const isAuth = !!ConnectionsController.state.connection?.properties?.provider;
    const eventProperties = {
      isSmartAccount: ConnectionsController.state.accountType === 'smartAccount',
      token: this.state.token?.address ?? this.state.token?.symbol ?? '',
      amount: this.state.sendTokenAmount || 0,
      network: ConnectionsController.state.activeNetwork?.caipNetworkId
    };

    const sendId = ++currentSend;
    // False once the user left the review screen while the wallet hadn't answered
    const isWaiting = () => sendId === currentSend;
    // The user went back but is still on this same send, with no other send waiting. A send
    // approved late then finishes as usual, so the filled form can't be sent a second time.
    const { token, sendTokenAmount, receiverAddress } = this.state;
    const isStillOnThisSend = () =>
      SEND_VIEWS.includes(RouterController.state.view) &&
      !this.state.loading &&
      this.state.token === token &&
      this.state.sendTokenAmount === sendTokenAmount &&
      this.state.receiverAddress === receiverAddress;

    try {
      this.state.loading = true;

      EventsController.sendEvent({
        type: 'track',
        event: 'SEND_INITIATED',
        properties: eventProperties
      });

      switch (ConnectionsController.state.activeNamespace) {
        case 'eip155':
          await SendController.sendEvmToken();

          break;
        case 'solana':
          await SendController.sendSolanaToken();

          break;
        default:
          throw new Error('Unsupported chain');
      }

      // The transaction went out, so say so even if the user already left the review screen
      SnackController.showSuccess('Transaction started');
      EventsController.sendEvent({
        type: 'track',
        event: 'SEND_SUCCESS',
        properties: eventProperties
      });
      // Don't move the user away from where they went, or clear a new send they started
      if (isWaiting() || isStillOnThisSend()) {
        RouterController.reset(isAuth ? 'Account' : 'AccountDefault');
        this.resetState();
      }
    } catch (error: any) {
      LogController.sendError(error, 'SendController.ts', 'sendToken');
      EventsController.sendEvent({
        type: 'track',
        event: 'SEND_ERROR',
        properties: eventProperties
      });

      if (!isWaiting()) {
        // The user moved on (e.g. the request expired after they left): nothing to show
      } else if (
        ErrorUtil.isUserRejectedRequestError(error) ||
        error?.message?.includes('canceled')
      ) {
        SnackController.showError('Transaction cancelled');
      } else if (error?.message === AMOUNT_TOO_SMALL_MESSAGE) {
        SnackController.showError(AMOUNT_TOO_SMALL_MESSAGE);
      } else {
        SnackController.showError('Something went wrong');
      }
    } finally {
      if (isWaiting()) {
        this.state.loading = false;
      }
    }
  },

  /**
   * Stops waiting for the wallet's answer, e.g. when the user leaves the review screen. Without it
   * the screens keep loading until a wallet that never answers lets the request expire.
   */
  stopWaitingForSend() {
    currentSend++;
    state.loading = false;
  },

  async sendEvmToken() {
    if (this.state.token?.address && this.state.sendTokenAmount && this.state.receiverAddress) {
      await this.sendERC20Token({
        receiverAddress: this.state.receiverAddress,
        tokenAddress: this.state.token.address,
        sendTokenAmount: this.state.sendTokenAmount,
        decimals: this.state.token.quantity?.decimals || '0'
      });
    } else if (
      this.state.receiverAddress &&
      this.state.sendTokenAmount &&
      this.state.token?.quantity?.decimals
    ) {
      await this.sendNativeToken({
        receiverAddress: this.state.receiverAddress,
        sendTokenAmount: this.state.sendTokenAmount,
        decimals: this.state.token.quantity.decimals
      });
    }
  },

  async sendNativeToken(params: TxParams) {
    const to = params.receiverAddress as `0x${string}`;
    const network = ConnectionsController.state.activeNetwork;
    const address = CoreHelperUtil.getPlainAddress(
      ConnectionsController.state.activeAddress
    ) as `0x${string}`;
    if (!address) {
      throw new Error('Invalid address');
    }

    const value = ConnectionsController.parseUnits(
      // toFixed() keeps tiny amounts as plain digits (0.0000001, not 1e-7) for parseUnits
      NumberUtil.bigNumber(params.sendTokenAmount).toFixed(),
      Number(params.decimals)
    );
    // An amount below the token's smallest unit parses to 0: don't ask the wallet to send nothing
    if (!value) {
      throw new Error(AMOUNT_TOO_SMALL_MESSAGE);
    }
    const data = '0x';

    await ConnectionsController.sendTransaction({
      to,
      address,
      data,
      value,
      network
    });
  },

  async sendERC20Token(params: ContractWriteParams) {
    const network = ConnectionsController.state.activeNetwork;
    const amount = ConnectionsController.parseUnits(
      // toFixed() keeps tiny amounts as plain digits (0.0000001, not 1e-7) for parseUnits
      NumberUtil.bigNumber(params.sendTokenAmount).toFixed(),
      Number(params.decimals)
    );
    // An amount below the token's smallest unit parses to 0: don't ask the wallet to send nothing
    if (!amount) {
      throw new Error(AMOUNT_TOO_SMALL_MESSAGE);
    }

    if (
      ConnectionsController.state.activeAddress &&
      params.sendTokenAmount &&
      params.receiverAddress &&
      params.tokenAddress
    ) {
      const tokenAddress = CoreHelperUtil.getPlainAddress(
        params.tokenAddress as `${string}:${string}:${string}`
      ) as `0x${string}`;

      const fromAddress = CoreHelperUtil.getPlainAddress(
        ConnectionsController.state.activeAddress
      ) as `0x${string}`;
      if (!fromAddress) {
        throw new Error('Invalid address');
      }

      await ConnectionsController.writeContract({
        fromAddress,
        tokenAddress,
        receiverAddress: params.receiverAddress as `0x${string}`,
        tokenAmount: amount,
        method: 'transfer',
        abi: ContractUtil.getERC20Abi(tokenAddress),
        network
      });
    }
  },

  async sendSolanaToken() {
    if (!this.state.sendTokenAmount || !this.state.receiverAddress) {
      throw new Error('An amount and receiver address are required');
    }

    const plainAddress = CoreHelperUtil.getPlainAddress(ConnectionsController.state.activeAddress);
    if (!plainAddress) {
      throw new Error('Invalid address');
    }

    let tokenMint: string | undefined;

    if (
      SendController.state.token &&
      SendController.state.token.address !== CoreConstantsUtil.NATIVE_TOKEN_ADDRESS.solana
    ) {
      if (CoreHelperUtil.isCaipAddress(SendController.state.token.address)) {
        tokenMint = CoreHelperUtil.getPlainAddress(SendController.state.token.address);
      } else {
        tokenMint = SendController.state.token.address;
      }
    }

    await ConnectionsController.sendTransaction({
      tokenMint,
      fromAddress: plainAddress,
      toAddress: this.state.receiverAddress,
      amount: this.state.sendTokenAmount,
      network: ConnectionsController.state.activeNetwork
    });
  },

  async fetchNetworkPrice() {
    await SwapController.getNetworkTokenPrice();
  },

  resetState() {
    state.token = undefined;
    state.sendTokenAmount = undefined;
    state.receiverAddress = undefined;
    state.receiverProfileImageUrl = undefined;
    state.receiverProfileName = undefined;
    state.loading = false;
  }
};
