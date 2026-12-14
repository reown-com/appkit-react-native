import { sha256 } from '@noble/hashes/sha2';
import { getAddressDecoder, getAddressEncoder, isOffCurveAddress, type Address } from '@solana/kit';
import { ASSOCIATED_TOKEN_PROGRAM_ADDRESS } from '@solana-program/token';
import { toBytes } from './bytes';

// ASCII bytes of "ProgramDerivedAddress", appended to the seeds before hashing
const PDA_MARKER = Uint8Array.from('ProgramDerivedAddress', char => char.charCodeAt(0));

/**
 * Derives a program address the same way `getProgramDerivedAddress` from `@solana/kit` does, but
 * synchronously and without `crypto.subtle.digest`, which Hermes doesn't provide. This keeps the SDK
 * from having to patch the app's global `crypto` object.
 */
export function findProgramAddress(seeds: Uint8Array[], programAddress: Address): Address {
  const addressEncoder = getAddressEncoder();
  const addressDecoder = getAddressDecoder();
  const programBytes = toBytes(addressEncoder.encode(programAddress));

  for (let bump = 255; bump >= 0; bump--) {
    const hash = sha256(Uint8Array.from([...concat(seeds), bump, ...programBytes, ...PDA_MARKER]));
    const candidate = addressDecoder.decode(hash);

    if (isOffCurveAddress(candidate)) {
      return candidate;
    }
  }

  throw new Error('Unable to find a viable program address');
}

/**
 * Address of the associated token account that `owner` holds for `mint` under `tokenProgram`.
 * Like spl-token's `getAssociatedTokenAddressSync`, the owner must be a wallet (on the ed25519 curve).
 */
export function findAssociatedTokenAddress({
  owner,
  mint,
  tokenProgram
}: {
  owner: Address;
  mint: Address;
  tokenProgram: Address;
}): Address {
  if (isOffCurveAddress(owner)) {
    throw new Error('Token account owner must be a wallet address');
  }

  const addressEncoder = getAddressEncoder();

  return findProgramAddress(
    [
      toBytes(addressEncoder.encode(owner)),
      toBytes(addressEncoder.encode(tokenProgram)),
      toBytes(addressEncoder.encode(mint))
    ],
    ASSOCIATED_TOKEN_PROGRAM_ADDRESS
  );
}

function concat(parts: Uint8Array[]) {
  return parts.flatMap(part => Array.from(part));
}
