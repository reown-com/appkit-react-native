import type { SwapTokenWithBalance } from '@reown/appkit-common-react-native';
import { SwapCalculationUtil } from '../../utils/SwapCalculationUtil';

const ETH = 'eip155:1:0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee';
const USDC = 'eip155:1:0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48';

const token = (
  address: `eip155:1:${string}`,
  decimals: number,
  numeric = '0'
): SwapTokenWithBalance => ({
  name: address,
  symbol: address,
  address,
  decimals,
  logoUri: '',
  quantity: { decimals: String(decimals), numeric },
  price: 0,
  value: 0
});

describe('SwapCalculationUtil', () => {
  it('flags gas as unaffordable when the native balance is empty or below the gas cost', () => {
    expect(SwapCalculationUtil.isInsufficientNetworkTokenForGas('0', 0.01)).toBe(true);
    expect(SwapCalculationUtil.isInsufficientNetworkTokenForGas('5', 6)).toBe(true);
    expect(SwapCalculationUtil.isInsufficientNetworkTokenForGas('10', 6)).toBe(false);
  });

  it('flags the source amount as unaffordable only when it exceeds that token balance', () => {
    const balances = [token(ETH, 18, '2'), token(USDC, 6, '1.5')];

    expect(SwapCalculationUtil.isInsufficientSourceTokenForSwap('1.5', USDC, balances)).toBe(false);
    expect(SwapCalculationUtil.isInsufficientSourceTokenForSwap('1.6', USDC, balances)).toBe(true);
    // Not holding the token at all
    expect(
      SwapCalculationUtil.isInsufficientSourceTokenForSwap('1', 'eip155:1:0xdead', balances)
    ).toBe(true);
  });
});
