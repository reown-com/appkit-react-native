/**
 * ConnectionsController signing and transaction methods must reach the adapter of the active
 * namespace.
 * Adapters are real EVMAdapter / SolanaBaseAdapter / BitcoinBaseAdapter subclasses on fake providers.
 */
import { resetControllers } from '@shared-jest-setup';
import {
  BitcoinBaseAdapter,
  EVMAdapter,
  SolanaBaseAdapter,
  type AppKitNetwork,
  type BlockchainAdapter,
  type CaipAddress,
  type CaipNetworkId,
  type ChainNamespace,
  type Namespaces
} from '@reown/appkit-common-react-native';
import { FakeConnector } from '@shared-test-utils/adapterFakes';

import { ConnectionsController } from '../../index';

// -- Fixtures -----------------------------------------------------------------
const EVM_ADDRESS = '0x0000000000000000000000000000000000000001';
const SOL_ADDRESS = '11111111111111111111111111111111';
const BTC_ADDRESS = 'bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq';
const SOL_CHAIN = 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp';
const BTC_CHAIN = 'bip122:000000000019d6689c085ae165831e93';

const MAINNET = {
  id: 1,
  name: 'Ethereum',
  chainNamespace: 'eip155',
  caipNetworkId: 'eip155:1'
} as unknown as AppKitNetwork;

class TestEvmAdapter extends EVMAdapter {
  constructor() {
    super({ supportedNamespace: 'eip155', adapterType: 'ethers' });
  }
  getSupportedNamespace(): ChainNamespace {
    return 'eip155';
  }
  async getBalance() {
    return { amount: '0', symbol: 'ETH' };
  }
  getAccounts(): CaipAddress[] | undefined {
    return undefined;
  }
  async switchNetwork() {}
  async disconnect() {}
}

class TestSolanaAdapter extends SolanaBaseAdapter {
  constructor() {
    super({ supportedNamespace: 'solana', adapterType: 'solana' });
  }
  getSupportedNamespace(): ChainNamespace {
    return 'solana';
  }
  async getBalance() {
    return { amount: '0', symbol: 'SOL' };
  }
  getAccounts(): CaipAddress[] | undefined {
    return undefined;
  }
  async switchNetwork() {}
  async disconnect() {}
  async signMessage(address: string, message: string) {
    return `sol-signature:${address}:${message}`;
  }
  async signTransaction() {
    return 'sol-signed-tx';
  }
  async sendTransaction() {
    return 'sol-tx-signature';
  }
}

class TestBitcoinAdapter extends BitcoinBaseAdapter {
  constructor() {
    super({ supportedNamespace: 'bip122', adapterType: 'bip122' });
  }
  getSupportedNamespace(): ChainNamespace {
    return 'bip122';
  }
  async getBalance() {
    return { amount: '0', symbol: 'BTC' };
  }
  getAccounts(): CaipAddress[] | undefined {
    return undefined;
  }
  async switchNetwork() {}
  async disconnect() {}
  async signMessage(address: string, message: string) {
    return `btc-signature:${address}:${message}`;
  }
}

// Connects the adapter on its own fake wallet and returns that wallet's provider
function connect(
  namespace: ChainNamespace,
  adapter: BlockchainAdapter,
  chain: CaipNetworkId,
  address: string
) {
  const account = `${chain}:${address}` as CaipAddress;
  const connector = new FakeConnector({
    namespaces: {
      [namespace]: { accounts: [account], chains: [chain], methods: [], events: [] }
    } as Namespaces
  });
  adapter.init({ connector });
  ConnectionsController.setConnection({
    namespace,
    adapter,
    accounts: [account],
    caipNetwork: chain
  });

  return connector.fakeProvider;
}

afterEach(() => {
  resetControllers();
});

