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

fix(appkit): tell the wallet about a disconnect made while offline

Disconnecting with no network left the app disconnected, but WalletConnect
couldn't reach the wallet, so the session stayed alive in the wallet and in the
app's WalletConnect storage until it expired. AppKit now remembers that session
and ends it once the relay connects again, on the next app launch, or before
the next connection.
