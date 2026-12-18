/**
 * @jest-environment node
 */
import { address, type Address, type MaybeEncodedAccount } from '@solana/kit';
import { TOKEN_PROGRAM_ADDRESS, getTransferCheckedInstruction } from '../utils/instructions';
import {
  TOKEN_2022_PROGRAM_ADDRESS,
  TokenAccountNotFoundError,
  TokenInvalidAccountError,
  readMintDecimals,
  readTokenAccountAmount
} from '../utils/splToken';
import { toBytes } from '../utils/bytes';
import { ADDRESSES, u64 } from '../__fixtures__/solanaRpc';

const ACCOUNT = address(ADDRESSES.senderAta);

function account(programAddress: Address, data: Uint8Array): MaybeEncodedAccount {
  return {
    exists: true,
    address: ACCOUNT,
    programAddress,
    data,
    executable: false,
    lamports: 0n as any,
    space: BigInt(data.length)
  } as MaybeEncodedAccount;
}

const missingAccount = { exists: false, address: ACCOUNT } as MaybeEncodedAccount;

function mintWithExtensions(decimals: number, accountType = 1) {
  // Token-2022 layout: 82 bytes of base mint, padding up to 165, the account type byte, then TLV data
  const data = new Uint8Array(200);
  data[44] = decimals;
  data[45] = 1;
  data[165] = accountType;

  return data;
}

describe('splToken', () => {
  it('reads the decimals of a Token-2022 mint with extensions', () => {
    expect(
      readMintDecimals(
        account(TOKEN_2022_PROGRAM_ADDRESS, mintWithExtensions(9)),
        TOKEN_2022_PROGRAM_ADDRESS
      )
    ).toBe(9);
  });

  it('rejects extended data that is not a mint', () => {
    expect(() =>
      readMintDecimals(
        account(TOKEN_2022_PROGRAM_ADDRESS, mintWithExtensions(9, 2)),
        TOKEN_2022_PROGRAM_ADDRESS
      )
    ).toThrow(TokenInvalidAccountError);
  });

  it('rejects mint data that is too small', () => {
    expect(() =>
      readMintDecimals(account(TOKEN_PROGRAM_ADDRESS, new Uint8Array(81)), TOKEN_PROGRAM_ADDRESS)
    ).toThrow(TokenInvalidAccountError);
  });

  it('rejects a token account owned by another program', () => {
    expect(() =>
      readTokenAccountAmount(
        account(TOKEN_2022_PROGRAM_ADDRESS, new Uint8Array(165)),
        TOKEN_PROGRAM_ADDRESS
      )
    ).toThrow(TokenInvalidAccountError);
  });

  it('reports a missing token account', () => {
    expect(() => readTokenAccountAmount(missingAccount, TOKEN_PROGRAM_ADDRESS)).toThrow(
      TokenAccountNotFoundError
    );
  });

  it('reads and writes u64 amounts above Number.MAX_SAFE_INTEGER', () => {
    const amount = 2n ** 63n + 5n;
    const data = new Uint8Array(165);
    data.set(u64(amount), 64);

    expect(
      readTokenAccountAmount(account(TOKEN_PROGRAM_ADDRESS, data), TOKEN_PROGRAM_ADDRESS)
    ).toBe(amount);

    const instruction = getTransferCheckedInstruction({
      source: ACCOUNT,
      mint: ACCOUNT,
      destination: ACCOUNT,
      authority: ACCOUNT,
      amount,
      decimals: 6,
      tokenProgram: TOKEN_PROGRAM_ADDRESS
    });
    expect(Array.from(toBytes(instruction.data!).slice(1, 9))).toEqual(Array.from(u64(amount)));
  });
});
