import {
  address,
  appendTransactionMessageInstructions,
  compileTransaction,
  createNoopSigner,
  createTransactionMessage,
  fetchEncodedAccount,
  fetchEncodedAccounts,
  pipe,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
  type Address,
  type Instruction,
  type Transaction
} from '@solana/kit';
import {
  getSetComputeUnitLimitInstruction,
  getSetComputeUnitPriceInstruction
} from '@solana-program/compute-budget';
import {
  TOKEN_PROGRAM_ADDRESS,
  getCreateAssociatedTokenInstruction,
  getTransferCheckedInstruction
} from '@solana-program/token';
import type { SPLTokenTransactionArgs } from '../types';
import { findAssociatedTokenAddress } from './findAssociatedTokenAddress';
import {
  TOKEN_2022_PROGRAM_ADDRESS,
  TokenAccountNotFoundError,
  readMintDecimals,
  readTokenAccountAmount
} from './splToken';

const SPL_COMPUTE_BUDGET_CONSTANTS = {
  UNIT_PRICE_MICRO_LAMPORTS: 1000000,
  UNIT_LIMIT_WITH_ATA_CREATION: 400000
} as const;

const COMMITMENT = { commitment: 'confirmed' } as const;

function getMintOwnerProgramId(owner: Address): Address {
  if (owner === TOKEN_PROGRAM_ADDRESS) {
    return TOKEN_PROGRAM_ADDRESS;
  }

  if (owner === TOKEN_2022_PROGRAM_ADDRESS) {
    return TOKEN_2022_PROGRAM_ADDRESS;
  }

  throw new Error('Unknown mint owner program');
}

export async function createSPLTokenTransaction({
  fromAddress,
  toAddress,
  amount,
  tokenMint,
  rpc
}: SPLTokenTransactionArgs): Promise<Transaction> {
  if (!fromAddress) {
    throw new Error('No public key found');
  }
  if (amount <= 0) {
    throw new Error('Amount must be greater than 0');
  }
  try {
    const from = address(fromAddress);
    const to = address(toAddress);
    const mint = address(tokenMint);

    const mintAccount = await fetchEncodedAccount(rpc, mint, COMMITMENT);
    if (!mintAccount.exists) {
      throw new Error('Mint account not found');
    }

    const programId = getMintOwnerProgramId(mintAccount.programAddress);
    const decimals = readMintDecimals(mintAccount, programId);

    const tokenAmount = BigInt(Math.floor(amount * 10 ** decimals));

    const fromTokenAccount = findAssociatedTokenAddress({
      owner: from,
      mint,
      tokenProgram: programId
    });
    const toTokenAccount = findAssociatedTokenAddress({ owner: to, mint, tokenProgram: programId });

    const [fromAccount, toAccount] = await fetchEncodedAccounts(
      rpc,
      [fromTokenAccount, toTokenAccount],
      COMMITMENT
    );

    try {
      const fromBalance = readTokenAccountAmount(fromAccount!, programId);
      if (fromBalance < tokenAmount) {
        throw new Error('Insufficient token balance');
      }
    } catch (error) {
      if (error instanceof TokenAccountNotFoundError) {
        throw new Error('Sender does not have a token account for this mint');
      }
      throw error;
    }

    // Create the recipient's account when missing; an existing one must be a valid token account
    let shouldCreateATA = false;
    try {
      readTokenAccountAmount(toAccount!, programId);
    } catch (error) {
      if (error instanceof TokenAccountNotFoundError) {
        shouldCreateATA = true;
      } else {
        throw error;
      }
    }

    const signer = createNoopSigner(from);
    const instructions: Instruction[] = [];

    if (shouldCreateATA) {
      instructions.push(
        getSetComputeUnitPriceInstruction({
          microLamports: SPL_COMPUTE_BUDGET_CONSTANTS.UNIT_PRICE_MICRO_LAMPORTS
        }),
        getSetComputeUnitLimitInstruction({
          units: SPL_COMPUTE_BUDGET_CONSTANTS.UNIT_LIMIT_WITH_ATA_CREATION
        }),
        getCreateAssociatedTokenInstruction({
          payer: signer,
          ata: toTokenAccount,
          owner: to,
          mint,
          tokenProgram: programId
        })
      );
    }

    instructions.push(
      getTransferCheckedInstruction(
        {
          source: fromTokenAccount,
          mint,
          destination: toTokenAccount,
          authority: signer,
          amount: tokenAmount,
          decimals
        },
        { programAddress: programId }
      )
    );

    const { value: latestBlockhash } = await rpc.getLatestBlockhash(COMMITMENT).send();

    const message = pipe(
      createTransactionMessage({ version: 'legacy' }),
      m => setTransactionMessageFeePayer(from, m),
      m => setTransactionMessageLifetimeUsingBlockhash(latestBlockhash, m),
      m => appendTransactionMessageInstructions(instructions, m)
    );

    return compileTransaction(message);
  } catch (error) {
    throw new Error(
      `Failed to create SPL token transaction: ${
        error instanceof Error ? error.message : 'Unknown error'
      }`
    );
  }
}
