/**
 * @jest-environment node
 */
// The node environment resolves the CommonJS builds of @solana/kit (see SolanaAdapter.test.ts)
import nacl from 'tweetnacl';
import { Buffer } from 'buffer';
import bs58 from 'bs58';
import { solana, type Metadata } from '@reown/appkit-common-react-native';
import { SolanaAdapter } from '../adapter';
import { PhantomConnector } from '../connectors/PhantomConnector';
import {
  createFakeWallet,
  createMemoryStorage,
  flushPromises,
  getDeeplinkMethod,
  setupDeeplinkEnvironment,
  track
} from '../__fixtures__/deeplinkWallet';
import {
  ADDRESSES,
  FakeLegacyTransaction,
  concatBytes,
  decodeTransaction,
  u32,
  u64,
  verifySenderSignature
} from '../__fixtures__/solanaRpc';

/**
 * SolanaAdapter with the real Phantom connector and provider: the transaction goes through the
 * encrypted deep link to a fake wallet that signs it, and comes back to the app.
 */

const APP_SCHEME = 'appkittest://';
const metadata: Metadata = {
  name: 'AppKit test',
  description: 'AppKit test',
  url: 'https://example.com',
  icons: [],
  redirect: { native: APP_SCHEME }
};

// Key of ADDRESSES.sender (see solanaRpc fixture)
const senderKeyPair = nacl.sign.keyPair.fromSeed(new Uint8Array(32).fill(1));

// A legacy SOL transfer paid by ADDRESSES.sender, with an empty signature slot
const unsignedTransfer = () =>
  concatBytes(
    [1],
    new Uint8Array(64),
    // Header: 1 signer, 0 read-only signers, 1 read-only non-signer; then 3 account keys
    [1, 0, 1, 3],
    bs58.decode(ADDRESSES.sender),
    bs58.decode(ADDRESSES.recipient),
    bs58.decode(ADDRESSES.systemProgram),
    new Uint8Array(32).fill(9), // blockhash
    // 1 instruction: system program (key 2), accounts [0, 1], 12 bytes of data
    [1, 2, 2, 0, 1, 12],
    u32(2), // Transfer
    u64(1000)
  );

describe('SolanaAdapter with the Phantom deeplink connector', () => {
  it('signs a transaction through the encrypted Phantom deep link', async () => {
    jest.useFakeTimers();
    const env = setupDeeplinkEnvironment();
    const wallet = createFakeWallet({
      appScheme: APP_SCHEME,
      encryptionKeyFieldName: 'phantom_encryption_public_key'
    });
    const connector = new PhantomConnector();
    const adapter = new SolanaAdapter();

    // The wallet approves the connection and signs what it is sent, as ADDRESSES.sender
    env.openURL.mockImplementation(async (url: string) => {
      Promise.resolve().then(() => {
        if (getDeeplinkMethod(url) === 'connect') {
          env.sendUrl(wallet.connectReply(url));

          return;
        }
        const { transaction } = wallet.readRequestPayload(url);
        const bytes = bs58.decode(transaction);
        const signature = nacl.sign.detached(
          decodeTransaction(bytes).messageBytes,
          senderKeyPair.secretKey
        );
        bytes.set(signature, 1);
        env.sendUrl(wallet.signReply(url, { transaction: bs58.encode(bytes) }));
      });
    });

    await connector.init({ storage: createMemoryStorage().storage, metadata });
    const connected = track(connector.connect({ defaultNetwork: solana }));
    await flushPromises();
    expect(connected.status).toBe('resolved');
    adapter.init({ connector });

    const transaction = new FakeLegacyTransaction(unsignedTransfer());
    const result = track(adapter.signTransaction(transaction, solana));
    await flushPromises(60);

    expect(result.status).toBe('resolved');
    const signed = result.value!;
    expect(signed).toBeInstanceOf(FakeLegacyTransaction);
    expect(verifySenderSignature(decodeTransaction(signed.serialize()))).toBe(true);
    // Same transaction the app built, now signed
    expect(Buffer.from(decodeTransaction(signed.serialize()).messageBytes)).toEqual(
      Buffer.from(decodeTransaction(transaction.serialize()).messageBytes)
    );

    connector.getProvider().destroy();
    jest.useRealTimers();
  });
});
