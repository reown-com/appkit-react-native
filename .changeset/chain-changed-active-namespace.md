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

fix(appkit): keep the active namespace when the wallet changes another namespace's chain

When a wallet sent `chainChanged` for a namespace the user wasn't on (for example
an EVM chain while on Solana, which some wallets do right after connecting or when
the session is restored), AppKit made that namespace active and moved the user off
the network they were on. That namespace's network is now updated without
switching the active one. Unsupported chains still open the unsupported network
screen as before.
