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

fix(appkit): use the wallet connected last when an older session was left behind

When an older WalletConnect session was never ended, WalletConnect restored
it on the next launch instead of the wallet the user connected last. The app
then showed the old wallet and sent requests to it while opening the new one,
which never got them. AppKit now uses the newest session and ends the older
ones, both on launch and when a new wallet connects.
