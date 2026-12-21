/**
 * @jest-environment node
 */
// The node environment resolves the CommonJS builds of the Solana packages; the React Native
// export condition points at ESM builds that Jest can't load.
import bs58 from 'bs58';
import { Buffer } from 'buffer';
import {
  address as kitAddress,
  appendTransactionMessageInstructions,
  compileTransaction,
  createTransactionMessage,
  getTransactionDecoder,
  getTransactionEncoder,
  pipe,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
  type Blockhash
} from '@solana/kit';
import type { AppKitNetwork } from '@reown/appkit-common-react-native';
import { SolanaAdapter } from '../adapter';
import { toBytes } from '../utils/bytes';
import { findProgramAddress } from '../utils/findAssociatedTokenAddress';
import { getTransferSolInstruction } from '../utils/instructions';
import {
  ADDRESSES,
  BLOCKHASH,
  FakeLegacyTransaction,
  FakeVersionedTransaction,
  LAST_VALID_BLOCK_HEIGHT,
  concatBytes,
  createFakeConnector,
  createFakeWallet,
  decodeTransaction,
  describeInstruction,
  mintData,
  tokenAccountData,
  u32,
  u64,
  verifySenderSignature,
  type FakeRpc,
  type ResponseFormat,
  type WalletKind,
  startFakeRpc
} from '../__fixtures__/solanaRpc';

/**
 * Characterization tests for SolanaAdapter: they pin what the adapter sends to wallets and to the RPC,
 * without depending on the Solana client library it uses, so they must pass both before and after
 * replacing `@solana/web3.js` with `@solana/kit`.
 *
 * `signTransaction` is public and must keep accepting `@solana/web3.js` transactions; the fixtures'
 * `FakeLegacyTransaction` and `FakeVersionedTransaction` mimic the API of that library's classes.
 */

const CAIP_NETWORK_ID = 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp';

const createNetwork = (rpcUrl: string): AppKitNetwork =>
  ({
    id: '5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp',
    name: 'Solana',
    chainNamespace: 'solana',
    caipNetworkId: CAIP_NETWORK_ID,
    nativeCurrency: { name: 'Solana', symbol: 'SOL', decimals: 9 },
    rpcUrls: { default: { http: [rpcUrl] } }
  }) as AppKitNetwork;

const WALLET_KINDS: WalletKind[] = ['walletconnect', 'phantom'];
const RESPONSE_FORMATS: ResponseFormat[] = ['transaction', 'signature'];

const signer = { address: ADDRESSES.sender, isSigner: true, isWritable: true };
const writable = (address: string) => ({ address, isSigner: false, isWritable: true });
const readonly = (address: string) => ({ address, isSigner: false, isWritable: false });

const systemTransfer = (lamports: bigint) => ({
  programId: ADDRESSES.systemProgram,
  accounts: [signer, writable(ADDRESSES.recipient)],
  data: Array.from(concatBytes(u32(2), u64(lamports)))
});

const setComputeUnitPrice = (microLamports: bigint) => ({
  programId: ADDRESSES.computeBudgetProgram,
  accounts: [],
  data: Array.from(concatBytes([3], u64(microLamports)))
});

const setComputeUnitLimit = (units: number) => ({
  programId: ADDRESSES.computeBudgetProgram,
  accounts: [],
  data: Array.from(concatBytes([2], u32(units)))
});

const createInstructionData = {
  asymmetricMatch: (data: number[]) => data.length === 0 || (data.length === 1 && data[0] === 0),
  toAsymmetricMatcher: () => 'Create instruction data ([] or [0])'
};

const createAssociatedTokenAccount = ({
  ata,
  mint,
  tokenProgram
}: {
  ata: string;
  mint: string;
  tokenProgram: string;
}) => ({
  programId: ADDRESSES.associatedTokenProgram,
  accounts: [
    signer,
    writable(ata),
    readonly(ADDRESSES.recipient),
    readonly(mint),
    readonly(ADDRESSES.systemProgram),
    readonly(tokenProgram)
  ],
  // `Create` (not `CreateIdempotent`): empty data and the explicit discriminator [0] are the same
  // instruction for the Associated Token program
  data: createInstructionData
});

