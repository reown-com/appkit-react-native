import { Buffer } from 'buffer';
import {
  PublicKey,
  SystemProgram,
  TransactionInstruction,
  type AccountInfo,
  type Connection
} from '@solana/web3.js';

/**
 * The few SPL Token pieces the SDK needs to send a token transfer. They follow
 * @solana/spl-token 0.4 byte for byte; the SDK does not depend on that package because
 * it pulls a native `bigint-buffer` build into every app that installs the Solana adapter.
 */

export const TOKEN_PROGRAM_ID = new PublicKey('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA');
export const TOKEN_2022_PROGRAM_ID = new PublicKey('TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb');
export const ASSOCIATED_TOKEN_PROGRAM_ID = new PublicKey(
  'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL'
);

const MINT_SIZE = 82;
const ACCOUNT_SIZE = 165;
const MULTISIG_SIZE = 355;
const ACCOUNT_TYPE_MINT = 1;
const ACCOUNT_TYPE_ACCOUNT = 2;
const MINT_DECIMALS_OFFSET = 44;
const ACCOUNT_AMOUNT_OFFSET = 64;
const TRANSFER_CHECKED_INSTRUCTION = 12;

export class TokenAccountNotFoundError extends Error {
  override name = 'TokenAccountNotFoundError';

  constructor() {
    super('Token account not found');
  }
}

export class TokenInvalidAccountError extends Error {
  override name = 'TokenInvalidAccountError';
}

function readU64LE(data: Uint8Array, offset: number): bigint {
  let value = 0n;
  for (let i = 7; i >= 0; i--) {
    value = (value << 8n) | BigInt(data[offset + i] ?? 0);
  }

  return value;
}

function writeU64LE(data: Uint8Array, value: bigint, offset: number) {
  let rest = value;
  for (let i = 0; i < 8; i++) {
    data[offset + i] = Number(rest & 0xffn);
    rest >>= 8n;
  }
}

/**
 * Checks an account the same way spl-token's `unpackMint` / `unpackAccount` do: it must exist,
 * be owned by the token program, and have the base size, plus a matching account type byte
 * when Token-2022 extensions follow the base data.
 */
function getTokenProgramAccountData(
  info: AccountInfo<Buffer> | null,
  programId: PublicKey,
  baseSize: number,
  accountType: number
): Uint8Array {
  if (!info) {
    throw new TokenAccountNotFoundError();
  }
  if (!info.owner.equals(programId)) {
    throw new TokenInvalidAccountError('Account is not owned by the token program');
  }
  if (info.data.length < baseSize) {
    throw new TokenInvalidAccountError('Account data is too small');
  }
  if (info.data.length > baseSize) {
    const tooSmallForExtensions =
      accountType === ACCOUNT_TYPE_MINT && info.data.length <= ACCOUNT_SIZE;
    if (tooSmallForExtensions || info.data.length === MULTISIG_SIZE) {
      throw new TokenInvalidAccountError('Account data has an unexpected size');
    }
    if (info.data[ACCOUNT_SIZE] !== accountType) {
      throw new TokenInvalidAccountError('Account has an unexpected type');
    }
  }

  return info.data;
}

export async function getMintDecimals(
  connection: Connection,
  mint: PublicKey,
  programId: PublicKey
): Promise<number> {
  const info = await connection.getAccountInfo(mint);
  const data = getTokenProgramAccountData(info, programId, MINT_SIZE, ACCOUNT_TYPE_MINT);

  return data[MINT_DECIMALS_OFFSET] ?? 0;
}

export async function getTokenAccountAmount(
  connection: Connection,
  tokenAccount: PublicKey,
  programId: PublicKey
): Promise<bigint> {
  const info = await connection.getAccountInfo(tokenAccount);
  const data = getTokenProgramAccountData(info, programId, ACCOUNT_SIZE, ACCOUNT_TYPE_ACCOUNT);

  return readU64LE(data, ACCOUNT_AMOUNT_OFFSET);
}

/** The associated token account of a wallet. The owner must be a wallet (on the ed25519 curve). */
export function getAssociatedTokenAddress(
  mint: PublicKey,
  owner: PublicKey,
  programId: PublicKey
): PublicKey {
  if (!PublicKey.isOnCurve(owner.toBuffer())) {
    throw new Error('Token account owner must be a wallet address');
  }

  const [address] = PublicKey.findProgramAddressSync(
    [owner.toBuffer(), programId.toBuffer(), mint.toBuffer()],
    ASSOCIATED_TOKEN_PROGRAM_ID
  );

  return address;
}

export function createAssociatedTokenAccountInstruction(
  payer: PublicKey,
  associatedToken: PublicKey,
  owner: PublicKey,
  mint: PublicKey,
  programId: PublicKey
): TransactionInstruction {
  return new TransactionInstruction({
    programId: ASSOCIATED_TOKEN_PROGRAM_ID,
    keys: [
      { pubkey: payer, isSigner: true, isWritable: true },
      { pubkey: associatedToken, isSigner: false, isWritable: true },
      { pubkey: owner, isSigner: false, isWritable: false },
      { pubkey: mint, isSigner: false, isWritable: false },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
      { pubkey: programId, isSigner: false, isWritable: false }
    ],
    data: Buffer.alloc(0)
  });
}

export function createTransferCheckedInstruction(
  source: PublicKey,
  mint: PublicKey,
  destination: PublicKey,
  owner: PublicKey,
  amount: bigint,
  decimals: number,
  programId: PublicKey
): TransactionInstruction {
  // u8 instruction, u64 amount (little endian), u8 decimals
  const data = Buffer.alloc(10);
  data[0] = TRANSFER_CHECKED_INSTRUCTION;
  writeU64LE(data, amount, 1);
  data[9] = decimals;

  return new TransactionInstruction({
    programId,
    keys: [
      { pubkey: source, isSigner: false, isWritable: true },
      { pubkey: mint, isSigner: false, isWritable: false },
      { pubkey: destination, isSigner: false, isWritable: true },
      { pubkey: owner, isSigner: true, isWritable: false }
    ],
    data
  });
}
