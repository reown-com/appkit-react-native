import {
  address,
  appendTransactionMessageInstructions,
  compileTransaction,
  createNoopSigner,
  createTransactionMessage,
  pipe,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
  type Transaction
} from '@solana/kit';
import { getTransferSolInstruction } from '@solana-program/system';
import type { SolanaRpc } from '../types';

const LAMPORTS_PER_SOL = 1_000_000_000;

type SendTransactionArgs = {
  rpc: SolanaRpc;
  fromAddress: string;
  toAddress: string;
  amount: number;
};

export async function createSendTransaction({
  fromAddress,
  toAddress,
  amount,
  rpc
}: SendTransactionArgs): Promise<Transaction> {
  const from = address(fromAddress);
  const lamports = BigInt(Math.floor(amount * LAMPORTS_PER_SOL));

  const { value: latestBlockhash } = await rpc
    .getLatestBlockhash({ commitment: 'confirmed' })
    .send();

  const message = pipe(
    createTransactionMessage({ version: 'legacy' }),
    m => setTransactionMessageFeePayer(from, m),
    m => setTransactionMessageLifetimeUsingBlockhash(latestBlockhash, m),
    m =>
      appendTransactionMessageInstructions(
        [
          getTransferSolInstruction({
            // The wallet signs; a no-op signer only marks the sender as a signer account
            source: createNoopSigner(from),
            destination: address(toAddress),
            amount: lamports
          })
        ],
        m
      )
  );

  return compileTransaction(message);
}
