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

fix: trim the wallet search and treat WalletConnect's user rejection codes as rejections

`ApiController.searchWallet` sent the search text as typed, so `'  rainbow  '` was a
different query from `'rainbow'` and could return no results. The text is now trimmed
before the request; a search that is only spaces sends no filter, like an empty search.
`ErrorUtil.isUserRejectedRequestError` only recognised the codes 4001 and 5002, so a
wallet that declined with WalletConnect's `USER_REJECTED` (5000) and a custom message was
shown as a generic error instead of a declined request. It now also recognises 5000,
5001 (user rejected chains) and 5003 (user rejected events), the rest of WalletConnect's
"Rejected (User)" reason codes.
