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

fix(solana): drop the `@solana/spl-token` dependency

The Solana adapter used `@solana/spl-token` only to build SPL token transfers. That
package pulls in `@solana/buffer-layout-utils` and `bigint-buffer`, a native module
with an unpatched vulnerability that also makes package managers fetch `node-gyp` and
its build tooling. The adapter now derives the associated token account address itself and
builds the create-account and `TransferChecked` instructions with `@solana/kit`, producing the
same transaction as before. It doesn't use the `@solana-program/*` clients, which need Metro
package exports (on by default only from React Native 0.79), so apps on older React Native
versions keep bundling without Metro changes.
