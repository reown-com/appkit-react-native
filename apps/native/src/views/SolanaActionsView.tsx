import { StyleSheet } from 'react-native';
import { Button, Text, FlexView } from '@reown/appkit-ui-react-native';
import { useAccount, useProvider, useWalletInfo } from '@reown/appkit-react-native';
import {
  address as toAddress,
  appendTransactionMessageInstructions,
  compileTransaction,
  createNoopSigner,
  createSolanaRpc,
  createTransactionMessage,
  getBase58Decoder,
  getBase64Decoder,
  getTransactionEncoder,
  pipe,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
  type Address
} from '@solana/kit';
import { getTransferSolInstruction } from '@solana-program/system';

import { ToastUtils } from '../utils/ToastUtils';

const rpc = createSolanaRpc('https://api.mainnet-beta.solana.com');

type LatestBlockhash = Awaited<
  ReturnType<ReturnType<typeof rpc.getLatestBlockhash>['send']>
>['value'];

const getLatestBlockhash = async () =>
  (await rpc.getLatestBlockhash({ commitment: 'confirmed' }).send()).value;

/**
 * Unsigned transaction that transfers `lamports` from `sender` to `recipient`, in wire format and
 * encoded the way the wallet expects: base64 for WalletConnect wallets, base58 for deeplink wallets
 * (Phantom, Solflare).
 */
function createTransferTransaction({
  sender,
  recipient,
  lamports,
  latestBlockhash,
  encoding
}: {
  sender: Address;
  recipient: Address;
  lamports: bigint;
  latestBlockhash: LatestBlockhash;
  encoding: 'base58' | 'base64';
}) {
  const message = pipe(
    createTransactionMessage({ version: 'legacy' }),
    m => setTransactionMessageFeePayer(sender, m),
    m => setTransactionMessageLifetimeUsingBlockhash(latestBlockhash, m),
    m =>
      appendTransactionMessageInstructions(
        [
          getTransferSolInstruction({
            source: createNoopSigner(sender),
            destination: recipient,
            amount: lamports
          })
        ],
        m
      )
  );
  const bytes = getTransactionEncoder().encode(compileTransaction(message));

  return encoding === 'base64'
    ? getBase64Decoder().decode(bytes)
    : getBase58Decoder().decode(bytes);
}

