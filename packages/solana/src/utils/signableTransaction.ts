import {
  getTransactionDecoder,
  getTransactionEncoder,
  type SignatureBytes,
  type Transaction as KitTransaction
} from '@solana/kit';
import { toBytes } from './bytes';

/**
 * Any object that serializes to wire-format bytes, such as `Transaction` and `VersionedTransaction`
 * from `@solana/web3.js` (v1 or v3). Typed structurally so the SDK doesn't depend on that library.
 */
export interface SerializableTransaction {
  serialize(config?: { verifySignatures?: boolean; requireAllSignatures?: boolean }): Uint8Array;
}

/** Transactions `SolanaAdapter.signTransaction` accepts; it returns the same kind it was given. */
export type SignableTransaction = SerializableTransaction | KitTransaction | Uint8Array;

type LegacyTransactionLike = SerializableTransaction & {
  feePayer?: unknown;
  addSignature(pubkey: unknown, signature: Uint8Array): void;
};

type RebuildableConstructor = {
  from?: (bytes: Uint8Array) => unknown;
  deserialize?: (bytes: Uint8Array) => unknown;
};

function bytesEqual(a: ArrayLike<number>, b: ArrayLike<number>): boolean {
  if (a.length !== b.length) {
    return false;
  }
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) {
      return false;
    }
  }

  return true;
}

function isSerializable(transaction: SignableTransaction): transaction is SerializableTransaction {
  return typeof (transaction as SerializableTransaction).serialize === 'function';
}

function isKitTransaction(transaction: SignableTransaction): transaction is KitTransaction {
  return !(transaction instanceof Uint8Array) && 'messageBytes' in transaction;
}

/** Wire-format bytes of an unsigned or partially signed transaction. */
export function toWireBytes(transaction: SignableTransaction): Uint8Array {
  if (transaction instanceof Uint8Array) {
    return transaction;
  }

  if (isSerializable(transaction)) {
    return new Uint8Array(transaction.serialize({ verifySignatures: false }));
  }

  return toBytes(getTransactionEncoder().encode(transaction));
}

/** Builds an object of the same kind as `original` from the signed wire bytes a wallet returned. */
export function fromSignedWireBytes<T extends SignableTransaction>(
  original: T,
  bytes: Uint8Array
): T {
  if (original instanceof Uint8Array) {
    return bytes as T;
  }

  if (isKitTransaction(original)) {
    const signed = getTransactionDecoder().decode(bytes);
    if (!bytesEqual(signed.messageBytes, original.messageBytes)) {
      return signed as T;
    }

    // Same message: keep the caller's other fields, such as the `lifetimeConstraint` that
    // `compileTransaction` adds and the decoder can't rebuild
    return Object.freeze({ ...original, signatures: signed.signatures }) as T;
  }

  // Use the caller's own class: `VersionedTransaction.deserialize` or `Transaction.from`
  const constructor = (original as object).constructor as RebuildableConstructor;
  if (typeof constructor.deserialize === 'function') {
    return constructor.deserialize(bytes) as T;
  }
  if (typeof constructor.from === 'function') {
    return constructor.from(bytes) as T;
  }

  throw new Error('unsupported transaction type');
}

/**
 * Adds the fee payer's signature, for wallets that reply with `{ signature }` instead of the signed
 * transaction. Objects with no fee payer to sign for are returned unchanged.
 */
export function withFeePayerSignature<T extends SignableTransaction>(
  original: T,
  signature: Uint8Array
): T {
  if (original instanceof Uint8Array) {
    // The fee payer's signature is the first one, right after the signature count (compact-u16)
    let offset = 0;
    while (original[offset++]! >= 0x80) {
      // skip the continuation bytes of the count
    }
    const signed = Uint8Array.from(original);
    signed.set(signature, offset);

    return signed as T;
  }

  if (isKitTransaction(original)) {
    const [feePayer] = Object.keys(original.signatures);
    if (!feePayer) {
      return original;
    }

    return {
      ...original,
      signatures: { ...original.signatures, [feePayer]: signature as SignatureBytes }
    } as T;
  }

  const legacy = original as unknown as LegacyTransactionLike;
  if (legacy.feePayer && typeof legacy.addSignature === 'function') {
    legacy.addSignature(legacy.feePayer, signature);
  }

  return original;
}
