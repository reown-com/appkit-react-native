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

fix(appkit): use the defaultNetwork namespace on first launch and handle declined network switches

On first launch (nothing stored yet), the active namespace was read before
`defaultNetwork` was set, so a non-EVM `defaultNetwork` such as Solana left it
empty. `defaultNetwork` is now set first; a namespace stored from a previous
session still takes priority.
When the wallet declines a network switch from the networks list or the
unsupported-network screen, the modal now stays on that screen and shows a
"Switch declined" message instead of leaving an unhandled promise rejection.
