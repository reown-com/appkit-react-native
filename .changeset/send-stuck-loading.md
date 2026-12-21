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

fix(core): stop the Send loading when the user leaves Review send

When the wallet didn't answer a send, going back from Review send or closing
the modal left the Send screens loading until the request expired. Leaving the
screen now stops waiting. If the wallet answers later, AppKit still says the
transaction started, but doesn't move the user or clear a new send, and a late
error isn't shown.
