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

chore: clean up package dependencies

The ethers and wagmi adapters no longer depend on `@reown/appkit-react-native`, which
they never imported, and no longer list `@react-native-community/netinfo` and
`react-native-get-random-values` as peers. Apps still install both, because
`@walletconnect/react-native-compat` requires them. `@reown/appkit-react-native` no longer
lists `@walletconnect/utils` as a peer, since it never imported it.
`@reown/appkit-common-react-native`, `@reown/appkit-solana-react-native` and
`@reown/appkit-coinbase-react-native` now declare the `events` package they import, and
the swap input no longer imports types from `bignumber.js` directly.
