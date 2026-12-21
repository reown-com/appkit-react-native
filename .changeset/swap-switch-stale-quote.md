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

fix(core): keep the right swap quote after switching tokens

Switching tokens asked for quotes with the new tokens but the old amount before
asking for the right one, and whichever answer arrived last was shown. With a
large amount this could leave a wrong output on screen (e.g. 20,136,798 USDC
for 997 ETH). Switching now asks for one quote with the new amount, and only
the answer to the latest quote request updates the swap.
