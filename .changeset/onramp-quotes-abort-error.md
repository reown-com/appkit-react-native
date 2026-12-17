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

fix(core): don't show a quote error in Buy Crypto when the amount changes quickly

`OnRampController.getQuotes` cancels the previous quote request when the amount
changes, but only ignored the failure when the error was named `AbortError`.
`expo/fetch` (Android) rejects a canceled request with a plain
`Error("fetch failed: Fetch request has been canceled")`, so the canceled request
cleared the quotes, sent `BUY_FAIL` and showed "Something went wrong. Please try
again" even though the latest request was valid. It now checks the request's
abort signal instead, and a stale response no longer overwrites newer quotes.
