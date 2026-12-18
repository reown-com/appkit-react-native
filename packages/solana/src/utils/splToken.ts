import { getU64Decoder, type Address, type MaybeEncodedAccount } from '@solana/kit';

/**
 * Account checks the SDK needs to send a token transfer. They follow @solana/spl-token 0.4's
 * `unpackMint` / `unpackAccount`, so a transfer is rejected in the same cases as before.
 */

// Token-2022 shares the Token program's base account layouts, so the same offsets read both
export { TOKEN_2022_PROGRAM_ADDRESS } from './instructions';

const MINT_SIZE = 82;
const ACCOUNT_SIZE = 165;
const MULTISIG_SIZE = 355;
const ACCOUNT_TYPE_MINT = 1;
const ACCOUNT_TYPE_ACCOUNT = 2;
// Mint: mint authority option (4) + mint authority (32) + supply (8), then decimals (1)
const MINT_DECIMALS_OFFSET = 44;
// Token account: mint (32) + owner (32), then amount (u64)
const ACCOUNT_AMOUNT_OFFSET = 64;

export class TokenAccountNotFoundError extends Error {
  override name = 'TokenAccountNotFoundError';

  constructor() {
    super('Token account not found');
  }
}

export class TokenInvalidAccountError extends Error {
  override name = 'TokenInvalidAccountError';
}

/**
 * Checks an account the same way spl-token's `unpackMint` / `unpackAccount` do: it must exist,
 * be owned by the token program, and have the base size, plus a matching account type byte
 * when Token-2022 extensions follow the base data. Returns the base data.
 */
function getTokenProgramAccountData(
  account: MaybeEncodedAccount,
  programId: Address,
  baseSize: number,
  accountType: number
): Uint8Array {
  if (!account.exists) {
    throw new TokenAccountNotFoundError();
  }
  if (account.programAddress !== programId) {
    throw new TokenInvalidAccountError('Account is not owned by the token program');
  }

  const { data } = account;
  if (data.length < baseSize) {
    throw new TokenInvalidAccountError('Account data is too small');
  }
  if (data.length > baseSize) {
    const tooSmallForExtensions = accountType === ACCOUNT_TYPE_MINT && data.length <= ACCOUNT_SIZE;
    if (tooSmallForExtensions || data.length === MULTISIG_SIZE) {
      throw new TokenInvalidAccountError('Account data has an unexpected size');
    }
    if (data[ACCOUNT_SIZE] !== accountType) {
      throw new TokenInvalidAccountError('Account has an unexpected type');
    }
  }

  return Uint8Array.from(data.slice(0, baseSize));
}

export function readMintDecimals(account: MaybeEncodedAccount, programId: Address): number {
  const data = getTokenProgramAccountData(account, programId, MINT_SIZE, ACCOUNT_TYPE_MINT);

  return data[MINT_DECIMALS_OFFSET]!;
}

export function readTokenAccountAmount(account: MaybeEncodedAccount, programId: Address): bigint {
  const data = getTokenProgramAccountData(account, programId, ACCOUNT_SIZE, ACCOUNT_TYPE_ACCOUNT);

  return getU64Decoder().decode(data, ACCOUNT_AMOUNT_OFFSET);
}
