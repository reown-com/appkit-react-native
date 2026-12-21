import http from 'http';
import type { AddressInfo } from 'net';
import nacl from 'tweetnacl';
import bs58 from 'bs58';
import { Buffer } from 'buffer';

/**
 * Test helpers for SolanaAdapter that don't depend on the Solana client library the adapter uses
 * (it moved from `@solana/web3.js` to `@solana/kit`), so they guard behavior across library changes.
 *
 * - `startFakeRpc` is a real HTTP JSON-RPC server, so it works with any client and transport.
 * - `decodeTransaction` reads the wire format directly, so assertions are about what the
 *   transaction does (instructions, accounts, flags, data) and not about how a library lays it out.
 * - `createFakeWallet` signs with a real ed25519 key, so the signatures can be verified.
 */

// Fixed keys and addresses. The ATAs were derived once with `getAssociatedTokenAddressSync` and are
// kept as literals so the tests don't need a Solana library to compute them.
const senderKeyPair = nacl.sign.keyPair.fromSeed(new Uint8Array(32).fill(1));

export const ADDRESSES = {
  sender: 'AKnL4NNf3DGWZJS6cPknBuEGnVsV4A4m5tgebLHaRSZ9',
  recipient: '9hSR6S7WPtxmTojgo6GG3k4yDPecgJY292j7xrsUGWBu',
  mint: 'US517G5965aydkZ46HS38QLi7UQiSojurfbQfKCELFx',
  mint2022: 'YMN9Qj5jPNp7j14VPcML1B6xGgcPWVZUGLFU3Mnyfaf',
  senderAta: '4rmkjv3AhxparyZcPGWH4PwqWTkJqwjMSCtjtHt2jNen',
  recipientAta: 'HudJi737ucmj1njpzupak5YwF3kMYHTmSHUT63TFg7SQ',
  senderAta2022: '6yMKcQ2GAsuBqYU1cpZNizQmr86XQuvL7Ws1uZh2AgYe',
  recipientAta2022: '6MPkURrjpAMouUzcctKo7fLX8BYosJdJLHej9eAxVkc4',
  systemProgram: '11111111111111111111111111111111',
  computeBudgetProgram: 'ComputeBudget111111111111111111111111111111',
  tokenProgram: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
  token2022Program: 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb',
  associatedTokenProgram: 'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL'
} as const;

export const BLOCKHASH = bs58.encode(new Uint8Array(32).fill(9));
export const LAST_VALID_BLOCK_HEIGHT = 1000;

// --- Little-endian encoders for instruction data and account layouts ---

export function u32(value: number) {
  const bytes = Buffer.alloc(4);
  bytes.writeUInt32LE(value);

  return Uint8Array.from(bytes);
}

export function u64(value: bigint | number) {
  const bytes = Buffer.alloc(8);
  bytes.writeBigUInt64LE(BigInt(value));

  return Uint8Array.from(bytes);
}

export function concatBytes(...parts: (Uint8Array | number[])[]) {
  return Uint8Array.from(parts.flatMap(part => Array.from(part)));
}

/** SPL mint layout (82 bytes), shared by the Token and Token-2022 programs. */
export function mintData(decimals: number) {
  const data = new Uint8Array(82);
  data.set(u64(1_000_000_000_000n), 36); // supply
  data[44] = decimals;
  data[45] = 1; // isInitialized

  return data;
}

/** SPL token account layout (165 bytes), shared by the Token and Token-2022 programs. */
export function tokenAccountData({
  mint,
  owner,
  amount
}: {
  mint: string;
  owner: string;
  amount: bigint;
}) {
  const data = new Uint8Array(165);
  data.set(bs58.decode(mint), 0);
  data.set(bs58.decode(owner), 32);
  data.set(u64(amount), 64);
  data[108] = 1; // state: initialized

  return data;
}

// --- Fake JSON-RPC server ---

export interface FakeAccount {
  owner: string;
  data: Uint8Array;
  lamports?: number;
}

export interface RpcCall {
  method: string;
  params: any[];
}