// -- signMessage --------------------------------------------------------------
describe('ConnectionsController.signMessage', () => {
  it('signs with the EVM wallet, passing the plain address and the chain of the CAIP address', async () => {
    const provider = connect('eip155', new TestEvmAdapter(), 'eip155:137', EVM_ADDRESS);
    provider.request.mockResolvedValue('0xsignature');
    ConnectionsController.setActiveNamespace('eip155');

    const signature = await ConnectionsController.signMessage(`eip155:137:${EVM_ADDRESS}`, 'hello');

    expect(signature).toBe('0xsignature');
    expect(provider.request).toHaveBeenCalledWith(
      { method: 'personal_sign', params: ['hello', EVM_ADDRESS] },
      'eip155:137'
    );
  });

  it('signs with the adapter of the active namespace when several are connected', async () => {
    const evmProvider = connect('eip155', new TestEvmAdapter(), 'eip155:1', EVM_ADDRESS);
    connect('solana', new TestSolanaAdapter(), SOL_CHAIN, SOL_ADDRESS);
    connect('bip122', new TestBitcoinAdapter(), BTC_CHAIN, BTC_ADDRESS);

    ConnectionsController.setActiveNamespace('solana');
    await expect(
      ConnectionsController.signMessage(`${SOL_CHAIN}:${SOL_ADDRESS}`, 'hi')
    ).resolves.toBe(`sol-signature:${SOL_ADDRESS}:hi`);

    ConnectionsController.setActiveNamespace('bip122');
    await expect(
      ConnectionsController.signMessage(`${BTC_CHAIN}:${BTC_ADDRESS}`, 'hi')
    ).resolves.toBe(`btc-signature:${BTC_ADDRESS}:hi`);

    expect(evmProvider.request).not.toHaveBeenCalled();
  });
});

// -- sendTransaction ----------------------------------------------------------
describe('ConnectionsController.sendTransaction', () => {
  it('sends an EVM transaction through the wallet on the requested network', async () => {
    const provider = connect('eip155', new TestEvmAdapter(), 'eip155:1', EVM_ADDRESS);
    provider.request.mockResolvedValue('0xhash');
    ConnectionsController.setActiveNamespace('eip155');

    const hash = await ConnectionsController.sendTransaction({
      address: EVM_ADDRESS,
      network: MAINNET,
      to: '0x0000000000000000000000000000000000000002',
      value: '0',
      data: '0x'
    });

    expect(hash).toBe('0xhash');
    expect(provider.request).toHaveBeenCalledWith(
      expect.objectContaining({ method: 'eth_sendTransaction' }),
      'eip155:1'
    );
  });

  it('sends with the Solana adapter when Solana is active', async () => {
    const evmProvider = connect('eip155', new TestEvmAdapter(), 'eip155:1', EVM_ADDRESS);
    connect('solana', new TestSolanaAdapter(), SOL_CHAIN, SOL_ADDRESS);
    ConnectionsController.setActiveNamespace('solana');

    await expect(ConnectionsController.sendTransaction({})).resolves.toBe('sol-tx-signature');
    expect(evmProvider.request).not.toHaveBeenCalled();
  });
});

// -- estimateGas --------------------------------------------------------------
describe('ConnectionsController.estimateGas', () => {
  it('estimates gas with the EVM wallet', async () => {
    const provider = connect('eip155', new TestEvmAdapter(), 'eip155:1', EVM_ADDRESS);
    provider.request.mockResolvedValue('0x5208');
    ConnectionsController.setActiveNamespace('eip155');

    await expect(
      ConnectionsController.estimateGas({ address: EVM_ADDRESS, to: EVM_ADDRESS, data: '0x' })
    ).resolves.toBe(21000n);
  });
});

// -- writeContract ------------------------------------------------------------
describe('ConnectionsController.writeContract', () => {
  const transfer = {
    tokenAddress: '0x00000000000000000000000000000000000000ee',
    receiverAddress: '0x0000000000000000000000000000000000000002',
    tokenAmount: 5n,
    fromAddress: EVM_ADDRESS,
    method: 'transfer',
    network: MAINNET
  };

  it('sends an ERC-20 transfer to the token contract through the EVM wallet', async () => {
    const provider = connect('eip155', new TestEvmAdapter(), 'eip155:1', EVM_ADDRESS);
    provider.request.mockResolvedValue('0xtransfer');
    ConnectionsController.setActiveNamespace('eip155');

    await expect(ConnectionsController.writeContract(transfer)).resolves.toBe('0xtransfer');
    const [[request]] = provider.request.mock.calls;
    expect(request.params[0]).toMatchObject({
      from: EVM_ADDRESS,
      to: transfer.tokenAddress,
      data: expect.stringMatching(/^0xa9059cbb/)
    });
  });
});
