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

fix(appkit): ask to sign in after every network switch when SIWX is on

Switching between Solana and an EVM network could skip the sign in screen and
leave the network list open. Closing it then disconnected the wallet, because
there was no session for the new network. AppKit now looks for a session after
every switch, and closing the list while it's still looking no longer
disconnects.
