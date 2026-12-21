import { resetControllers } from '@shared-jest-setup';
import {
  SolanaBaseAdapter,
  type AppKitNetwork,
  type Balance,
  type CaipAddress
} from '@reown/appkit-common-react-native';
import { mainnet, TestEvmAdapter } from '@shared-test-utils/evmWalletFake';
import {
  ConnectionsController,
  RouterController,
  SendController,
  SnackController
} from '../../index';

// -- Wallets (the only fakes; the EVM one is shared) --------------------------------- //
class TestSolanaAdapter extends SolanaBaseAdapter {
  public sendTransaction = jest.fn(async (_data: any) => 'solana-signature');
  public signTransaction = jest.fn(async () => null);
  public signMessage = jest.fn(async () => '');

  constructor() {
    super({ supportedNamespace: 'solana', adapterType: 'solana' });
  }

  async disconnect() {}
  getSupportedNamespace() {
    return 'solana' as const;
  }
  async getBalance() {
    return { amount: '0', symbol: 'SOL' };
  }
  getAccounts() {
    return undefined;
  }
  async switchNetwork() {}
}

// -- Fixtures ------------------------------------------------------------------------ //
const ACCOUNT = '0x1111111111111111111111111111111111111111';
const RECEIVER = '0x3333333333333333333333333333333333333333';
const USDC_PLAIN = '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48';
const SOLANA_CHAIN = '5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp';
const SOL_ACCOUNT = '7cVfgArCheMR6Cs4t6vz5rfnqd56vZq4ndaBrY5xkxXy';
const SOL_RECEIVER = '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM';
const USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';

const solanaMainnet: AppKitNetwork = {
  id: SOLANA_CHAIN,
  name: 'Solana',
  nativeCurrency: { name: 'Solana', symbol: 'SOL', decimals: 9 },
  rpcUrls: { default: { http: ['https://rpc.example'] } },
  chainNamespace: 'solana',
  caipNetworkId: `solana:${SOLANA_CHAIN}`
};

const ETH_BALANCE: Balance = {
  name: 'Ether',
  symbol: 'ETH',
  amount: '2',
  quantity: { decimals: '18', numeric: '2' },
  price: 2000
};
const SOL_BALANCE: Balance = {
  name: 'Solana',
  symbol: 'SOL',
  amount: '3',
  quantity: { decimals: '9', numeric: '3' }
};
const USDC_BALANCE: Balance = {
  name: 'USD Coin',
  symbol: 'USDC',
  amount: '500',
  address: `eip155:1:${USDC_PLAIN}`,
  quantity: { decimals: '6', numeric: '500' },
  price: 1
};

const flushDerivedState = async () => {
  for (let i = 0; i < 5; i++) await new Promise(resolve => setImmediate(resolve));
};

async function connectEvmWallet() {
  const adapter = new TestEvmAdapter();
  ConnectionsController.setNetworks([mainnet]);
  ConnectionsController.setConnection({
    namespace: 'eip155',
    adapter,
    accounts: [`eip155:1:${ACCOUNT}`],
    caipNetwork: 'eip155:1'
  });
  ConnectionsController.setActiveNamespace('eip155');
  await flushDerivedState();

  return adapter;
}

async function connectSolanaWallet() {
  const adapter = new TestSolanaAdapter();
  ConnectionsController.setNetworks([solanaMainnet]);
  ConnectionsController.setConnection({
    namespace: 'solana',
    adapter,
    accounts: [`solana:${SOLANA_CHAIN}:${SOL_ACCOUNT}` as CaipAddress],
    caipNetwork: `solana:${SOLANA_CHAIN}`
  });
  ConnectionsController.setActiveNamespace('solana');
  await flushDerivedState();

  return adapter;
}

function fillSendForm(token: Balance, amount: number, receiver: string) {
  SendController.setToken(token);
  SendController.setTokenAmount(amount);
  SendController.setReceiverAddress(receiver);
}

