import {
  SolanaBaseAdapter,
  type AppKitNetwork,
  type CaipAddress,
  type ChainNamespace,
  type GetBalanceParams,
  type GetBalanceResponse
} from '@reown/appkit-common-react-native';
import { getSolanaNativeBalance, getSolanaTokenBalance } from './helpers';
import {
  assertIsFullySignedTransaction,
  createSolanaRpc,
  getBase58Decoder,
  getBase58Encoder,
  getBase64Decoder,
  getBase64Encoder,
  getBase64EncodedWireTransaction,
  getSignatureFromTransaction,
  isSolanaError,
  SOLANA_ERROR__JSON_RPC__SERVER_ERROR_SEND_TRANSACTION_PREFLIGHT_FAILURE,
  SOLANA_ERROR__TRANSACTION_ERROR__ALREADY_PROCESSED
} from '@solana/kit';
import { toBytes } from './utils/bytes';
import { normalizeBase64 } from './utils/base64';
import { createSendTransaction } from './utils/createSendTransaction';
import { createSPLTokenTransaction } from './utils/createSPLTokenTransaction';
import {
  fromSignedWireBytes,
  toWireBytes,
  withFeePayerSignature,
  type SignableTransaction
} from './utils/signableTransaction';

export interface SolanaTransactionData {
  fromAddress: string;
  toAddress: string;
  amount: number;
  network?: AppKitNetwork;
  rpcUrl?: string;
  tokenMint?: string;
}

export class SolanaAdapter extends SolanaBaseAdapter {
  private static supportedNamespace: ChainNamespace = 'solana';

  constructor() {
    super({
      supportedNamespace: SolanaAdapter.supportedNamespace,
      adapterType: 'solana'
    });
  }

  async getBalance(params: GetBalanceParams): Promise<GetBalanceResponse> {
    const { network, address, tokens } = params;

    if (!this.connector) throw new Error('No active connector');
    if (!network) throw new Error('No network provided');

    const balanceAddress =
      address || this.getAccounts()?.find(account => account.includes(network.id.toString()));

    if (!balanceAddress) {
      return { amount: '0.00', symbol: 'SOL' };
    }

    try {
      const rpcUrl = network.rpcUrls?.default?.http?.[0];
      if (!rpcUrl) throw new Error('No RPC URL available');

      const base58Address = balanceAddress.split(':')[2];

      if (!base58Address) throw new Error('Invalid balance address');

      const token = network?.caipNetworkId && tokens?.[network.caipNetworkId]?.address;
      let balance;

      if (token) {
        const { amount, symbol } = await getSolanaTokenBalance(rpcUrl, base58Address, token);
        balance = {
          amount,
          symbol
        };
      } else {
        const amount = await getSolanaNativeBalance(rpcUrl, base58Address);
        balance = {
          amount: amount.toString(),
          symbol: 'SOL'
        };
      }

      this.emit('balanceChanged', { address: balanceAddress, balance });

      return balance;
    } catch (error) {
      return { amount: '0.00', symbol: 'SOL' };
    }
  }

  /**
   * Asks the connected wallet to sign `transaction` and returns the same kind of object, signed.
   * Accepts `Transaction`/`VersionedTransaction` from `@solana/web3.js`, a compiled `@solana/kit`
   * transaction, or the transaction's wire-format bytes.
   */
  async signTransaction<T extends SignableTransaction>(
    transaction: T,
    network?: AppKitNetwork
  ): Promise<T> {
    if (!this.connector) {
      throw new Error('SolanaAdapter:signTransaction - no active connector');
    }

    if (!network) {
      throw new Error('SolanaAdapter:signTransaction - network is undefined');
    }

    const provider = this.connector.getProvider('solana');
    if (!provider) {
      throw new Error('SolanaAdapter:signTransaction - provider is undefined');
    }

    try {
      // Deeplink providers (Phantom/Solflare) expect base58; WalletConnect wallets expect base64
      const isDeeplinkProvider =
        this.connector.type === 'phantom' || this.connector.type === 'solflare';
      const encode = (bytes: Uint8Array) =>
        isDeeplinkProvider ? getBase58Decoder().decode(bytes) : getBase64Decoder().decode(bytes);
      const decode = (value: string) =>
        toBytes(
          isDeeplinkProvider
            ? getBase58Encoder().encode(value)
            : getBase64Encoder().encode(normalizeBase64(value))
        );

      const result = (await provider.request(
        {
          method: 'solana_signTransaction',
          params: {
            transaction: encode(toWireBytes(transaction)),
            pubkey: this.getAccounts()?.[0]?.split(':')[2] || ''
          }
        },
        network.caipNetworkId
      )) as { signature?: string; transaction?: string };

      // Old RPC response format: only the signature, to add to the transaction
      if ('signature' in result && result.signature) {
        const signature = toBytes(getBase58Encoder().encode(result.signature));

        return withFeePayerSignature(transaction, signature);
      }

      // New response format: the signed transaction
      if ('transaction' in result && result.transaction) {
        let signedBytes: Uint8Array;
        try {
          signedBytes = decode(result.transaction);
        } catch (error) {
          throw new Error(
            isDeeplinkProvider
              ? 'Failed to decode base58 transaction from deeplink provider'
              : 'Failed to decode base64 transaction'
          );
        }

        return fromSignedWireBytes(transaction, signedBytes);
      }

      throw new Error('SolanaAdapter:signTransaction - invalid response format');
    } catch (error) {
      if (error instanceof Error) {
        throw new Error(`SolanaAdapter:signTransaction - ${error.message}`);
      }
      throw new Error('SolanaAdapter:signTransaction - unknown error occurred');
    }
  }