export interface FakeRpc {
  url: string;
  accounts: Map<string, FakeAccount>;
  calls: RpcCall[];
  /** Raw bytes of every transaction received by `sendTransaction`. */
  sentTransactions: Uint8Array[];
  /** When set, `sendTransaction` answers with this JSON-RPC error instead of sending. */
  sendError?: { code: number; message: string; data?: unknown };
  callsTo(method: string): RpcCall[];
  stop(): Promise<void>;
}

function toRpcAccount(account: FakeAccount | undefined) {
  if (!account) {
    return null;
  }

  return {
    data: [Buffer.from(account.data).toString('base64'), 'base64'],
    executable: false,
    lamports: account.lamports ?? 2_039_280,
    owner: account.owner,
    rentEpoch: 0,
    space: account.data.length
  };
}

class RpcError extends Error {
  constructor(
    readonly code: number,
    message: string,
    readonly data?: unknown
  ) {
    super(message);
  }
}

// Like a Solana RPC node's answer to a transaction that fails its simulation
const preflightFailure = (err: unknown) =>
  new RpcError(-32002, 'Transaction simulation failed', {
    err,
    logs: [],
    accounts: null,
    unitsConsumed: 0,
    returnData: null
  });

export async function startFakeRpc(): Promise<FakeRpc> {
  const accounts = new Map<string, FakeAccount>();
  const calls: RpcCall[] = [];
  const sentTransactions: Uint8Array[] = [];
  let fakeRpc: FakeRpc;
  const context = { slot: 1, apiVersion: '2.2.0' };

  const handle = ({ method, params = [] }: RpcCall) => {
    calls.push({ method, params });

    switch (method) {
      case 'getLatestBlockhash':
        return {
          context,
          value: { blockhash: BLOCKHASH, lastValidBlockHeight: LAST_VALID_BLOCK_HEIGHT }
        };
      case 'getAccountInfo':
        return { context, value: toRpcAccount(accounts.get(params[0])) };
      case 'getMultipleAccounts':
        return {
          context,
          value: (params[0] as string[]).map(address => toRpcAccount(accounts.get(address)))
        };
      case 'sendTransaction': {
        const encoding = params[1]?.encoding ?? 'base58';
        const bytes =
          encoding === 'base64'
            ? Uint8Array.from(Buffer.from(params[0], 'base64'))
            : bs58.decode(params[0]);
        const { sendError } = fakeRpc;
        if (sendError) {
          throw new RpcError(sendError.code, sendError.message, sendError.data);
        }
        // Like the network, a transaction is only run once
        const key = Buffer.from(bytes).toString('base64');
        if (sentTransactions.some(sent => Buffer.from(sent).toString('base64') === key)) {
          throw preflightFailure('AlreadyProcessed');
        }
        sentTransactions.push(bytes);

        return bs58.encode(decodeTransaction(bytes).signatures[0]!);
      }
      default:
        throw new Error(`FakeRpc: unsupported method ${method}`);
    }
  };

  const respond = (request: any) => {
    try {
      return { jsonrpc: '2.0', id: request.id, result: handle(request) };
    } catch (error) {
      if (error instanceof RpcError) {
        return {
          jsonrpc: '2.0',
          id: request.id,
          error: { code: error.code, message: error.message, data: error.data }
        };
      }

      return {
        jsonrpc: '2.0',
        id: request.id,
        error: { code: -32601, message: (error as Error).message }
      };
    }
  };

  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', chunk => {
      body += chunk;
    });
    req.on('end', () => {
      const payload = JSON.parse(body);
      const result = Array.isArray(payload) ? payload.map(respond) : respond(payload);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(result));
    });
  });

  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;

  fakeRpc = {
    url: `http://127.0.0.1:${port}`,
    accounts,
    calls,
    sentTransactions,
    callsTo: method => calls.filter(call => call.method === method),
    stop: () =>
      new Promise<void>(resolve => {
        server.closeAllConnections();
        server.close(() => resolve());
      })
  };

  return fakeRpc;
}

// --- Wire-format decoder ---

/* eslint-disable no-bitwise -- the wire format packs lengths and flags into bits */

export interface DecodedAccount {
  address: string;
  isSigner: boolean;
  isWritable: boolean;
}

