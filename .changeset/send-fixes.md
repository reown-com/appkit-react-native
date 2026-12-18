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

fix(core): send tiny EVM amounts and show "Transaction cancelled" on wallet rejection

Sending a very small amount (for example 0.0000001 ETH) failed before the wallet was
asked, because the amount reached `parseUnits` in exponent notation (`1e-7`). The
amount is now passed as plain decimal digits.
A wallet rejection reported as "User rejected the request." or with error code 4001
showed "Something went wrong"; it now shows "Transaction cancelled".

Small send amounts now show as plain digits (`0.0000001 ETH`) on the Review send screen
and in the Send input, instead of `1e-7`. Long amounts shrink to fit the Review send pill instead
of pushing it off screen.

An amount smaller than the token's smallest unit (for example, less than 1 wei) now shows an
"Amount is too small to send" error instead of asking the wallet to send 0.

Rejecting an ERC-20 send in a WalletConnect wallet now shows "Transaction cancelled": `EVMAdapter.writeContract`
keeps the wallet's error code and message instead of throwing "unknown error occurred".
