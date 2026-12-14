---
'@reown/appkit-solana-react-native': patch
---

fix(solana): open Phantom through phantom.com universal links

iOS no longer associates phantom.app with the Phantom app, so connect, sign, and
disconnect opened the browser and never returned. The connector now uses
https://phantom.com/ul/v1, the domain Phantom publishes for /ul/*.
