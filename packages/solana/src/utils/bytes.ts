import type { ReadonlyUint8Array } from '@solana/kit';

/** Mutable copy of the read-only byte arrays `@solana/kit` codecs return. */
export function toBytes(bytes: ReadonlyUint8Array | Uint8Array): Uint8Array {
  return new Uint8Array(bytes as Uint8Array);
}
