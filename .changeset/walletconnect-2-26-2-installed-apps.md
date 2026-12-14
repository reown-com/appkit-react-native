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

chore(deps): update WalletConnect to 2.26.2 and speed up the installed wallets check

- `@walletconnect/universal-provider` is now 2.26.2. `@walletconnect/utils` no longer loads `ox`'s BLS module and `@noble/curves/bls12-381` at startup, so React Native apps do less work at launch.
- Improved the performance of the installed wallets check: AppKit now checks all wallets with a single `getInstalledApps` call from `@walletconnect/react-native-compat` (2.26.2 or later) instead of one `isAppInstalled` call per wallet, which cuts the time to find installed wallets, most noticeably on Android. With an older compat version, or where it isn't available (e.g. Expo Go), AppKit falls back to the previous per-wallet check. Upgrade `@walletconnect/react-native-compat` to 2.26.2 to get the faster check.
- SIWX one-click auth uses the SIWX message URI when the wallet's Cacao payload has no `aud`, since `aud` is optional in the newer WalletConnect types.
