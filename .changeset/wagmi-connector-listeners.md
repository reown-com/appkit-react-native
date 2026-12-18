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

fix(wagmi): remove the connector's provider listeners on removeConnector

`WagmiAdapter` adds a new wagmi connector for every connection, and that connector
subscribes to the provider's `accountsChanged` / `chainChanged` / `disconnect` /
`session_delete` events. Removing the connector took it out of the wagmi config but left
those listeners on the provider. Because the WalletConnect provider is reused for the life
of the app, every connection added another set, and a single wallet event was handled once
per past connection. Removing the connector now also removes its provider listeners, and a
connector removed while wagmi is still setting it up or connecting it no longer adds them.
Such a connector is also no longer reported as connected by wagmi (`useAccount`) after the
user disconnects.
