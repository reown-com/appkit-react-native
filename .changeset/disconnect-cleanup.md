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

fix(core): disconnect locally even when the wallet can't be reached

If the wallet's disconnect failed (for example, the WalletConnect relay was unreachable),
the app stayed connected: the connection was kept with nothing listening to it, and the
stored connector, views and SIWX sessions were not cleared. Disconnecting now always
clears the connector session, the connection, the stored active namespace and connector,
and resets the views, then reports `DISCONNECT_ERROR` instead of `DISCONNECT_SUCCESS`.
