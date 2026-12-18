import {
  AccountRole,
  address,
  getU32Encoder,
  getU64Encoder,
  type Address,
  type Instruction
} from '@solana/kit';
import { toBytes } from './bytes';

/**
 * The few program instructions the SDK sends, built by hand. The `@solana-program/*` clients import
 * `@solana/kit/program-client-core`, a subpath that Metro can only resolve with package exports
 * turned on (the default only from React Native 0.79), so using them would break older apps.
 * Layouts follow the on-chain programs and match what those clients produce.
 */

export const SYSTEM_PROGRAM_ADDRESS = address('11111111111111111111111111111111');
export const COMPUTE_BUDGET_PROGRAM_ADDRESS = address(
  'ComputeBudget111111111111111111111111111111'
);
export const TOKEN_PROGRAM_ADDRESS = address('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA');
export const TOKEN_2022_PROGRAM_ADDRESS = address('TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb');
export const ASSOCIATED_TOKEN_PROGRAM_ADDRESS = address(
  'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL'
);

// Instruction discriminators
const SYSTEM_TRANSFER = 2;
const COMPUTE_BUDGET_SET_UNIT_LIMIT = 2;
const COMPUTE_BUDGET_SET_UNIT_PRICE = 3;
const ASSOCIATED_TOKEN_CREATE = 0;
const TOKEN_TRANSFER_CHECKED = 12;

const u32 = (value: number) => toBytes(getU32Encoder().encode(value));
const u64 = (value: bigint) => toBytes(getU64Encoder().encode(value));

function concat(...parts: (Uint8Array | number[])[]): Uint8Array {
  return Uint8Array.from(parts.flatMap(part => Array.from(part)));
}

/** System program `Transfer`: moves `amount` lamports from `source` (signer) to `destination`. */
export function getTransferSolInstruction({
  source,
  destination,
  amount
}: {
  source: Address;
  destination: Address;
  amount: bigint;
}): Instruction {
  return {
    programAddress: SYSTEM_PROGRAM_ADDRESS,
    accounts: [
      { address: source, role: AccountRole.WRITABLE_SIGNER },
      { address: destination, role: AccountRole.WRITABLE }
    ],
    data: concat(u32(SYSTEM_TRANSFER), u64(amount))
  };
}

/** Compute Budget `SetComputeUnitLimit`. */
export function getSetComputeUnitLimitInstruction({ units }: { units: number }): Instruction {
  return {
    programAddress: COMPUTE_BUDGET_PROGRAM_ADDRESS,
    accounts: [],
    data: concat([COMPUTE_BUDGET_SET_UNIT_LIMIT], u32(units))
  };
}

/** Compute Budget `SetComputeUnitPrice`, in micro-lamports per compute unit. */
export function getSetComputeUnitPriceInstruction({
  microLamports
}: {
  microLamports: bigint | number;
}): Instruction {
  return {
    programAddress: COMPUTE_BUDGET_PROGRAM_ADDRESS,
    accounts: [],
    data: concat([COMPUTE_BUDGET_SET_UNIT_PRICE], u64(BigInt(microLamports)))
  };
}

/** Associated Token `Create`: `payer` (signer) creates the `ata` that `owner` holds for `mint`. */
export function getCreateAssociatedTokenInstruction({
  payer,
  ata,
  owner,
  mint,
  tokenProgram
}: {
  payer: Address;
  ata: Address;
  owner: Address;
  mint: Address;
  tokenProgram: Address;
}): Instruction {
  return {
    programAddress: ASSOCIATED_TOKEN_PROGRAM_ADDRESS,
    accounts: [
      { address: payer, role: AccountRole.WRITABLE_SIGNER },
      { address: ata, role: AccountRole.WRITABLE },
      { address: owner, role: AccountRole.READONLY },
      { address: mint, role: AccountRole.READONLY },
      { address: SYSTEM_PROGRAM_ADDRESS, role: AccountRole.READONLY },
      { address: tokenProgram, role: AccountRole.READONLY }
    ],
    data: Uint8Array.from([ASSOCIATED_TOKEN_CREATE])
  };
}

/**
 * Token `TransferChecked`. Token-2022 shares this instruction, so `tokenProgram` picks which
 * program runs it.
 */
export function getTransferCheckedInstruction({
  source,
  mint,
  destination,
  authority,
  amount,
  decimals,
  tokenProgram
}: {
  source: Address;
  mint: Address;
  destination: Address;
  authority: Address;
  amount: bigint;
  decimals: number;
  tokenProgram: Address;
}): Instruction {
  return {
    programAddress: tokenProgram,
    accounts: [
      { address: source, role: AccountRole.WRITABLE },
      { address: mint, role: AccountRole.READONLY },
      { address: destination, role: AccountRole.WRITABLE },
      { address: authority, role: AccountRole.READONLY_SIGNER }
    ],
    data: concat([TOKEN_TRANSFER_CHECKED], u64(amount), [decimals])
  };
}
