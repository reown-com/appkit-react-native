import { Connection, Keypair, PublicKey } from '@solana/web3.js';
import {
  TOKEN_2022_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  TokenAccountNotFoundError,
  TokenInvalidAccountError,
  createTransferCheckedInstruction,
  getMintDecimals,
  getTokenAccountAmount
} from '../utils/splToken';

const ADDRESS = Keypair.fromSeed(new Uint8Array(32).fill(7)).publicKey;

function connectionReturning(info: { owner: PublicKey; data: Buffer } | null) {
  return { getAccountInfo: jest.fn(async () => info) } as unknown as Connection;
}

function mintWithExtensions(decimals: number, accountType = 1) {
  // Token-2022 layout: 82 bytes of base mint, padding up to 165, the account type byte, then TLV data
  const data = Buffer.alloc(200);
  data[44] = decimals;
  data[45] = 1;
  data[165] = accountType;

  return data;
}

describe('splToken', () => {
  it('reads the decimals of a Token-2022 mint with extensions', async () => {
    const connection = connectionReturning({
      owner: TOKEN_2022_PROGRAM_ID,
      data: mintWithExtensions(9)
    });

    await expect(getMintDecimals(connection, ADDRESS, TOKEN_2022_PROGRAM_ID)).resolves.toBe(9);
  });

  it('rejects extended data that is not a mint', async () => {
    const connection = connectionReturning({
      owner: TOKEN_2022_PROGRAM_ID,
      data: mintWithExtensions(9, 2)
    });

    await expect(getMintDecimals(connection, ADDRESS, TOKEN_2022_PROGRAM_ID)).rejects.toThrow(
      TokenInvalidAccountError
    );
  });

  it('rejects a token account owned by another program', async () => {
    const connection = connectionReturning({
      owner: TOKEN_2022_PROGRAM_ID,
      data: Buffer.alloc(165)
    });

    await expect(getTokenAccountAmount(connection, ADDRESS, TOKEN_PROGRAM_ID)).rejects.toThrow(
      TokenInvalidAccountError
    );
  });

  it('reports a missing token account', async () => {
    const connection = connectionReturning(null);

    await expect(getTokenAccountAmount(connection, ADDRESS, TOKEN_PROGRAM_ID)).rejects.toThrow(
      TokenAccountNotFoundError
    );
  });

  it('reads and writes u64 amounts above Number.MAX_SAFE_INTEGER', async () => {
    const amount = 2n ** 63n + 5n;
    const data = Buffer.alloc(165);
    data.writeBigUInt64LE(amount, 64);
    const connection = connectionReturning({ owner: TOKEN_PROGRAM_ID, data });

    await expect(getTokenAccountAmount(connection, ADDRESS, TOKEN_PROGRAM_ID)).resolves.toBe(
      amount
    );

    const instruction = createTransferCheckedInstruction(
      ADDRESS,
      ADDRESS,
      ADDRESS,
      ADDRESS,
      amount,
      6,
      TOKEN_PROGRAM_ID
    );
    expect(instruction.data.readBigUInt64LE(1)).toBe(amount);
  });
});
