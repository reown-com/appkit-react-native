import { type Balance, NumberUtil } from '@reown/appkit-common-react-native';
import { UiUtil } from '@reown/appkit-ui-react-native';

export function getSendValue(token?: Balance, sendTokenAmount?: number) {
  if (token?.price && sendTokenAmount) {
    const price = token.price;
    const totalValue = price * sendTokenAmount;

    return totalValue ? `$${UiUtil.formatNumberToLocalString(totalValue, 2)}` : 'Incorrect value';
  }

  return null;
}

export function getMaxAmount(token?: Balance) {
  if (token?.quantity?.numeric) {
    return NumberUtil.roundNumber(Number(token.quantity.numeric), 6, 5);
  }

  return null;
}

/**
 * Writes the amount as plain digits, so small amounts show as `0.0000001` instead of `1e-7`.
 */
export function formatSendInputAmount(sendTokenAmount?: number) {
  if (sendTokenAmount === undefined) {
    return undefined;
  }

  return NumberUtil.bigNumber(sendTokenAmount).toFixed();
}

/**
 * Amount for the send preview: long amounts are rounded to 5 decimals, but an amount that
 * would round to 0 is shown in full, and never in scientific notation.
 */
export function formatSendPreviewAmount(sendTokenAmount: number) {
  const plain = NumberUtil.bigNumber(sendTokenAmount).toFixed();

  if (plain.length < 6) {
    return plain;
  }

  const rounded = NumberUtil.bigNumber(plain).toFixed(5);

  return NumberUtil.bigNumber(rounded).isZero() ? plain : rounded;
}