  async sendTransaction(data: SolanaTransactionData): Promise<string | null> {
    const { fromAddress, toAddress, amount, network, rpcUrl, tokenMint } = data;

    if (!this.connector) {
      throw new Error('SolanaAdapter:sendTransaction - no active connector');
    }

    const provider = this.connector.getProvider('solana');
    if (!provider) {
      throw new Error('SolanaAdapter:sendTransaction - provider is undefined');
    }

    if (!network) {
      throw new Error('SolanaAdapter:sendTransaction - network is undefined');
    }

    if (!fromAddress) {
      throw new Error('SolanaAdapter:sendTransaction - fromAddress is undefined');
    }

    if (!toAddress) {
      throw new Error('SolanaAdapter:sendTransaction - toAddress is undefined');
    }

    if (!amount || amount <= 0) {
      throw new Error('SolanaAdapter:sendTransaction - amount must be greater than 0');
    }

    try {
      // Determine RPC URL
      let connectionRpcUrl = rpcUrl;
      if (!connectionRpcUrl && network) {
        connectionRpcUrl = network.rpcUrls?.default?.http?.[0];
      }
      if (!connectionRpcUrl) {
        throw new Error('SolanaAdapter:sendTransaction - no RPC URL available');
      }

      const rpc = createSolanaRpc(connectionRpcUrl);

      const transaction = tokenMint
        ? await createSPLTokenTransaction({
            rpc,
            fromAddress,
            toAddress,
            amount,
            tokenMint
          })
        : await createSendTransaction({
            rpc,
            fromAddress,
            toAddress,
            amount
          });

      // Sign the transaction
      const signedTransaction = await this.signTransaction(transaction, network);
      assertIsFullySignedTransaction(signedTransaction);

      // Send the signed transaction
      const wireTransaction = getBase64EncodedWireTransaction(signedTransaction);
      const send = () =>
        rpc
          .sendTransaction(wireTransaction, {
            encoding: 'base64',
            skipPreflight: false,
            preflightCommitment: 'confirmed'
          })
          .send();

      let signature: string;
      try {
        signature = await send();
      } catch (error) {
        // An RPC answer (e.g. a failed simulation) won't change by sending again
        if (isSolanaError(error)) {
          throw error;
        }

        // The request never got an answer. On iOS this happens right after coming back from the
        // wallet: the system closed the app's connections while it was in the background. Sending
        // the same signed transaction again is safe, the network runs it at most once.
        try {
          signature = await send();
        } catch (retryError) {
          // The first request reached the network after all
          if (
            isSolanaError(
              retryError,
              SOLANA_ERROR__JSON_RPC__SERVER_ERROR_SEND_TRANSACTION_PREFLIGHT_FAILURE
            ) &&
            isSolanaError(retryError.cause, SOLANA_ERROR__TRANSACTION_ERROR__ALREADY_PROCESSED)
          ) {
            signature = getSignatureFromTransaction(signedTransaction);
          } else {
            throw retryError;
          }
        }
      }

      if (!signature) {
        throw new Error('SolanaAdapter:sendTransaction - no signature returned');
      }

      return signature;
    } catch (error) {
      if (error instanceof Error) {
        throw new Error(`SolanaAdapter:sendTransaction - ${error.message}`);
      }
      throw new Error('SolanaAdapter:sendTransaction - unknown error occurred');
    }
  }

  override async signMessage(address: string, message: string, chainId?: string): Promise<string> {
    try {
      if (!this.connector) {
        throw new Error('SolanaAdapter:signMessage - no active connector');
      }

      const provider = this.connector.getProvider('solana');
      if (!provider) {
        throw new Error('SolanaAdapter:signMessage - provider is undefined');
      }

      const chain = chainId ? `${this.getSupportedNamespace()}:${chainId}` : undefined;

      const encodedMessage = new TextEncoder().encode(message);
      const params = {
        message: getBase58Decoder().decode(encodedMessage),
        pubkey: address
        // For Phantom, pubkey is not part of signMessage params directly with session
        // For other wallets, it might be needed if they don't infer from session
      };
      const { signature } = (await provider.request(
        { method: 'solana_signMessage', params },
        chain
      )) as {
        signature: string;
      };

      return signature;
    } catch (error) {
      throw error;
    }
  }

  async switchNetwork(network: AppKitNetwork): Promise<void> {
    if (!this.connector) throw new Error('No active connector');

    const provider = this.connector.getProvider('solana');
    if (!provider) throw new Error('No active provider');

    try {
      await this.connector.switchNetwork(network);

      return;
    } catch (switchError: any) {
      throw switchError;
    }
  }

  getAccounts(): CaipAddress[] | undefined {
    if (!this.connector) throw new Error('No active connector');
    const namespaces = this.connector.getNamespaces();

    return namespaces[this.getSupportedNamespace()]?.accounts;
  }

  disconnect(): Promise<void> {
    if (!this.connector) throw new Error('No active connector');

    return this.connector.disconnect();
  }

  getSupportedNamespace(): ChainNamespace {
    return SolanaAdapter.supportedNamespace;
  }
}
