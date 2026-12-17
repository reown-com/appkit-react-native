---
'@reown/appkit-react-native': patch
'@reown/appkit-bitcoin-react-native': patch
'@reown/appkit-coinbase-react-native': patch
'@reown/appkit-common-react-native': patch
'@reown/appkit-core-react-native': patch
'@reown/appkit-ethers-react-native': patch
'@reown/appkit-solana-react-native': patch
'@reown/appkit-ui-react-native': patch
'@reown/appkit-wagmi-react-native': patch
---

fix(core): swap amount and quote fixes

- Swap quotes for amounts of 1e21 base units or more (for example 1,000 ETH) are now
  requested with plain digits instead of `1e+21`.
- Switching tokens after a quote of 1,000 or more no longer copies the formatted amount
  (`1,983.000000`) into the source input, so building the swap no longer fails.
- When no quote is returned, the previous output amount and price details are cleared, so
  a stale quote can't be reviewed or swapped.
- `resetState` now clears the cached token prices.
- Rejecting a swap or its approval in the wallet now shows "Transaction cancelled", the same
  message as Send, instead of "Transaction error".