const transferChecked = ({
  source,
  mint,
  destination,
  tokenProgram,
  amount,
  decimals
}: {
  source: string;
  mint: string;
  destination: string;
  tokenProgram: string;
  amount: bigint;
  decimals: number;
}) => ({
  programId: tokenProgram,
  accounts: [writable(source), readonly(mint), writable(destination), signer],
  data: Array.from(concatBytes([12], u64(amount), [decimals]))
});

describe('SolanaAdapter', () => {
  let rpc: FakeRpc;
  let adapter: SolanaAdapter;

  const connect = (kind: WalletKind, responseFormat: ResponseFormat) => {
    const wallet = createFakeWallet(kind, responseFormat);
    adapter.init({ connector: createFakeConnector(kind, wallet) as any });

    return wallet;
  };

  beforeEach(async () => {
    rpc = await startFakeRpc();
    adapter = new SolanaAdapter();
  });

  afterEach(async () => {
    await rpc.stop();
  });

  describe('sendTransaction (SOL)', () => {
    describe.each(WALLET_KINDS)('with a %s wallet', kind => {
      it.each(RESPONSE_FORMATS)(
        'builds, signs and sends a transfer when the wallet replies with { %s }',
        async responseFormat => {
          const wallet = connect(kind, responseFormat);

          const signature = await adapter.sendTransaction({
            fromAddress: ADDRESSES.sender,
            toAddress: ADDRESSES.recipient,
            amount: 0.5,
            network: createNetwork(rpc.url)
          });

          // What the wallet was asked to sign
          expect(wallet.requests).toHaveLength(1);
          const [walletRequest] = wallet.requests;
          expect(walletRequest!.method).toBe('solana_signTransaction');
          expect(walletRequest!.chainId).toBe(CAIP_NETWORK_ID);
          expect(walletRequest!.params.pubkey).toBe(ADDRESSES.sender);

          const unsigned = decodeTransaction(walletRequest!.bytes);
          expect(unsigned.version).toBe('legacy');
          expect(unsigned.feePayer).toBe(ADDRESSES.sender);
          expect(unsigned.recentBlockhash).toBe(BLOCKHASH);
          expect(unsigned.signatures).toHaveLength(1);
          expect(unsigned.instructions.map(describeInstruction)).toEqual([
            systemTransfer(500_000_000n)
          ]);

          // What was sent to the network
          expect(rpc.sentTransactions).toHaveLength(1);
          const sent = decodeTransaction(rpc.sentTransactions[0]!);
          expect(Buffer.from(sent.messageBytes)).toEqual(Buffer.from(unsigned.messageBytes));
          expect(verifySenderSignature(sent)).toBe(true);
          expect(signature).toBe(bs58.encode(sent.signatures[0]!));

          const [sendCall] = rpc.callsTo('sendTransaction');
          expect(sendCall!.params[1]).toEqual(
            expect.objectContaining({ encoding: 'base64', preflightCommitment: 'confirmed' })
          );
          // Preflight runs: `skipPreflight` is either left out (RPC default) or false
          expect(sendCall!.params[1].skipPreflight ?? false).toBe(false);
        }
      );
    });

    it('rounds the amount down to whole lamports', async () => {
      const wallet = connect('walletconnect', 'transaction');

      await adapter.sendTransaction({
        fromAddress: ADDRESSES.sender,
        toAddress: ADDRESSES.recipient,
        amount: 0.1234567899,
        network: createNetwork(rpc.url)
      });

      const unsigned = decodeTransaction(wallet.requests[0]!.bytes);
      expect(unsigned.instructions.map(describeInstruction)).toEqual([
        systemTransfer(123_456_789n)
      ]);
    });

    it('uses rpcUrl over the network RPC URL', async () => {
      connect('walletconnect', 'transaction');

      await adapter.sendTransaction({
        fromAddress: ADDRESSES.sender,
        toAddress: ADDRESSES.recipient,
        amount: 1,
        rpcUrl: rpc.url,
        network: createNetwork('http://127.0.0.1:1')
      });

      expect(rpc.sentTransactions).toHaveLength(1);
    });

    it.each([
      ['no connector', {}, 'no active connector'],
      ['no network', { network: undefined }, 'network is undefined'],
      ['no sender', { fromAddress: '' }, 'fromAddress is undefined'],
      ['a zero amount', { amount: 0 }, 'amount must be greater than 0']
    ])('rejects when there is %s', async (scenario, overrides, message) => {
      if (scenario !== 'no connector') {
        connect('walletconnect', 'transaction');
      }

      await expect(
        adapter.sendTransaction({
          fromAddress: ADDRESSES.sender,
          toAddress: ADDRESSES.recipient,
          amount: 1,
          network: createNetwork(rpc.url),
          ...overrides
        })
      ).rejects.toThrow(`SolanaAdapter:sendTransaction - ${message}`);
      expect(rpc.sentTransactions).toHaveLength(0);
    });

    it('rejects when no RPC URL is available', async () => {
      connect('walletconnect', 'transaction');
      const network = { ...createNetwork(rpc.url), rpcUrls: { default: { http: [] } } };

      await expect(
        adapter.sendTransaction({
          fromAddress: ADDRESSES.sender,
          toAddress: ADDRESSES.recipient,
          amount: 1,
          network: network as unknown as AppKitNetwork
        })
      ).rejects.toThrow('no RPC URL available');
    });

    it("doesn't send anything when the user rejects signing", async () => {
      const wallet = connect('walletconnect', 'transaction');
      wallet.request.mockRejectedValueOnce(new Error('User rejected the request'));

      await expect(
        adapter.sendTransaction({
          fromAddress: ADDRESSES.sender,
          toAddress: ADDRESSES.recipient,
          amount: 1,
          network: createNetwork(rpc.url)
        })
      ).rejects.toThrow('User rejected the request');
      expect(rpc.sentTransactions).toHaveLength(0);
    });

    it("doesn't send a transaction the wallet returned unsigned", async () => {
      const wallet = connect('walletconnect', 'transaction');
      // The wallet echoes the transaction back without its signature
      wallet.request.mockImplementationOnce(async ({ params }) => ({
        transaction: params.transaction
      }));

      await expect(
        adapter.sendTransaction({
          fromAddress: ADDRESSES.sender,
          toAddress: ADDRESSES.recipient,
          amount: 1,
          network: createNetwork(rpc.url)
        })
      ).rejects.toThrow('SolanaAdapter:sendTransaction');
      expect(rpc.sentTransactions).toHaveLength(0);
    });
  });

  describe('sendTransaction when the connection drops on the way back from the wallet', () => {
    // iOS closes the app's connections while the wallet is open, so the first request after
    // coming back fails in fetch itself, with this message
    const connectionLost = () => new TypeError('fetch failed: The network connection was lost.');
    const realFetch = global.fetch;
    const isSend = (init?: RequestInit) => String(init?.body).includes('"sendTransaction"');

    afterEach(() => {
      global.fetch = realFetch;
    });

    /** Fails the first `count` sendTransaction requests. `reachesNetwork` lets them through first. */
    const dropSendRequests = ({
      count,
      reachesNetwork
    }: {
      count: number;
      reachesNetwork: boolean;
    }) => {
      let attempts = 0;
      global.fetch = jest.fn(async (input: any, init?: RequestInit) => {
        if (!isSend(init)) {
          return realFetch(input, init);
        }
        attempts += 1;
        if (attempts > count) {
          return realFetch(input, init);
        }
        if (reachesNetwork) {
          await realFetch(input, init);
        }
        throw connectionLost();
      }) as typeof fetch;

      return { attempts: () => attempts };
    };

    const send = () =>
      adapter.sendTransaction({
        fromAddress: ADDRESSES.sender,
        toAddress: ADDRESSES.recipient,
        amount: 0.5,
        network: createNetwork(rpc.url)
      });

    it('sends the signed transaction again and returns its signature', async () => {
      const wallet = connect('walletconnect', 'transaction');
      const sends = dropSendRequests({ count: 1, reachesNetwork: false });

      const signature = await send();

      expect(sends.attempts()).toBe(2);
      // Signed once, sent once
      expect(wallet.requests).toHaveLength(1);
      expect(rpc.sentTransactions).toHaveLength(1);
      const sent = decodeTransaction(rpc.sentTransactions[0]!);
      expect(verifySenderSignature(sent)).toBe(true);
      expect(signature).toBe(bs58.encode(sent.signatures[0]!));
    });

    it('returns the signature when the lost request had reached the network', async () => {
      connect('walletconnect', 'transaction');
      const sends = dropSendRequests({ count: 1, reachesNetwork: true });

      // The second request is answered "already processed"
      const signature = await send();

      expect(sends.attempts()).toBe(2);
      expect(rpc.sentTransactions).toHaveLength(1);
      expect(signature).toBe(
        bs58.encode(decodeTransaction(rpc.sentTransactions[0]!).signatures[0]!)
      );
    });

    it('fails when the network is still unreachable after sending again', async () => {
      connect('walletconnect', 'transaction');
      const sends = dropSendRequests({ count: 2, reachesNetwork: false });

      await expect(send()).rejects.toThrow(
        'SolanaAdapter:sendTransaction - fetch failed: The network connection was lost.'
      );
      expect(sends.attempts()).toBe(2);
      expect(rpc.sentTransactions).toHaveLength(0);
    });

    it("doesn't send again when the network answered with an error", async () => {
      connect('walletconnect', 'transaction');
      rpc.sendError = {
        code: -32002,
        message:
          'Transaction simulation failed: Attempt to debit an account but found no record of a prior credit.',
        data: {
          err: 'AccountNotFound',
          logs: [],
          accounts: null,
          unitsConsumed: 0,
          returnData: null
        }
      };

      await expect(send()).rejects.toThrow('SolanaAdapter:sendTransaction');
      expect(rpc.callsTo('sendTransaction')).toHaveLength(1);
    });
  });

  describe('sendTransaction (SPL tokens)', () => {
    const DECIMALS = 6;

    const PROGRAMS = [
      {
        name: 'Token',
        tokenProgram: ADDRESSES.tokenProgram,
        mint: ADDRESSES.mint,
        senderAta: ADDRESSES.senderAta,
        recipientAta: ADDRESSES.recipientAta
      },
      {
        name: 'Token-2022',
        tokenProgram: ADDRESSES.token2022Program,
        mint: ADDRESSES.mint2022,
        senderAta: ADDRESSES.senderAta2022,
        recipientAta: ADDRESSES.recipientAta2022
      }
    ];

    describe.each(PROGRAMS)('with a $name mint', program => {
      const addMint = () =>
        rpc.accounts.set(program.mint, { owner: program.tokenProgram, data: mintData(DECIMALS) });

      const addTokenAccount = (address: string, owner: string, amount: bigint) =>
        rpc.accounts.set(address, {
          owner: program.tokenProgram,
          data: tokenAccountData({ mint: program.mint, owner, amount })
        });

      const send = (amount = 1.5) =>
        adapter.sendTransaction({
          fromAddress: ADDRESSES.sender,
          toAddress: ADDRESSES.recipient,
          amount,
          tokenMint: program.mint,
          network: createNetwork(rpc.url)
        });

      it('transfers to an existing token account', async () => {
        const wallet = connect('walletconnect', 'transaction');
        addMint();
        addTokenAccount(program.senderAta, ADDRESSES.sender, 10_000_000n);
        addTokenAccount(program.recipientAta, ADDRESSES.recipient, 0n);

        await send();

        const unsigned = decodeTransaction(wallet.requests[0]!.bytes);
        expect(unsigned.feePayer).toBe(ADDRESSES.sender);
        expect(unsigned.recentBlockhash).toBe(BLOCKHASH);
        expect(unsigned.instructions.map(describeInstruction)).toEqual([
          transferChecked({
            source: program.senderAta,
            mint: program.mint,
            destination: program.recipientAta,
            tokenProgram: program.tokenProgram,
            amount: 1_500_000n,
            decimals: DECIMALS
          })
        ]);

        const sent = decodeTransaction(rpc.sentTransactions[0]!);
        expect(verifySenderSignature(sent)).toBe(true);
      });

      it("creates the recipient's token account when it doesn't exist", async () => {
        const wallet = connect('phantom', 'transaction');
        addMint();
        addTokenAccount(program.senderAta, ADDRESSES.sender, 10_000_000n);

        await send();

        const unsigned = decodeTransaction(wallet.requests[0]!.bytes);
        expect(unsigned.instructions.map(describeInstruction)).toEqual([
          setComputeUnitPrice(1_000_000n),
          setComputeUnitLimit(400_000),
          createAssociatedTokenAccount({
            ata: program.recipientAta,
            mint: program.mint,
            tokenProgram: program.tokenProgram
          }),
          transferChecked({
            source: program.senderAta,
            mint: program.mint,
            destination: program.recipientAta,
            tokenProgram: program.tokenProgram,
            amount: 1_500_000n,
            decimals: DECIMALS
          })
        ]);
        expect(rpc.sentTransactions).toHaveLength(1);
      });

      it('rejects when the sender has fewer tokens than the amount', async () => {
        connect('walletconnect', 'transaction');
        addMint();
        addTokenAccount(program.senderAta, ADDRESSES.sender, 1_000_000n);
        addTokenAccount(program.recipientAta, ADDRESSES.recipient, 0n);

        await expect(send()).rejects.toThrow('Insufficient token balance');
        expect(rpc.sentTransactions).toHaveLength(0);
      });

      it("rejects when the sender doesn't have a token account", async () => {
        connect('walletconnect', 'transaction');
        addMint();

        await expect(send()).rejects.toThrow('Sender does not have a token account for this mint');
        expect(rpc.sentTransactions).toHaveLength(0);
      });

      it("rejects when the recipient's token account isn't a valid token account", async () => {
        connect('walletconnect', 'transaction');
        addMint();
        addTokenAccount(program.senderAta, ADDRESSES.sender, 10_000_000n);
        rpc.accounts.set(program.recipientAta, {
          owner: ADDRESSES.systemProgram,
          data: new Uint8Array(165)
        });

        await expect(send()).rejects.toThrow('Account is not owned by the token program');
        expect(rpc.sentTransactions).toHaveLength(0);
      });
    });

    it('transfers a Token-2022 mint with extensions', async () => {
      const wallet = connect('walletconnect', 'transaction');
      // Base mint (82 bytes), padding up to 165, the account type byte (1 = mint), then TLV data
      const data = new Uint8Array(200);
      data.set(mintData(9));
      data[165] = 1;
      rpc.accounts.set(ADDRESSES.mint2022, { owner: ADDRESSES.token2022Program, data });
      rpc.accounts.set(ADDRESSES.senderAta2022, {
        owner: ADDRESSES.token2022Program,
        data: tokenAccountData({
          mint: ADDRESSES.mint2022,
          owner: ADDRESSES.sender,
          amount: 5_000_000_000n
        })
      });
      rpc.accounts.set(ADDRESSES.recipientAta2022, {
        owner: ADDRESSES.token2022Program,
        data: tokenAccountData({ mint: ADDRESSES.mint2022, owner: ADDRESSES.recipient, amount: 0n })
      });

      await adapter.sendTransaction({
        fromAddress: ADDRESSES.sender,
        toAddress: ADDRESSES.recipient,
        amount: 1.5,
        tokenMint: ADDRESSES.mint2022,
        network: createNetwork(rpc.url)
      });

      const unsigned = decodeTransaction(wallet.requests[0]!.bytes);
      expect(unsigned.instructions.map(describeInstruction)).toEqual([
        transferChecked({
          source: ADDRESSES.senderAta2022,
          mint: ADDRESSES.mint2022,
          destination: ADDRESSES.recipientAta2022,
          tokenProgram: ADDRESSES.token2022Program,
          amount: 1_500_000_000n,
          decimals: 9
        })
      ]);
    });

    it('rejects a recipient that cannot own a token account', async () => {
      connect('walletconnect', 'transaction');
      rpc.accounts.set(ADDRESSES.mint, { owner: ADDRESSES.tokenProgram, data: mintData(6) });
      // A program address has no private key, so it can't own an associated token account
      const offCurveRecipient = findProgramAddress(
        [Uint8Array.from('not-a-wallet', char => char.charCodeAt(0))],
        kitAddress(ADDRESSES.tokenProgram)
      );

      await expect(
        adapter.sendTransaction({
          fromAddress: ADDRESSES.sender,
          toAddress: offCurveRecipient,
          amount: 1,
          tokenMint: ADDRESSES.mint,
          network: createNetwork(rpc.url)
        })
      ).rejects.toThrow('Token account owner must be a wallet address');
      expect(rpc.callsTo('getLatestBlockhash')).toHaveLength(0);
      expect(rpc.sentTransactions).toHaveLength(0);
    });

    it("rejects when the mint doesn't exist", async () => {
      connect('walletconnect', 'transaction');

      await expect(
        adapter.sendTransaction({
          fromAddress: ADDRESSES.sender,
          toAddress: ADDRESSES.recipient,
          amount: 1,
          tokenMint: ADDRESSES.mint,
          network: createNetwork(rpc.url)
        })
      ).rejects.toThrow('Mint account not found');
    });

    it('rejects when the mint is not owned by a token program', async () => {
      connect('walletconnect', 'transaction');
      rpc.accounts.set(ADDRESSES.mint, { owner: ADDRESSES.systemProgram, data: mintData(6) });

      await expect(
        adapter.sendTransaction({
          fromAddress: ADDRESSES.sender,
          toAddress: ADDRESSES.recipient,
          amount: 1,
          tokenMint: ADDRESSES.mint,
          network: createNetwork(rpc.url)
        })
      ).rejects.toThrow('Unknown mint owner program');
    });
  });

  // Unsigned 1,000-lamport transfer from the sender, compiled with @solana/kit
  const compiledTransfer = (version: 'legacy' | 0) =>
    compileTransaction(
      pipe(
        createTransactionMessage({ version }),
        m => setTransactionMessageFeePayer(kitAddress(ADDRESSES.sender), m),
        m =>
          setTransactionMessageLifetimeUsingBlockhash(
            {
              blockhash: BLOCKHASH as Blockhash,
              lastValidBlockHeight: BigInt(LAST_VALID_BLOCK_HEIGHT)
            },
            m
          ),
        m =>
          appendTransactionMessageInstructions(
            [
              getTransferSolInstruction({
                source: kitAddress(ADDRESSES.sender),
                destination: kitAddress(ADDRESSES.recipient),
                amount: 1_000n
              })
            ],
            m
          )
      )
    );

  // Wire bytes of the same transfer
  const transferBytes = (version: 'legacy' | 0) =>
    toBytes(getTransactionEncoder().encode(compiledTransfer(version)));

  // Public API: apps can call `signTransaction` with @solana/web3.js objects and get the same kind back.
  describe('signTransaction with @solana/web3.js-style transactions', () => {
    const legacyTransaction = () => new FakeLegacyTransaction(transferBytes('legacy'));
    const versionedTransaction = () => new FakeVersionedTransaction(transferBytes(0));

    describe.each(WALLET_KINDS)('with a %s wallet', kind => {
      it('returns a signed Transaction', async () => {
        const wallet = connect(kind, 'transaction');
        const transaction = legacyTransaction();

        const signed = await adapter.signTransaction(transaction, createNetwork(rpc.url));

        expect(signed).toBeInstanceOf(FakeLegacyTransaction);
        expect(wallet.requests[0]!.params.pubkey).toBe(ADDRESSES.sender);
        expect(Buffer.from(wallet.requests[0]!.bytes)).toEqual(
          Buffer.from(transaction.serialize())
        );
        expect(verifySenderSignature(decodeTransaction(signed.serialize()))).toBe(true);
      });

      it('returns a signed VersionedTransaction', async () => {
        const wallet = connect(kind, 'transaction');

        const signed = await adapter.signTransaction(
          versionedTransaction(),
          createNetwork(rpc.url)
        );

        expect(signed).toBeInstanceOf(FakeVersionedTransaction);
        expect(decodeTransaction(wallet.requests[0]!.bytes).version).toBe(0);
        expect(verifySenderSignature(decodeTransaction(signed.serialize()))).toBe(true);
      });
    });

    it('adds the signature to the same Transaction when the wallet replies with { signature }', async () => {
      connect('walletconnect', 'signature');
      const transaction = legacyTransaction();

      const signed = await adapter.signTransaction(transaction, createNetwork(rpc.url));

      expect(signed).toBe(transaction);
      expect(verifySenderSignature(decodeTransaction(signed.serialize()))).toBe(true);
    });

    it('accepts a base64 reply with line breaks or the URL-safe alphabet', async () => {
      const wallet = connect('walletconnect', 'transaction');
      const sign = wallet.request.getMockImplementation()!;
      wallet.request.mockImplementationOnce(async (...args) => {
        const reply = await sign(...args);
        const wrapped = reply
          .transaction!.replace(/\+/g, '-')
          .replace(/\//g, '_')
          .replace(/(.{76})/g, '$1\n');

        return { transaction: wrapped };
      });

      const signed = await adapter.signTransaction(legacyTransaction(), createNetwork(rpc.url));

      expect(verifySenderSignature(decodeTransaction(signed.serialize()))).toBe(true);
    });

    it('rejects when the wallet reply has neither a transaction nor a signature', async () => {
      const wallet = connect('walletconnect', 'transaction');
      wallet.request.mockResolvedValueOnce({});

      await expect(
        adapter.signTransaction(legacyTransaction(), createNetwork(rpc.url))
      ).rejects.toThrow('SolanaAdapter:signTransaction - invalid response format');
    });

    it('rejects without a network', async () => {
      connect('walletconnect', 'transaction');

      await expect(adapter.signTransaction(legacyTransaction())).rejects.toThrow(
        'SolanaAdapter:signTransaction - network is undefined'
      );
    });
  });

  describe('signTransaction with other transaction kinds', () => {
    describe.each(RESPONSE_FORMATS)('when the wallet replies with { %s }', responseFormat => {
      it.each(WALLET_KINDS)('signs a @solana/kit transaction (%s)', async kind => {
        connect(kind, responseFormat);
        const transaction = getTransactionDecoder().decode(transferBytes(0));

        const signed = await adapter.signTransaction(transaction, createNetwork(rpc.url));

        expect(signed.messageBytes).toEqual(transaction.messageBytes);
        const bytes = toBytes(getTransactionEncoder().encode(signed));
        expect(verifySenderSignature(decodeTransaction(bytes))).toBe(true);
      });

      it.each(WALLET_KINDS)(
        'keeps the lifetime of a compiled @solana/kit transaction (%s)',
        async kind => {
          connect(kind, responseFormat);
          const transaction = compiledTransfer(0);

          const signed = await adapter.signTransaction(transaction, createNetwork(rpc.url));

          expect(signed.lifetimeConstraint).toEqual(transaction.lifetimeConstraint);
          expect(signed.signatures[kitAddress(ADDRESSES.sender)]).toBeTruthy();
        }
      );

      it.each(WALLET_KINDS)('signs wire-format bytes (%s)', async kind => {
        connect(kind, responseFormat);

        const signed = await adapter.signTransaction(
          transferBytes('legacy'),
          createNetwork(rpc.url)
        );

        expect(signed).toBeInstanceOf(Uint8Array);
        expect(verifySenderSignature(decodeTransaction(signed))).toBe(true);
      });
    });
  });

  // Solflare uses the same deeplink protocol as Phantom: base58, not base64
  it('sends and reads base58 transactions with a Solflare wallet', async () => {
    const wallet = createFakeWallet('phantom', 'transaction');
    adapter.init({
      connector: { ...createFakeConnector('phantom', wallet), type: 'solflare' } as any
    });
    const transaction = new FakeLegacyTransaction(transferBytes('legacy'));

    const signed = await adapter.signTransaction(transaction, createNetwork(rpc.url));

    expect(wallet.requests[0]!.params.transaction).toBe(bs58.encode(transaction.serialize()));
    expect(verifySenderSignature(decodeTransaction(signed.serialize()))).toBe(true);
  });

  describe('signMessage', () => {
    it('asks the wallet to sign the UTF-8 bytes of the message on the given chain', async () => {
      const signature = bs58.encode(new Uint8Array(64).fill(7));
      const wallet = connect('walletconnect', 'transaction');
      wallet.request.mockResolvedValueOnce({ signature });
      const message = 'Sign in to AppKit ✓ ñ';

      const result = await adapter.signMessage(
        ADDRESSES.sender,
        message,
        '5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp'
      );

      expect(result).toBe(signature);
      const [{ method, params }, chainId] = wallet.request.mock.calls[0]!;
      expect(method).toBe('solana_signMessage');
      expect(params.pubkey).toBe(ADDRESSES.sender);
      expect(Buffer.from(bs58.decode(params.message)).toString('utf8')).toBe(message);
      expect(chainId).toBe(CAIP_NETWORK_ID);
    });
  });
});