// -- Tests --------------------------------------------------------------------------- //
describe('SendController.sendToken', () => {
  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ['setImmediate', 'nextTick', 'queueMicrotask'] });
    RouterController.reset('Account');
    RouterController.push('WalletSend');
  });

  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
    resetControllers();
  });

  it('sends the native token as a plain transfer with the amount in wei', async () => {
    const wallet = await connectEvmWallet();
    fillSendForm(ETH_BALANCE, 0.5, RECEIVER);

    await SendController.sendToken();

    expect(wallet.walletRequests).toEqual([
      {
        method: 'eth_sendTransaction',
        params: [
          {
            from: ACCOUNT,
            to: RECEIVER,
            value: '0x6f05b59d3b20000', // 0.5 ETH
            data: '0x',
            type: '0x0'
          }
        ],
        chainId: 'eip155:1'
      }
    ]);
    expect(SnackController.state).toMatchObject({
      variant: 'success',
      message: 'Transaction started'
    });
    expect(RouterController.state.view).toBe('AccountDefault');
    expect(SendController.state).toMatchObject({
      token: undefined,
      sendTokenAmount: undefined,
      receiverAddress: undefined,
      loading: false
    });
  });

  it('sends a tiny native amount that JavaScript prints in exponent notation', async () => {
    const wallet = await connectEvmWallet();
    fillSendForm(ETH_BALANCE, 0.0000001, RECEIVER);

    await SendController.sendToken();

    expect(wallet.walletRequests[0]?.params[0]).toMatchObject({
      to: RECEIVER,
      value: '0x174876e800' // 0.0000001 ETH = 100,000,000,000 wei
    });
  });

  it.each([
    { kind: 'an ERC-20 amount below the token decimals', token: USDC_BALANCE, amount: 0.0000001 },
    { kind: 'a native amount below 1 wei', token: ETH_BALANCE, amount: 1e-19 }
  ])('doesn’t ask the wallet to send 0 for $kind', async ({ token, amount }) => {
    const wallet = await connectEvmWallet();
    fillSendForm(token, amount, RECEIVER);

    await SendController.sendToken();

    expect(wallet.walletRequests).toEqual([]);
    expect(SnackController.state).toMatchObject({
      variant: 'error',
      message: 'Amount is too small to send'
    });
    expect(RouterController.state.view).toBe('WalletSend');
  });

  it('sends an ERC-20 token as a transfer call to the token contract, in the token’s decimals', async () => {
    const wallet = await connectEvmWallet();
    fillSendForm(USDC_BALANCE, 12.5, RECEIVER);

    await SendController.sendToken();

    const transferData =
      '0xa9059cbb' + // transfer(address,uint256)
      RECEIVER.slice(2).padStart(64, '0') +
      (12_500_000).toString(16).padStart(64, '0'); // 12.5 USDC with 6 decimals

    expect(wallet.walletRequests).toEqual([
      {
        method: 'eth_sendTransaction',
        params: [{ from: ACCOUNT, to: USDC_PLAIN, data: transferData, value: '0x0', type: '0x0' }],
        chainId: 'eip155:1'
      }
    ]);
    expect(RouterController.state.view).toBe('AccountDefault');
  });

  it.each([
    {
      kind: 'an SPL token by its mint address',
      token: {
        name: 'USD Coin',
        symbol: 'USDC',
        amount: '10',
        address: `solana:${SOLANA_CHAIN}:${USDC_MINT}`,
        quantity: { decimals: '6', numeric: '10' }
      },
      tokenMint: USDC_MINT
    },
    {
      kind: 'native SOL without a mint',
      token: {
        name: 'Solana',
        symbol: 'SOL',
        amount: '3',
        quantity: { decimals: '9', numeric: '3' }
      },
      tokenMint: undefined
    }
  ])('sends $kind through the Solana wallet', async ({ token, tokenMint }) => {
    const wallet = await connectSolanaWallet();
    fillSendForm(token, 1.5, SOL_RECEIVER);

    await SendController.sendToken();

    expect(wallet.sendTransaction).toHaveBeenCalledTimes(1);
    expect(wallet.sendTransaction.mock.calls[0]![0]).toEqual({
      tokenMint,
      fromAddress: SOL_ACCOUNT,
      toAddress: SOL_RECEIVER,
      amount: 1.5,
      network: expect.objectContaining({ caipNetworkId: `solana:${SOLANA_CHAIN}` })
    });
    expect(SnackController.state.message).toBe('Transaction started');
  });

  it.each([
    // ethers v6 wording for a rejected request
    {
      error: new Error('user rejected action (action="sendTransaction")'),
      message: 'Transaction cancelled'
    },
    { error: new Error('insufficient funds for gas'), message: 'Something went wrong' }
  ])(
    'keeps the form and shows "$message" when the wallet fails with "$error.message"',
    async ({ error, message }) => {
      const wallet = await connectEvmWallet();
      wallet.rejectWith = error;
      fillSendForm(ETH_BALANCE, 0.5, RECEIVER);

      await SendController.sendToken();

      expect(SendController.state.loading).toBe(false);
      expect(SnackController.state).toMatchObject({ variant: 'error', message });
      // The user can retry without filling the form again
      expect(RouterController.state.view).toBe('WalletSend');
      expect(SendController.state).toMatchObject({
        sendTokenAmount: 0.5,
        receiverAddress: RECEIVER
      });
      expect(SendController.state.token?.symbol).toBe('ETH');
    }
  );

  // WalletConnect wallets reject with a plain { code, message } object, not an Error
  it.each([
    { kind: 'native token', token: ETH_BALANCE },
    { kind: 'ERC-20 token', token: USDC_BALANCE }
  ])(
    'shows "Transaction cancelled" when a WalletConnect wallet rejects a $kind send',
    async ({ token }) => {
      const wallet = await connectEvmWallet();
      wallet.rejectWith = { code: 5000, message: 'User rejected.' };
      fillSendForm(token, 0.5, RECEIVER);

      await SendController.sendToken();

      expect(SnackController.state).toMatchObject({
        variant: 'error',
        message: 'Transaction cancelled'
      });
    }
  );

  it('shows "Transaction cancelled" for the EIP-1193 "User rejected the request." error', async () => {
    const wallet = await connectEvmWallet();
    wallet.rejectWith = new Error('User rejected the request.');
    fillSendForm(ETH_BALANCE, 0.5, RECEIVER);

    await SendController.sendToken();

    expect(SnackController.state).toMatchObject({
      variant: 'error',
      message: 'Transaction cancelled'
    });
  });

  describe('when the user leaves the review screen before the wallet answers', () => {
    // A wallet answer the test settles later
    const pendingSend = (adapter: TestSolanaAdapter) => {
      let approve!: (signature: string) => void;
      let reject!: (error: Error) => void;
      adapter.sendTransaction.mockImplementationOnce(
        () =>
          new Promise<string>((resolve, rejectPromise) => {
            approve = resolve;
            reject = rejectPromise;
          })
      );

      return {
        approve: () => approve('solana-signature'),
        reject: (error: Error) => reject(error)
      };
    };

    beforeEach(() => {
      RouterController.push('WalletSendPreview');
    });

    it('stops loading right away', async () => {
      const wallet = await connectSolanaWallet();
      pendingSend(wallet);
      fillSendForm(SOL_BALANCE, 0.5, SOL_RECEIVER);

      const sending = SendController.sendToken();
      expect(SendController.state.loading).toBe(true);

      SendController.stopWaitingForSend();

      expect(SendController.state.loading).toBe(false);
      sending.catch(() => {});
    });

    it('finishes like a normal send if the user only went back to the same send', async () => {
      const wallet = await connectSolanaWallet();
      const answer = pendingSend(wallet);
      fillSendForm(SOL_BALANCE, 0.5, SOL_RECEIVER);
      const sending = SendController.sendToken();
      // Back from Review send to the Send form, which still has the same token, amount and receiver
      RouterController.goBack();
      SendController.stopWaitingForSend();

      answer.approve();
      await sending;

      expect(SnackController.state).toMatchObject({
        variant: 'success',
        message: 'Transaction started'
      });
      // The form is cleared, so the same transfer can't be sent twice by accident
      expect(RouterController.state.view).toBe('AccountDefault');
      expect(SendController.state).toMatchObject({
        token: undefined,
        sendTokenAmount: undefined,
        receiverAddress: undefined,
        loading: false
      });
    });

    it('keeps a different send the user started on the Send form', async () => {
      const wallet = await connectSolanaWallet();
      const answer = pendingSend(wallet);
      fillSendForm(SOL_BALANCE, 0.5, SOL_RECEIVER);
      const sending = SendController.sendToken();
      RouterController.goBack();
      SendController.stopWaitingForSend();
      // Back on the Send form, the user changes the amount for another send
      SendController.setTokenAmount(2);

      answer.approve();
      await sending;

      expect(RouterController.state.view).toBe('WalletSend');
      expect(SendController.state.sendTokenAmount).toBe(2);
      expect(SendController.state.receiverAddress).toBe(SOL_RECEIVER);
    });

    it('still says the transaction started if the wallet approves later, without moving the user', async () => {
      const wallet = await connectSolanaWallet();
      const answer = pendingSend(wallet);
      fillSendForm(SOL_BALANCE, 0.5, SOL_RECEIVER);
      const sending = SendController.sendToken();
      SendController.stopWaitingForSend();

      // The user went on to something else and started filling another send
      RouterController.reset('Account');
      RouterController.push('Swap');
      SendController.setTokenAmount(2);

      answer.approve();
      await sending;

      expect(SnackController.state).toMatchObject({
        variant: 'success',
        message: 'Transaction started'
      });
      expect(RouterController.state.view).toBe('Swap');
      expect(SendController.state.sendTokenAmount).toBe(2);
      expect(SendController.state.loading).toBe(false);
    });

    it("doesn't show an error when the request fails after the user left", async () => {
      const wallet = await connectSolanaWallet();
      const answer = pendingSend(wallet);
      fillSendForm(SOL_BALANCE, 0.5, SOL_RECEIVER);
      const sending = SendController.sendToken();
      SendController.stopWaitingForSend();

      answer.reject(new Error('Request expired'));
      await sending;

      expect(SnackController.state.open).toBe(false);
      expect(SendController.state.loading).toBe(false);
    });

    it('keeps loading for a new send when the earlier one finishes', async () => {
      const wallet = await connectSolanaWallet();
      const first = pendingSend(wallet);
      fillSendForm(SOL_BALANCE, 0.5, SOL_RECEIVER);
      const firstSending = SendController.sendToken();
      SendController.stopWaitingForSend();

      const second = pendingSend(wallet);
      const secondSending = SendController.sendToken();
      first.approve();
      await firstSending;

      expect(SendController.state.loading).toBe(true);
      expect(RouterController.state.view).toBe('WalletSendPreview');

      second.approve();
      await secondSending;

      expect(SendController.state.loading).toBe(false);
      expect(RouterController.state.view).toBe('AccountDefault');
    });
  });
});