export function SolanaActionsView() {
  const isConnected = true;
  const { address, chainId } = useAccount();
  const { provider } = useProvider();
  const { walletInfo } = useWalletInfo();
  // Deeplink connectors (Phantom, Solflare) report an `external` wallet
  const encoding = walletInfo?.type === 'walletconnect' ? 'base64' : 'base58';

  const onSignSuccess = (data: any, title = 'Sign successful') => {
    ToastUtils.showSuccessToast(title, data);
  };

  const onSignError = (error: Error, title = 'Sign failed') => {
    ToastUtils.showErrorToast(title, error.message);
  };

  const signMessage = async () => {
    try {
      if (!provider) {
        ToastUtils.showErrorToast('Sign Message failed', 'No provider found');

        return;
      }
      if (!address) {
        ToastUtils.showErrorToast('Sign Message failed', 'No address found');

        return;
      }
      const encodedMessage = new TextEncoder().encode('Hello from AppKit Solana');
      const params = {
        message: getBase58Decoder().decode(encodedMessage),
        pubkey: address
        // For Phantom, pubkey is not part of signMessage params directly with session
        // For other wallets, it might be needed if they don't infer from session
      };
      const { signature } = (await provider.request(
        { method: 'solana_signMessage', params },
        `solana:${chainId}`
      )) as { signature: string };
      onSignSuccess(signature, 'Sign Message successful');
    } catch (error) {
      onSignError(error as Error, 'Sign Message failed');
    }
  };

  const signTransaction = async () => {
    try {
      if (!provider) {
        ToastUtils.showErrorToast('Sign Transaction failed', 'No provider found');

        return;
      }
      if (!address) {
        ToastUtils.showErrorToast('Sign Transaction failed', 'No address found');

        return;
      }
      const encodedTransaction = createTransferTransaction({
        sender: toAddress(address),
        recipient: toAddress('ComputeBudget111111111111111111111111111111'),
        lamports: 10_000n, // 0.00001 SOL
        latestBlockhash: await getLatestBlockhash(),
        encoding
      });
      const params = { transaction: encodedTransaction };
      const result = (await provider.request(
        {
          method: 'solana_signTransaction',
          params
        },
        `solana:${chainId}`
      )) as { signature?: string; transaction?: string };
      if (result.signature) {
        onSignSuccess(`Signature: ${result.signature}`, 'Sign Transaction successful');
      } else if (result.transaction) {
        onSignSuccess(
          `Signed Tx (${encoding}): ${result.transaction.substring(0, 60)}...`,
          'Sign Transaction successful'
        );
      } else {
        onSignSuccess(
          'Transaction signed (no specific signature/tx field in response)',
          'Sign Transaction successful'
        );
      }
    } catch (error: any) {
      onSignError(error as Error, 'Sign Transaction failed');
    }
  };

  const signAndSendTransaction = async () => {
    try {
      if (!provider) {
        ToastUtils.showErrorToast('Sign & Send Tx failed', 'No provider found');

        return;
      }
      if (!address) {
        ToastUtils.showErrorToast('Sign & Send Tx failed', 'No address found');

        return;
      }
      const encodedTransaction = createTransferTransaction({
        sender: toAddress(address),
        recipient: toAddress('ComputeBudget111111111111111111111111111111'),
        lamports: 20_000n, // 0.00002 SOL, slightly different amount for distinction
        latestBlockhash: await getLatestBlockhash(),
        encoding
      });
      const params = { transaction: encodedTransaction };
      // The result for signAndSendTransaction is typically the transaction signature
      const { signature } = (await provider.request(
        {
          method: 'solana_signAndSendTransaction',
          params
        },
        `solana:${chainId}`
      )) as { signature: string };
      onSignSuccess(`Tx Signature: ${signature}`, 'Sign & Send Tx successful');
      // Optionally, you can confirm the transaction here using the signature and connection
      // await connection.confirmTransaction(signature, 'confirmed');
      // ToastUtils.showInfoToast('Transaction confirmation pending...');
    } catch (error) {
      onSignError(error as Error, 'Sign & Send Tx failed');
    }
  };

  const signAllTransactions = async () => {
    try {
      if (!provider) {
        ToastUtils.showErrorToast('Sign All Txs failed', 'No provider found');

        return;
      }
      if (!address) {
        ToastUtils.showErrorToast('Sign All Txs failed', 'No address found');

        return;
      }
      const sender = toAddress(address);
      const latestBlockhash = await getLatestBlockhash();

      const serializedTx1 = createTransferTransaction({
        sender,
        recipient: toAddress('ComputeBudget111111111111111111111111111111'),
        lamports: 30_000n, // 0.00003 SOL
        latestBlockhash,
        encoding
      });
      const serializedTx2 = createTransferTransaction({
        sender,
        // Different recipient for variety
        recipient: toAddress('Vote111111111111111111111111111111111111111'),
        lamports: 40_000n, // 0.00004 SOL
        latestBlockhash,
        encoding
      });

      const params = { transactions: [serializedTx1, serializedTx2] };

      // The result for signAllTransactions is typically an array of signed transactions or signatures
      const result = (await provider.request(
        {
          method: 'solana_signAllTransactions',
          params
        },
        `solana:${chainId}`
      )) as { transactions?: string[]; signatures?: string[] }; // Adjust based on provider's typical response

      if (result.transactions) {
        onSignSuccess(
          `Signed ${
            result.transactions.length
          } Txs (${encoding}): Tx1: ${result.transactions[0]?.substring(0, 30)}...`,
          'Sign All Txs successful'
        );
      } else if (result.signatures) {
        onSignSuccess(
          `Signed ${
            result.signatures.length
          } Txs (signatures): Sig1: ${result.signatures[0]?.substring(0, 30)}...`,
          'Sign All Txs successful'
        );
      } else {
        onSignSuccess(
          'All transactions signed (response format varies)',
          'Sign All Txs successful'
        );
      }
    } catch (error) {
      onSignError(error as Error, 'Sign All Txs failed');
    }
  };

  return isConnected ? (
    <FlexView style={styles.container}>
      <Text variant="medium-600">Solana Actions</Text>
      <Button testID="sign-message-button" onPress={signMessage}>
        Sign Message
      </Button>
      <Button testID="sign-transaction-button" onPress={signTransaction}>
        Sign Transaction
      </Button>
      <Button testID="sign-send-transaction-button" onPress={signAndSendTransaction}>
        Sign & Send Transaction
      </Button>
      <Button testID="sign-all-transactions-button" onPress={signAllTransactions}>
        Sign All Transactions
      </Button>
    </FlexView>
  ) : null;
}

const styles = StyleSheet.create({
  container: {
    marginVertical: 16,
    gap: 8
  }
});
