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

fix(common): send `transferFrom` from the approved spender

`EVMAdapter.writeContract` with `method: 'transferFrom'` now sends the transaction from
`spenderAddress` (the connected account that was approved) and moves the tokens out of
`fromAddress` (the owner). Before, the owner was used for both, so the call could not work.
`transfer` and `approve` are unchanged.
