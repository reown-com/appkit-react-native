import {
  formatSendInputAmount,
  formatSendPreviewAmount
} from '../../partials/w3m-send-input-token/utils';

describe('send amount formatting', () => {
  describe('formatSendInputAmount (the amount shown again in the Send input)', () => {
    it('writes small amounts as plain digits instead of scientific notation', () => {
      expect(formatSendInputAmount(0.0000001)).toBe('0.0000001');
      expect(formatSendInputAmount(0.000000123)).toBe('0.000000123');
    });

    it('keeps normal amounts as they were typed', () => {
      expect(formatSendInputAmount(1.5)).toBe('1.5');
      expect(formatSendInputAmount(0.004938)).toBe('0.004938');
    });

    it('returns undefined when there is no amount yet', () => {
      expect(formatSendInputAmount(undefined)).toBeUndefined();
    });
  });

  describe('formatSendPreviewAmount (the amount on the Review send screen)', () => {
    it('shows a small amount in full instead of 1e-7 or 0.00000', () => {
      expect(formatSendPreviewAmount(0.0000001)).toBe('0.0000001');
    });

    it('rounds long amounts to 5 decimals, as before', () => {
      expect(formatSendPreviewAmount(1.23456789)).toBe('1.23457');
      expect(formatSendPreviewAmount(0.004938123)).toBe('0.00494');
    });

    it('leaves short amounts unchanged, as before', () => {
      expect(formatSendPreviewAmount(1.5)).toBe('1.5');
      expect(formatSendPreviewAmount(25)).toBe('25');
    });
  });
});
