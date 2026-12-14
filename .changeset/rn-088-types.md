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

chore: build and test the SDK on React Native 0.88 and React 19

The SDK sources now type-check against the React Native 0.88 and React 19 type
definitions as well as the older ones. `TextInput` refs use `ComponentRef<typeof TextInput>`,
input and keyboard event types come from the component props instead of type names that
React Native 0.88 removed, timer handles use `ReturnType<typeof setTimeout>`, and the
`Snackbar` `style` prop accepts animated values. Supported React Native and React versions
are unchanged.
