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

fix(appkit): close the network list after picking a network without a connection

With SIWX required, picking a network from the network button while not
connected changed the network but kept the modal open, still showing the
previous network as selected. The modal now closes, since there is nothing to
sign without a connection, and the list marks the new network right away.
