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

fix(core): show tiny balances close to zero instead of as large amounts

A native balance below 0.000001 lost its exponent when it was formatted, so
0.0000003673 ETH was shown as 3.673 ETH in the account button and the account
view. It's now shown as 0.000 ETH.
