import { Connection, Keypair, PublicKey, type TransactionInstruction } from '@solana/web3.js';
import { createSPLTokenTransaction } from '../utils/createSPLTokenTransaction';

// Expected addresses and instruction bytes were produced with @solana/spl-token 0.4.13,
// so these tests pin the transaction this helper built while it depended on that package.
const TOKEN_PROGRAM_ID = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';
const TOKEN_2022_PROGRAM_ID = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb';
const ASSOCIATED_TOKEN_PROGRAM_ID = 'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL';
const SYSTEM_PROGRAM_ID = '11111111111111111111111111111111';
const COMPUTE_BUDGET_PROGRAM_ID = 'ComputeBudget111111111111111111111111111111';

const keyFromSeed = (seed: number) => Keypair.fromSeed(new Uint8Array(32).fill(seed)).publicKey;

const FROM = keyFromSeed(1);
const TO = keyFromSeed(2);
const MINT = keyFromSeed(3);
const MINT_2022 = keyFromSeed(4);
// A program address, which has no private key and so cannot own an associated token account.
const OFF_CURVE_OWNER = PublicKey.findProgramAddressSync(
  [Buffer.from('not-a-wallet')],
  new PublicKey(TOKEN_PROGRAM_ID)
)[0];

const ATA = {
  token: {
    from: 'JAYwnTWS9z44Bv3N3otEHihbKfMLzTwwskqhWc9n5qii',
    to: '13KoHDCDXebtaN59JpGpQCmhsk8u7qk9H9FFSCMyynLh'
  },
  token2022: {
    from: '4G1qyjFNmH2nMKR2WU8BP3C38ZmLjGqFNVZFgHEcwHfk',
    to: 'J5WtxF2HWcvdAsFCPrzz6JnTk6994zqC8NDgBc4uEaHF'
  }
};

const BLOCKHASH = 'EETubP5AKHgjPAhzPAFcb8BAY1hMH639CWCFTqi3hq1k';

interface AccountInfoStub {
  owner: PublicKey;
  data: Buffer;
}

function mintData(decimals: number) {
  const data = Buffer.alloc(82);
  data[44] = decimals;
  data[45] = 1; // isInitialized

  return data;
}

function tokenAccountData(mint: PublicKey, owner: PublicKey, amount: bigint) {
  const data = Buffer.alloc(165);
  mint.toBuffer().copy(data, 0);
  owner.toBuffer().copy(data, 32);
  data.writeBigUInt64LE(amount, 64);
  data[108] = 1; // AccountState.Initialized

  return data;
}

function createConnection(accounts: Record<string, AccountInfoStub>) {
  const connection = {
    getAccountInfo: jest.fn(async (address: PublicKey) => accounts[address.toBase58()] ?? null),
    getLatestBlockhash: jest.fn(async () => ({ blockhash: BLOCKHASH, lastValidBlockHeight: 100 }))
  };

  return connection as unknown as Connection & typeof connection;
}

function describeInstruction(instruction: TransactionInstruction) {
  return {
    programId: instruction.programId.toBase58(),
    keys: instruction.keys.map(key => [key.pubkey.toBase58(), key.isSigner, key.isWritable]),
    data: instruction.data.toString('hex')
  };
}

function setup({
  programId = TOKEN_PROGRAM_ID,
  decimals = 6,
  senderBalance = 5_000_000n,
  recipientHasAccount = true
}: {
  programId?: string;
  decimals?: number;
  senderBalance?: bigint | null;
  recipientHasAccount?: boolean;
} = {}) {
  const program = new PublicKey(programId);
  const mint = programId === TOKEN_2022_PROGRAM_ID ? MINT_2022 : MINT;
  const atas = programId === TOKEN_2022_PROGRAM_ID ? ATA.token2022 : ATA.token;
  const accounts: Record<string, AccountInfoStub> = {
    [mint.toBase58()]: { owner: program, data: mintData(decimals) }
  };

  if (senderBalance !== null) {
    accounts[atas.from] = { owner: program, data: tokenAccountData(mint, FROM, senderBalance) };
  }

  if (recipientHasAccount) {
    accounts[atas.to] = { owner: program, data: tokenAccountData(mint, TO, 0n) };
  }

  return { connection: createConnection(accounts), mint, atas };
}