export interface DecodedInstruction {
  programId: string;
  accounts: DecodedAccount[];
  data: Uint8Array;
}

export interface DecodedTransaction {
  version: 'legacy' | number;
  signatures: Uint8Array[];
  messageBytes: Uint8Array;
  feePayer: string;
  recentBlockhash: string;
  accountKeys: DecodedAccount[];
  instructions: DecodedInstruction[];
}

function readShortVec(bytes: Uint8Array, offset: number): [value: number, next: number] {
  let value = 0;
  let shift = 0;
  let position = offset;

  for (;;) {
    const byte = bytes[position++]!;
    value |= (byte & 0x7f) << shift;
    if ((byte & 0x80) === 0) {
      return [value, position];
    }
    shift += 7;
  }
}

/** Decodes a serialized transaction (signatures + message), legacy or v0 without lookup tables. */
export function decodeTransaction(bytes: Uint8Array): DecodedTransaction {
  let [signatureCount, offset] = readShortVec(bytes, 0);
  const signatures: Uint8Array[] = [];
  for (let i = 0; i < signatureCount; i++) {
    signatures.push(bytes.slice(offset, offset + 64));
    offset += 64;
  }

  const messageBytes = bytes.slice(offset);
  let cursor = 0;
  let version: DecodedTransaction['version'] = 'legacy';
  if (messageBytes[0]! & 0x80) {
    version = messageBytes[0]! & 0x7f;
    cursor++;
  }

  const requiredSignatures = messageBytes[cursor++]!;
  const readonlySigned = messageBytes[cursor++]!;
  const readonlyUnsigned = messageBytes[cursor++]!;

  let keyCount: number;
  [keyCount, cursor] = readShortVec(messageBytes, cursor);
  const accountKeys: DecodedAccount[] = [];
  for (let i = 0; i < keyCount; i++) {
    const isSigner = i < requiredSignatures;
    accountKeys.push({
      address: bs58.encode(messageBytes.slice(cursor, cursor + 32)),
      isSigner,
      isWritable: isSigner
        ? i < requiredSignatures - readonlySigned
        : i < keyCount - readonlyUnsigned
    });
    cursor += 32;
  }

  const recentBlockhash = bs58.encode(messageBytes.slice(cursor, cursor + 32));
  cursor += 32;

  let instructionCount: number;
  [instructionCount, cursor] = readShortVec(messageBytes, cursor);
  const instructions: DecodedInstruction[] = [];
  for (let i = 0; i < instructionCount; i++) {
    const programId = accountKeys[messageBytes[cursor++]!]!.address;
    let accountCount: number;
    [accountCount, cursor] = readShortVec(messageBytes, cursor);
    const accounts = Array.from(messageBytes.slice(cursor, cursor + accountCount)).map(
      index => accountKeys[index]!
    );
    cursor += accountCount;
    let dataLength: number;
    [dataLength, cursor] = readShortVec(messageBytes, cursor);
    const data = messageBytes.slice(cursor, cursor + dataLength);
    cursor += dataLength;
    instructions.push({ programId, accounts, data });
  }

  if (version !== 'legacy') {
    const [lookupCount] = readShortVec(messageBytes, cursor);
    if (lookupCount !== 0) {
      throw new Error('decodeTransaction: address lookup tables are not supported');
    }
  }

  return {
    version,
    signatures,
    messageBytes,
    feePayer: accountKeys[0]!.address,
    recentBlockhash,
    accountKeys,
    instructions
  };
}

/* eslint-enable no-bitwise */

/** Instruction in a form that's easy to compare with `toEqual`. */
export function describeInstruction({ programId, accounts, data }: DecodedInstruction) {
  return {
    programId,
    accounts: accounts.map(({ address, isSigner, isWritable }) => ({
      address,
      isSigner,
      isWritable
    })),
    data: Array.from(data)
  };
}

export function verifySenderSignature(transaction: DecodedTransaction) {
  const index = transaction.accountKeys.findIndex(key => key.address === ADDRESSES.sender);

  return nacl.sign.detached.verify(
    transaction.messageBytes,
    transaction.signatures[index]!,
    senderKeyPair.publicKey
  );
}

