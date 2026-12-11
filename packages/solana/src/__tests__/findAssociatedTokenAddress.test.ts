/**
 * @jest-environment node
 */
import { address, getProgramDerivedAddress } from '@solana/kit';
import {
  findAssociatedTokenAddress,
  findProgramAddress
} from '../utils/findAssociatedTokenAddress';
import { ADDRESSES } from '../__fixtures__/solanaRpc';

describe('findAssociatedTokenAddress', () => {
  // Expected values were derived with `getAssociatedTokenAddressSync` from @solana/spl-token
  it.each([
    ['Token', ADDRESSES.sender, ADDRESSES.mint, ADDRESSES.tokenProgram, ADDRESSES.senderAta],
    ['Token', ADDRESSES.recipient, ADDRESSES.mint, ADDRESSES.tokenProgram, ADDRESSES.recipientAta],
    [
      'Token-2022',
      ADDRESSES.sender,
      ADDRESSES.mint2022,
      ADDRESSES.token2022Program,
      ADDRESSES.senderAta2022
    ],
    [
      'Token-2022',
      ADDRESSES.recipient,
      ADDRESSES.mint2022,
      ADDRESSES.token2022Program,
      ADDRESSES.recipientAta2022
    ]
  ])('derives the %s associated token account', (_program, owner, mint, tokenProgram, expected) => {
    expect(
      findAssociatedTokenAddress({
        owner: address(owner),
        mint: address(mint),
        tokenProgram: address(tokenProgram)
      })
    ).toBe(expected);
  });

  it('matches getProgramDerivedAddress from @solana/kit', async () => {
    const programAddress = address(ADDRESSES.associatedTokenProgram);
    const seeds = [new Uint8Array([1, 2, 3]), new Uint8Array(32).fill(4)];

    const [expected] = await getProgramDerivedAddress({ programAddress, seeds });

    expect(findProgramAddress(seeds, programAddress)).toBe(expected);
  });
});
