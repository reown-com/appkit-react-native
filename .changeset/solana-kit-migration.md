---
'@reown/appkit-react-native': minor
'@reown/appkit-bitcoin-react-native': minor
'@reown/appkit-coinbase-react-native': minor
'@reown/appkit-common-react-native': minor
'@reown/appkit-core-react-native': minor
'@reown/appkit-ethers-react-native': minor
'@reown/appkit-solana-react-native': minor
'@reown/appkit-ui-react-native': minor
'@reown/appkit-wagmi-react-native': minor
---

chore(solana): replace `@solana/web3.js` 1.x with `@solana/kit`. This removes its Node-oriented dependencies (`jayson`, `rpc-websockets`, `node-fetch`) and the security alerts that came with them. `SolanaAdapter.signTransaction` keeps accepting `Transaction` and `VersionedTransaction` from `@solana/web3.js`, and now also takes a `@solana/kit` transaction or wire-format bytes, returning the same kind it was given. `@solana/web3.js` is no longer installed with the Solana adapter: if your app imports it, add it to your own dependencies.