describe('createSPLTokenTransaction', () => {
  it('builds a TransferChecked between the associated token accounts', async () => {
    const { connection, atas } = setup();

    const transaction = await createSPLTokenTransaction({
      connection,
      fromAddress: FROM.toBase58(),
      toAddress: TO.toBase58(),
      amount: 1.5,
      tokenMint: MINT.toBase58()
    });

    expect(transaction.feePayer?.toBase58()).toBe(FROM.toBase58());
    expect(transaction.recentBlockhash).toBe(BLOCKHASH);
    expect(transaction.lastValidBlockHeight).toBe(100);
    expect(transaction.instructions.map(describeInstruction)).toEqual([
      {
        programId: TOKEN_PROGRAM_ID,
        keys: [
          [atas.from, false, true],
          [MINT.toBase58(), false, false],
          [atas.to, false, true],
          [FROM.toBase58(), true, false]
        ],
        // TransferChecked (12), amount 1_500_000 as u64 LE, decimals 6
        data: '0c60e316000000000006'
      }
    ]);
  });

  it('creates the recipient token account first when it does not exist yet', async () => {
    const { connection, atas } = setup({
      programId: TOKEN_2022_PROGRAM_ID,
      decimals: 9,
      recipientHasAccount: false
    });

    const transaction = await createSPLTokenTransaction({
      connection,
      fromAddress: FROM.toBase58(),
      toAddress: TO.toBase58(),
      amount: 0.002,
      tokenMint: MINT_2022.toBase58()
    });

    expect(transaction.instructions.map(describeInstruction)).toEqual([
      {
        programId: COMPUTE_BUDGET_PROGRAM_ID,
        keys: [],
        // SetComputeUnitPrice, 1_000_000 micro-lamports
        data: '0340420f0000000000'
      },
      {
        programId: COMPUTE_BUDGET_PROGRAM_ID,
        keys: [],
        // SetComputeUnitLimit, 400_000 units
        data: '02801a0600'
      },
      {
        programId: ASSOCIATED_TOKEN_PROGRAM_ID,
        keys: [
          [FROM.toBase58(), true, true],
          [atas.to, false, true],
          [TO.toBase58(), false, false],
          [MINT_2022.toBase58(), false, false],
          [SYSTEM_PROGRAM_ID, false, false],
          [TOKEN_2022_PROGRAM_ID, false, false]
        ],
        data: ''
      },
      {
        programId: TOKEN_2022_PROGRAM_ID,
        keys: [
          [atas.from, false, true],
          [MINT_2022.toBase58(), false, false],
          [atas.to, false, true],
          [FROM.toBase58(), true, false]
        ],
        // TransferChecked (12), amount 2_000_000 as u64 LE, decimals 9
        data: '0c80841e000000000009'
      }
    ]);
  });

  it('rejects an amount that is not positive', async () => {
    const { connection } = setup();

    await expect(
      createSPLTokenTransaction({
        connection,
        fromAddress: FROM.toBase58(),
        toAddress: TO.toBase58(),
        amount: 0,
        tokenMint: MINT.toBase58()
      })
    ).rejects.toThrow('Amount must be greater than 0');
  });

  it('fails when the mint account does not exist', async () => {
    const connection = createConnection({});

    await expect(
      createSPLTokenTransaction({
        connection,
        fromAddress: FROM.toBase58(),
        toAddress: TO.toBase58(),
        amount: 1,
        tokenMint: MINT.toBase58()
      })
    ).rejects.toThrow('Failed to create SPL token transaction: Mint account not found');
  });

  it('fails when the mint is not owned by a token program', async () => {
    const connection = createConnection({
      [MINT.toBase58()]: { owner: new PublicKey(SYSTEM_PROGRAM_ID), data: mintData(6) }
    });

    await expect(
      createSPLTokenTransaction({
        connection,
        fromAddress: FROM.toBase58(),
        toAddress: TO.toBase58(),
        amount: 1,
        tokenMint: MINT.toBase58()
      })
    ).rejects.toThrow('Failed to create SPL token transaction: Unknown mint owner program');
  });

  it('fails when the sender has no token account for the mint', async () => {
    const { connection } = setup({ senderBalance: null });

    await expect(
      createSPLTokenTransaction({
        connection,
        fromAddress: FROM.toBase58(),
        toAddress: TO.toBase58(),
        amount: 1,
        tokenMint: MINT.toBase58()
      })
    ).rejects.toThrow(
      'Failed to create SPL token transaction: Sender does not have a token account for this mint'
    );
  });

  it('fails when the sender balance is lower than the amount', async () => {
    const { connection } = setup({ senderBalance: 999_999n });

    await expect(
      createSPLTokenTransaction({
        connection,
        fromAddress: FROM.toBase58(),
        toAddress: TO.toBase58(),
        amount: 1,
        tokenMint: MINT.toBase58()
      })
    ).rejects.toThrow('Failed to create SPL token transaction: Insufficient token balance');
  });

  it('fails when the recipient address cannot own a token account', async () => {
    const { connection } = setup();

    await expect(
      createSPLTokenTransaction({
        connection,
        fromAddress: FROM.toBase58(),
        toAddress: OFF_CURVE_OWNER.toBase58(),
        amount: 1,
        tokenMint: MINT.toBase58()
      })
    ).rejects.toThrow('Failed to create SPL token transaction');
    expect(connection.getLatestBlockhash).not.toHaveBeenCalled();
  });
});