// --- Fake wallet ---

export type WalletKind = 'walletconnect' | 'phantom';
export type ResponseFormat = 'transaction' | 'signature';

export interface FakeWalletRequest {
  method: string;
  params: { transaction: string; pubkey?: string };
  chainId?: string;
  /** Transaction bytes the wallet received, decoded with the encoding its kind expects. */
  bytes: Uint8Array;
}

/**
 * Provider that signs `solana_signTransaction` requests as the sender. WalletConnect wallets get and
 * return base64; deeplink wallets (Phantom/Solflare) use base58. `responseFormat` picks between the
 * current `{ transaction }` reply and the older `{ signature }` one.
 */
export function createFakeWallet(kind: WalletKind, responseFormat: ResponseFormat) {
  const requests: FakeWalletRequest[] = [];
  const decode = (value: string) =>
    kind === 'phantom' ? bs58.decode(value) : Uint8Array.from(Buffer.from(value, 'base64'));
  const encode = (bytes: Uint8Array) =>
    kind === 'phantom' ? bs58.encode(bytes) : Buffer.from(bytes).toString('base64');

  const request = jest.fn(
    async (
      args: { method: string; params: any },
      chainId?: string
    ): Promise<{ signature?: string; transaction?: string }> => {
      const bytes = decode(args.params.transaction);
      requests.push({ method: args.method, params: args.params, chainId, bytes });

      const transaction = decodeTransaction(bytes);
      const signature = nacl.sign.detached(transaction.messageBytes, senderKeyPair.secretKey);

      if (responseFormat === 'signature') {
        return { signature: bs58.encode(signature) };
      }

      const signerIndex = transaction.accountKeys.findIndex(
        key => key.address === ADDRESSES.sender
      );
      const signed = Uint8Array.from(bytes);
      const [, signaturesStart] = readShortVec(bytes, 0);
      signed.set(signature, signaturesStart + signerIndex * 64);

      return { transaction: encode(signed) };
    }
  );

  return { request, requests, on: jest.fn(), off: jest.fn(), removeListener: jest.fn() };
}

export function createFakeConnector(kind: WalletKind, provider: { request: jest.Mock }) {
  return {
    type: kind === 'phantom' ? 'phantom' : 'walletconnect',
    getProvider: () => provider,
    getNamespaces: () => ({
      solana: {
        accounts: [`solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp:${ADDRESSES.sender}`],
        methods: [],
        events: [],
        chains: []
      }
    }),
    disconnect: jest.fn(),
    switchNetwork: jest.fn()
  };
}

// --- Stand-ins for @solana/web3.js transactions ---

/**
 * Same API as `Transaction` from `@solana/web3.js` that `SolanaAdapter.signTransaction` relies on
 * (`serialize`, `feePayer`, `addSignature`, static `from`), without depending on that library.
 */
export class FakeLegacyTransaction {
  feePayer: string;
  private bytes: Uint8Array;

  constructor(bytes: Uint8Array) {
    this.bytes = Uint8Array.from(bytes);
    this.feePayer = decodeTransaction(this.bytes).feePayer;
  }

  static from(bytes: Uint8Array) {
    return new FakeLegacyTransaction(bytes);
  }

  serialize(_config?: { verifySignatures?: boolean; requireAllSignatures?: boolean }) {
    return Uint8Array.from(this.bytes);
  }

  addSignature(pubkey: string, signature: Uint8Array) {
    const index = decodeTransaction(this.bytes).accountKeys.findIndex(
      key => key.address === pubkey
    );
    const [, signaturesStart] = readShortVec(this.bytes, 0);
    this.bytes.set(signature, signaturesStart + index * 64);
  }
}

/** Same API as `VersionedTransaction` from `@solana/web3.js` (`serialize`, static `deserialize`). */
export class FakeVersionedTransaction {
  private bytes: Uint8Array;

  constructor(bytes: Uint8Array) {
    this.bytes = Uint8Array.from(bytes);
  }

  static deserialize(bytes: Uint8Array) {
    return new FakeVersionedTransaction(bytes);
  }

  serialize() {
    return Uint8Array.from(this.bytes);
  }
}
