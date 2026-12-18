import {
  address,
  appendTransactionMessageInstructions,
  compileTransaction,
  createTransactionMessage,
  pipe,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
  type Transaction
} from '@solana/kit';
import { getTransferSolInstruction } from './instructions';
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
            // The wallet signs; the instruction only marks the sender as a signer account
            source: from,
            destination: address(toAddress),
            amount: lamports
          })
        ],
        m
      )
  );

  return compileTransaction(message);
}
