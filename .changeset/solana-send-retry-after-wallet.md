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

fix(solana): send the signed transaction again when the connection dropped

On iOS, sending SOL or a token often failed with "The network connection was
lost" right after approving in the wallet: the system closes the app's
connections while the wallet is open, and the signed transaction was sent on one
of them. AppKit now sends the same signed transaction once more when the request
gets no answer, and returns its signature if the first request had reached the
network.
