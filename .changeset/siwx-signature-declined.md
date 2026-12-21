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

fix(appkit): show 'Signature declined' when the user rejects the sign-in message

Rejecting the SIWX sign-in message in the wallet showed the generic 'Error signing
message' toast, because `requestSignMessage` handled every error the same way and the
sign view's 'Signature declined' message was never reached. A user rejection now shows
'Signature declined'; other signing errors still show 'Error signing message'.
