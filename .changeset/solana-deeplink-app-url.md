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

fix(solana): send Phantom an `app_url` that matches the redirect link

Phantom v26.43.1 and later reject a `connect` request unless `app_url` and `redirect_link`
share the same HTTPS origin or the same custom scheme. The Phantom connector sent `metadata.url`
as `app_url`, so apps whose redirect is on another host or uses a custom scheme couldn't connect.
For Phantom, `app_url` is now derived from the redirect link: its origin for an https link
(`https://appkit-lab.reown.com/rn_appkit` → `https://appkit-lab.reown.com`), or its scheme for a
custom-scheme link (`appkitrn://` → `appkitrn://`). Solflare has no such rule and keeps sending
`metadata.url`, which it uses for the app's title and icon.
