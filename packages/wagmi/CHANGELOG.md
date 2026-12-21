# @reown/appkit-wagmi-react-native

## 2.1.0

### Minor Changes

- [#625](https://github.com/reown-com/appkit-react-native/pull/625) [`2bd2124`](https://github.com/reown-com/appkit-react-native/commit/2bd21249f2f44c4dcebfce52d180ae09443789da) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - chore(solana): replace `@solana/web3.js` 1.x with `@solana/kit`. This removes its Node-oriented dependencies (`jayson`, `rpc-websockets`, `node-fetch`) and the security alerts that came with them. `SolanaAdapter.signTransaction` keeps accepting `Transaction` and `VersionedTransaction` from `@solana/web3.js`, and now also takes a `@solana/kit` transaction or wire-format bytes, returning the same kind it was given. `@solana/web3.js` is no longer installed with the Solana adapter: if your app imports it, add it to your own dependencies.

### Patch Changes

- [#625](https://github.com/reown-com/appkit-react-native/pull/625) [`2bd2124`](https://github.com/reown-com/appkit-react-native/commit/2bd21249f2f44c4dcebfce52d180ae09443789da) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - fix(common): stop adapter provider listeners from piling up on reconnect

  `BlockchainAdapter` subscribed to the provider with `this.handler.bind(this)` and
  tried to unsubscribe with a second `.bind(this)`, which creates a different
  function, so `provider.off` never removed anything. Because the WalletConnect
  provider is reused for the life of the app, every connect added another set of
  `chainChanged` / `accountsChanged` / `disconnect` listeners, and a single wallet
  event was handled once per past connection. The adapter now keeps stable handler
  references, drops its previous subscription before subscribing again, and removes
  its listeners on disconnect and in `removeConnector()`.
  Disconnecting from the app now also calls `removeConnector()` on every adapter that
  shared the connector, so their listeners leave the provider right away instead of
  at the next connect.

- [#625](https://github.com/reown-com/appkit-react-native/pull/625) [`2bd2124`](https://github.com/reown-com/appkit-react-native/commit/2bd21249f2f44c4dcebfce52d180ae09443789da) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - Fixed wallet events running more than once after connecting a second wallet without disconnecting first

- [#625](https://github.com/reown-com/appkit-react-native/pull/625) [`2bd2124`](https://github.com/reown-com/appkit-react-native/commit/2bd21249f2f44c4dcebfce52d180ae09443789da) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - fix: `connect()` now resolves only after the connection is set up (adapters bound, connection stored, SIWX sessions checked), and rejects if it can't be set up, for example when no adapter matches the namespaces the wallet approved. On failure the wallet session is closed and the connector isn't saved, so it isn't restored on the next app start. Balance and identity are still fetched in the background, and their errors are logged instead of becoming unhandled rejections.

- [#625](https://github.com/reown-com/appkit-react-native/pull/625) [`2bd2124`](https://github.com/reown-com/appkit-react-native/commit/2bd21249f2f44c4dcebfce52d180ae09443789da) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - fix: make connecting during AppKit startup reliable. `connect()` now waits for the initial setup and the WalletConnect connector initialization instead of failing with "Provider not initialized", a failed initialization is retried on the next connect instead of breaking connections until the app restarts, the AppKit buttons no longer stay loading when initialization fails, and stored sessions are restored after the SIWX and default network options are set. Also stops leaking a `display_uri` listener on every failed connection attempt, avoids a duplicate connection attempt on each QR refresh, and shows an error in the social login view when the connection can't start.

- [#648](https://github.com/reown-com/appkit-react-native/pull/648) [`46790d3`](https://github.com/reown-com/appkit-react-native/commit/46790d398d52b0638dff26bd08047ddb7acc3191) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - fix(appkit): keep the active namespace when the wallet changes another namespace's chain

  When a wallet sent `chainChanged` for a namespace the user wasn't on (for example
  an EVM chain while on Solana, which some wallets do right after connecting or when
  the session is restored), AppKit made that namespace active and moved the user off
  the network they were on. That namespace's network is now updated without
  switching the active one. Unsupported chains still open the unsupported network
  screen as before.

- [#625](https://github.com/reown-com/appkit-react-native/pull/625) [`2bd2124`](https://github.com/reown-com/appkit-react-native/commit/2bd21249f2f44c4dcebfce52d180ae09443789da) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - fix(core): keep stored connections consistent and match accounts to the exact network

  - Saving and removing connected connectors at the same time no longer drops one of the
    changes, so every connection is restored on the next app start.
  - Stored connectors, recent wallets and the active namespace with an unexpected value
    are ignored instead of blocking later writes.
  - A failed write when adding a recent wallet is logged instead of becoming an unhandled
    promise rejection.
  - Accounts are matched to the exact network: `eip155:1` no longer picks accounts or smart
    accounts from `eip155:137` or `eip155:10`, and networks the wallet isn't connected to
    are no longer listed as available.
  - `ConnectionsController.state.isConnected` is true only when the active namespace has a
    connection, so it matches `activeAddress` and `connection`.
  - `ConnectionsController.fetchBalance` returns without fetching when there is no active
    connection or address instead of rejecting.

- [#641](https://github.com/reown-com/appkit-react-native/pull/641) [`bb7943c`](https://github.com/reown-com/appkit-react-native/commit/bb7943cce2cd381be89ab2ac094115c35c70735e) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - fix(core): disconnect locally even when the wallet can't be reached

  If the wallet's disconnect failed (for example, the WalletConnect relay was unreachable),
  the app stayed connected: the connection was kept with nothing listening to it, and the
  stored connector, views and SIWX sessions were not cleared. Disconnecting now always
  clears the connector session, the connection, the stored active namespace and connector,
  and resets the views, then reports `DISCONNECT_ERROR` instead of `DISCONNECT_SUCCESS`.

- [#625](https://github.com/reown-com/appkit-react-native/pull/625) [`2bd2124`](https://github.com/reown-com/appkit-react-native/commit/2bd21249f2f44c4dcebfce52d180ae09443789da) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - fix(core): call event subscribers once per event

  `EventsController.sendEvent` wrote `timestamp` and `data` separately, and subscribers
  run on every write, so the `useAppKitEvents` callback ran twice per event and first saw
  the previous event. `useAppKitEventSubscription` could also run twice when the same
  event was sent twice in a row. Wallet impressions queued with `trackWalletImpression`
  also triggered `useAppKitEvents`. Subscribers are now called once per sent event,
  with the new data and timestamp.

- [#645](https://github.com/reown-com/appkit-react-native/pull/645) [`3a296b4`](https://github.com/reown-com/appkit-react-native/commit/3a296b4ed5245fd93581f160b6e3b6b55a71e553) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - fix(common): send `transferFrom` from the approved spender

  `EVMAdapter.writeContract` with `method: 'transferFrom'` now sends the transaction from
  `spenderAddress` (the connected account that was approved) and moves the tokens out of
  `fromAddress` (the owner). Before, the owner was used for both, so the call could not work.
  `transfer` and `approve` are unchanged.

- [#625](https://github.com/reown-com/appkit-react-native/pull/625) [`2bd2124`](https://github.com/reown-com/appkit-react-native/commit/2bd21249f2f44c4dcebfce52d180ae09443789da) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - fix(core): avoid blocking the JS thread on iOS when checking installed wallets at startup. The check now uses the native `isAppInstalled` from `@walletconnect/react-native-compat` (available on iOS since 2.10.5), which resolves a boolean instead of rejecting for schemes missing from `LSApplicationQueriesSchemes`, falls back to `Linking.canOpenURL` when it is not available, skips `excludeWalletIds`, and runs the checks in batches.

- [#627](https://github.com/reown-com/appkit-react-native/pull/627) [`49eef41`](https://github.com/reown-com/appkit-react-native/commit/49eef41b85d382d344e8aa1bc09dcccdb5c841ac) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - chore: clean up package dependencies

  The ethers and wagmi adapters no longer depend on `@reown/appkit-react-native`, which
  they never imported, and no longer list `@react-native-community/netinfo` and
  `react-native-get-random-values` as peers. Apps still install both, because
  `@walletconnect/react-native-compat` requires them. `@reown/appkit-react-native` no longer
  lists `@walletconnect/utils` as a peer, since it never imported it.
  `@reown/appkit-common-react-native`, `@reown/appkit-solana-react-native` and
  `@reown/appkit-coinbase-react-native` now declare the `events` package they import, and
  the swap input no longer imports types from `bignumber.js` directly.

- [#625](https://github.com/reown-com/appkit-react-native/pull/625) [`2bd2124`](https://github.com/reown-com/appkit-react-native/commit/2bd21249f2f44c4dcebfce52d180ae09443789da) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - fix: open the modal right away instead of waiting for the wallet prefetch

  `ModalController.open` waited up to 3 seconds for the initial data prefetch before
  showing the modal, with no feedback, and a `close()` during that wait was ignored.
  The modal now opens immediately and the connect view shows loading placeholders
  until the wallets arrive. The "All wallets" count is hidden until it is known.

- [#650](https://github.com/reown-com/appkit-react-native/pull/650) [`37ee5da`](https://github.com/reown-com/appkit-react-native/commit/37ee5da16df1e36f40ddac719a9f50c0898f143f) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - fix(appkit): close the network list after picking a network without a connection

  With SIWX required, picking a network from the network button while not
  connected changed the network but kept the modal open, still showing the
  previous network as selected. The modal now closes, since there is nothing to
  sign without a connection, and the list marks the new network right away.

- [#642](https://github.com/reown-com/appkit-react-native/pull/642) [`b531d85`](https://github.com/reown-com/appkit-react-native/commit/b531d85af4d5b90e42c2d25cdc59738c53fab540) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - fix(appkit): use the defaultNetwork namespace on first launch and handle declined network switches

  On first launch (nothing stored yet), the active namespace was read before
  `defaultNetwork` was set, so a non-EVM `defaultNetwork` such as Solana left it
  empty. `defaultNetwork` is now set first; a namespace stored from a previous
  session still takes priority.
  When the wallet declines a network switch from the networks list or the
  unsupported-network screen, the modal now stays on that screen and shows a
  "Switch declined" message instead of leaving an unhandled promise rejection.

- [#638](https://github.com/reown-com/appkit-react-native/pull/638) [`79b5864`](https://github.com/reown-com/appkit-react-native/commit/79b5864c87864b1d9150b4a54c6dbc62b64fa334) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - fix(core): don't show a quote error in Buy Crypto when the amount changes quickly

  `OnRampController.getQuotes` cancels the previous quote request when the amount
  changes, but only ignored the failure when the error was named `AbortError`.
  `expo/fetch` (Android) rejects a canceled request with a plain
  `Error("fetch failed: Fetch request has been canceled")`, so the canceled request
  cleared the quotes, sent `BUY_FAIL` and showed "Something went wrong. Please try
  again" even though the latest request was valid. It now checks the request's
  abort signal instead, and a stale response no longer overwrites newer quotes.

- [#649](https://github.com/reown-com/appkit-react-native/pull/649) [`f89bb67`](https://github.com/reown-com/appkit-react-native/commit/f89bb67a97ffabd5d665e7ce62118a52fbf95218) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - fix(appkit): tell the wallet about a disconnect made while offline

  Disconnecting with no network left the app disconnected, but WalletConnect
  couldn't reach the wallet, so the session stayed alive in the wallet and in the
  app's WalletConnect storage until it expired. AppKit now remembers that session
  and ends it once the relay connects again, on the next app launch, or before
  the next connection.

- [#625](https://github.com/reown-com/appkit-react-native/pull/625) [`2bd2124`](https://github.com/reown-com/appkit-react-native/commit/2bd21249f2f44c4dcebfce52d180ae09443789da) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - chore: build and test the SDK on React Native 0.88 and React 19

  The SDK sources now type-check against the React Native 0.88 and React 19 type
  definitions as well as the older ones. `TextInput` refs use `ComponentRef<typeof TextInput>`,
  input and keyboard event types come from the component props instead of type names that
  React Native 0.88 removed, timer handles use `ReturnType<typeof setTimeout>`, and the
  `Snackbar` `style` prop accepts animated values. Supported React Native and React versions
  are unchanged.

- [#640](https://github.com/reown-com/appkit-react-native/pull/640) [`12d6850`](https://github.com/reown-com/appkit-react-native/commit/12d685099302f32eb46fca8c7fcb0906d205c79b) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - fix(core): send tiny EVM amounts and show "Transaction cancelled" on wallet rejection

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

- [#655](https://github.com/reown-com/appkit-react-native/pull/655) [`cfe3de1`](https://github.com/reown-com/appkit-react-native/commit/cfe3de17bb19272a94682bcf278421b10b4ed19e) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - fix(core): stop the Send loading when the user leaves Review send

  When the wallet didn't answer a send, going back from Review send or closing
  the modal left the Send screens loading until the request expired. Leaving the
  screen now stops waiting. If the wallet approves later while the user is still on
  the same send, it finishes as usual, so the filled form can't be sent twice. If
  the user moved on, AppKit only says the transaction started, without moving them
  or clearing a new send, and a late error isn't shown.

- [#651](https://github.com/reown-com/appkit-react-native/pull/651) [`11c3ebe`](https://github.com/reown-com/appkit-react-native/commit/11c3ebe7763704b47bd425e7474840793c48a6b0) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - fix(appkit): show 'Signature declined' when the user rejects the sign-in message

  Rejecting the SIWX sign-in message in the wallet showed the generic 'Error signing
  message' toast, because `requestSignMessage` handled every error the same way and the
  sign view's 'Signature declined' message was never reached. A user rejection now shows
  'Signature declined'; other signing errors still show 'Error signing message'.

- [#625](https://github.com/reown-com/appkit-react-native/pull/625) [`2bd2124`](https://github.com/reown-com/appkit-react-native/commit/2bd21249f2f44c4dcebfce52d180ae09443789da) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - fix(core): attribute social & email logins to the app's project id

- [#625](https://github.com/reown-com/appkit-react-native/pull/625) [`2bd2124`](https://github.com/reown-com/appkit-react-native/commit/2bd21249f2f44c4dcebfce52d180ae09443789da) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - fix(solana): send Phantom an `app_url` that matches the redirect link

  Phantom v26.43.1 and later reject a `connect` request unless `app_url` and `redirect_link`
  share the same HTTPS origin or the same custom scheme. The Phantom connector sent `metadata.url`
  as `app_url`, so apps whose redirect is on another host or uses a custom scheme couldn't connect.
  For Phantom, `app_url` is now derived from the redirect link: its origin for an https link
  (`https://appkit-lab.reown.com/rn_appkit` → `https://appkit-lab.reown.com`), or its scheme for a
  custom-scheme link (`appkitrn://` → `appkitrn://`). Solflare has no such rule and keeps sending
  `metadata.url`, which it uses for the app's title and icon.

- [#625](https://github.com/reown-com/appkit-react-native/pull/625) [`2bd2124`](https://github.com/reown-com/appkit-react-native/commit/2bd21249f2f44c4dcebfce52d180ae09443789da) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - fix(solana): settle Phantom and Solflare deep link requests

  - A request replaced by a newer one is now rejected instead of never settling.
  - A request is rejected when the app is back in the foreground for 30 seconds without a wallet redirect.
    The time spent in the wallet doesn't count.
  - Deep links that aren't the wallet's answer to the pending request are ignored, instead of failing the request.
  - `disconnect` always clears the local session (awaited), also when the wallet doesn't answer.
  - Restoring a stored session that is invalid clears it locally, without opening the wallet on startup.
  - Calling `init` again destroys the previous provider, so it doesn't keep handling deep links.

- [#625](https://github.com/reown-com/appkit-react-native/pull/625) [`2bd2124`](https://github.com/reown-com/appkit-react-native/commit/2bd21249f2f44c4dcebfce52d180ae09443789da) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - fix(solana): drop the `@solana/spl-token` dependency

  The Solana adapter used `@solana/spl-token` only to build SPL token transfers. That
  package pulls in `@solana/buffer-layout-utils` and `bigint-buffer`, a native module
  with an unpatched vulnerability that also makes package managers fetch `node-gyp` and
  its build tooling. The adapter now derives the associated token account address itself and
  builds the create-account and `TransferChecked` instructions with `@solana/kit`, producing the
  same transaction as before. It doesn't use the `@solana-program/*` clients, which need Metro
  package exports (on by default only from React Native 0.79), so apps on older React Native
  versions keep bundling without Metro changes.

- [#653](https://github.com/reown-com/appkit-react-native/pull/653) [`eccf7dc`](https://github.com/reown-com/appkit-react-native/commit/eccf7dcc1af4d6ca5e0e54adfef0608104a186e8) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - fix(solana): send the signed transaction again when the connection dropped

  On iOS, sending SOL or a token often failed with "The network connection was
  lost" right after approving in the wallet: the system closes the app's
  connections while the wallet is open, and the signed transaction was sent on one
  of them. AppKit now sends the same signed transaction once more when the request
  gets no answer, and returns its signature if the first request had reached the
  network.

- [#625](https://github.com/reown-com/appkit-react-native/pull/625) [`2bd2124`](https://github.com/reown-com/appkit-react-native/commit/2bd21249f2f44c4dcebfce52d180ae09443789da) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - fix(solana): keep wallet events working after switching network with Phantom or Solflare

  Switching network disconnects and reconnects the wallet. The disconnect destroyed the
  provider's listeners, so after a network switch the app no longer reacted to the
  wallet's events (account changes, disconnects) and missed the switch's own
  `chainChanged` event. The switch now ends the wallet session without removing them.

- [#639](https://github.com/reown-com/appkit-react-native/pull/639) [`55b849e`](https://github.com/reown-com/appkit-react-native/commit/55b849ecefe59e74ae5eb23d6fec6782a1889274) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - fix(core): swap amount and quote fixes

  - Swap quotes for amounts of 1e21 base units or more (for example 1,000 ETH) are now
    requested with plain digits instead of `1e+21`.
  - Switching tokens after a quote of 1,000 or more no longer copies the formatted amount
    (`1,983.000000`) into the source input, so building the swap no longer fails.
  - When no quote is returned, the previous output amount and price details are cleared, so
    a stale quote can't be reviewed or swapped.
  - `resetState` now clears the cached token prices.
  - Rejecting a swap or its approval in the wallet now shows "Transaction cancelled", the same
    message as Send, instead of "Transaction error".

- [#652](https://github.com/reown-com/appkit-react-native/pull/652) [`4b1e0e9`](https://github.com/reown-com/appkit-react-native/commit/4b1e0e98dde8bd8468bd025a5b9ae4c48dba122d) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - fix(core): keep the right swap quote after switching tokens

  Switching tokens asked for quotes with the new tokens but the old amount before
  asking for the right one, and whichever answer arrived last was shown. With a
  large amount this could leave a wrong output on screen (e.g. 20,136,798 USDC
  for 997 ETH). Switching now asks for one quote with the new amount, and only
  the answer to the latest quote request updates the swap.

- [#637](https://github.com/reown-com/appkit-react-native/pull/637) [`d300240`](https://github.com/reown-com/appkit-react-native/commit/d300240b9e08a3d91ec11a663df3583b274f9cd6) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - refactor(ui): replace `TouchableOpacity` with `Pressable` in the numeric keyboard, ahead of React Native deprecating the Touchable components. Keys keep the same press opacity.

- [#625](https://github.com/reown-com/appkit-react-native/pull/625) [`2bd2124`](https://github.com/reown-com/appkit-react-native/commit/2bd21249f2f44c4dcebfce52d180ae09443789da) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - fix(appkit): handle unsupported networks like AppKit web

  When the wallet switches to a network the app doesn't support, AppKit now stores that
  network as the active one, so the network button shows "Unknown Network" instead of the
  previous network. Closing the `UnsupportedChain` view (close button, backdrop or Android
  back) no longer disconnects the user: the modal shakes and stays open until the user
  switches to a supported network or disconnects. The account button opens the
  `UnsupportedChain` view while the active network is unsupported. The `UnsupportedChain` view
  also opens again if the wallet switches to an unsupported network a second time (the router
  kept the old view after the modal closed, so AppKit skipped opening it).

  Note: `useAppKit().close()` also shakes instead of closing while the `UnsupportedChain`
  view (or `SwitchNetwork` opened from it) is shown.

- [#625](https://github.com/reown-com/appkit-react-native/pull/625) [`2bd2124`](https://github.com/reown-com/appkit-react-native/commit/2bd21249f2f44c4dcebfce52d180ae09443789da) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - fix(wagmi): reset the wagmi connector when the session ends

  The wagmi adapter kept its wagmi connector after the wallet ended the session, or after
  the session was disconnected from another namespace (e.g. Solana). On the next connection
  it skipped the wagmi setup, so wagmi stayed disconnected and `switchNetwork` went to the
  old connector. The adapter now drops the connector, and its wagmi connection, whenever
  the session ends, removes it from the wagmi config instead of adding a new one on every
  connection, and handles a failed wagmi connect instead of leaving an unhandled rejection.

- [#644](https://github.com/reown-com/appkit-react-native/pull/644) [`2c43c71`](https://github.com/reown-com/appkit-react-native/commit/2c43c71ce8af43123a9d339451679dbdd8172288) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - fix(wagmi): remove the connector's provider listeners on removeConnector

  `WagmiAdapter` adds a new wagmi connector for every connection, and that connector
  subscribes to the provider's `accountsChanged` / `chainChanged` / `disconnect` /
  `session_delete` events. Removing the connector took it out of the wagmi config but left
  those listeners on the provider. Because the WalletConnect provider is reused for the life
  of the app, every connection added another set, and a single wallet event was handled once
  per past connection. Removing the connector now also removes its provider listeners, and a
  connector removed while wagmi is still setting it up or connecting it no longer adds them.
  Such a connector is also no longer reported as connected by wagmi (`useAccount`) after the
  user disconnects.

- [#625](https://github.com/reown-com/appkit-react-native/pull/625) [`2bd2124`](https://github.com/reown-com/appkit-react-native/commit/2bd21249f2f44c4dcebfce52d180ae09443789da) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - fix(wagmi): tell wagmi when the wallet switches to a chain outside the wagmi config

  The wagmi `UniversalConnector` dropped `chainChanged` events for chains that were not
  in the wagmi config. wagmi kept the previous chain while the WalletConnect provider
  already used the new one, so requests such as `signTypedData` went out with the wrong
  `chainId`, and AppKit never showed the `UnsupportedChain` view. The connector now
  forwards every EVM chain change to wagmi, like wagmi's own `walletConnect` connector:
  `useAccount()` returns `chain: undefined` with the new `chainId`, and AppKit asks the
  user to switch to a supported network. Non-EVM chain references from the shared
  provider (Solana, Bitcoin) are still ignored.

  Note: when the wallet is on a chain that isn't in your wagmi config, `useAccount().chain`
  is now `undefined` (it used to keep the previous chain). Check it before reading
  `chain.id` or `chain.name`.

- [#625](https://github.com/reown-com/appkit-react-native/pull/625) [`2bd2124`](https://github.com/reown-com/appkit-react-native/commit/2bd21249f2f44c4dcebfce52d180ae09443789da) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - fix(ui): show full wallet name in wallet list, truncated with ellipsis

- [#643](https://github.com/reown-com/appkit-react-native/pull/643) [`c9be274`](https://github.com/reown-com/appkit-react-native/commit/c9be2740c3a3ce0dc9f8ce260a0adfb7c10becde) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - fix: trim the wallet search and treat WalletConnect's user rejection codes as rejections

  `ApiController.searchWallet` sent the search text as typed, so `'  rainbow  '` was a
  different query from `'rainbow'` and could return no results. The text is now trimmed
  before the request; a search that is only spaces sends no filter, like an empty search.
  `ErrorUtil.isUserRejectedRequestError` only recognised the codes 4001 and 5002, so a
  wallet that declined with WalletConnect's `USER_REJECTED` (5000) and a custom message was
  shown as a generic error instead of a declined request. It now also recognises 5000,
  5001 (user rejected chains) and 5003 (user rejected events), the rest of WalletConnect's
  "Rejected (User)" reason codes.

- [#625](https://github.com/reown-com/appkit-react-native/pull/625) [`2bd2124`](https://github.com/reown-com/appkit-react-native/commit/2bd21249f2f44c4dcebfce52d180ae09443789da) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - chore(deps): update WalletConnect to 2.26.2 and speed up the installed wallets check

  - `@walletconnect/universal-provider` is now 2.26.2. `@walletconnect/utils` no longer loads `ox`'s BLS module and `@noble/curves/bls12-381` at startup, so React Native apps do less work at launch.
  - Improved the performance of the installed wallets check: AppKit now checks all wallets with a single `getInstalledApps` call from `@walletconnect/react-native-compat` (2.26.2 or later) instead of one `isAppInstalled` call per wallet, which cuts the time to find installed wallets, most noticeably on Android. With an older compat version, or where it isn't available (e.g. Expo Go), AppKit falls back to the previous per-wallet check. Upgrade `@walletconnect/react-native-compat` to 2.26.2 to get the faster check.
  - SIWX one-click auth uses the SIWX message URI when the wallet's Cacao payload has no `aud`, since `aud` is optional in the newer WalletConnect types.

- [#654](https://github.com/reown-com/appkit-react-native/pull/654) [`71c15ac`](https://github.com/reown-com/appkit-react-native/commit/71c15ac71743c0191f165e62a09aa0f91488edd9) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - fix(appkit): use the wallet connected last when an older session was left behind

  When an older WalletConnect session was never ended, WalletConnect restored
  it on the next launch instead of the wallet the user connected last. The app
  then showed the old wallet and sent requests to it while opening the new one,
  which never got them. AppKit now uses the newest session and ends the older
  ones, both on launch and when a new wallet connects.

- [#625](https://github.com/reown-com/appkit-react-native/pull/625) [`2bd2124`](https://github.com/reown-com/appkit-react-native/commit/2bd21249f2f44c4dcebfce52d180ae09443789da) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - fix: the WalletConnect connecting view no longer starts a second connection while one is still waiting for its pairing URI, and ignores failures from attempts that a newer one replaced. Only a rejection from the wallet reads as "Connection declined"; other failures show "Connection error". The connection error is also cleared when the WalletConnect state is reset.

- Updated dependencies [[`2bd2124`](https://github.com/reown-com/appkit-react-native/commit/2bd21249f2f44c4dcebfce52d180ae09443789da), [`2bd2124`](https://github.com/reown-com/appkit-react-native/commit/2bd21249f2f44c4dcebfce52d180ae09443789da), [`2bd2124`](https://github.com/reown-com/appkit-react-native/commit/2bd21249f2f44c4dcebfce52d180ae09443789da), [`2bd2124`](https://github.com/reown-com/appkit-react-native/commit/2bd21249f2f44c4dcebfce52d180ae09443789da), [`46790d3`](https://github.com/reown-com/appkit-react-native/commit/46790d398d52b0638dff26bd08047ddb7acc3191), [`2bd2124`](https://github.com/reown-com/appkit-react-native/commit/2bd21249f2f44c4dcebfce52d180ae09443789da), [`bb7943c`](https://github.com/reown-com/appkit-react-native/commit/bb7943cce2cd381be89ab2ac094115c35c70735e), [`2bd2124`](https://github.com/reown-com/appkit-react-native/commit/2bd21249f2f44c4dcebfce52d180ae09443789da), [`3a296b4`](https://github.com/reown-com/appkit-react-native/commit/3a296b4ed5245fd93581f160b6e3b6b55a71e553), [`2bd2124`](https://github.com/reown-com/appkit-react-native/commit/2bd21249f2f44c4dcebfce52d180ae09443789da), [`49eef41`](https://github.com/reown-com/appkit-react-native/commit/49eef41b85d382d344e8aa1bc09dcccdb5c841ac), [`2bd2124`](https://github.com/reown-com/appkit-react-native/commit/2bd21249f2f44c4dcebfce52d180ae09443789da), [`37ee5da`](https://github.com/reown-com/appkit-react-native/commit/37ee5da16df1e36f40ddac719a9f50c0898f143f), [`b531d85`](https://github.com/reown-com/appkit-react-native/commit/b531d85af4d5b90e42c2d25cdc59738c53fab540), [`79b5864`](https://github.com/reown-com/appkit-react-native/commit/79b5864c87864b1d9150b4a54c6dbc62b64fa334), [`f89bb67`](https://github.com/reown-com/appkit-react-native/commit/f89bb67a97ffabd5d665e7ce62118a52fbf95218), [`2bd2124`](https://github.com/reown-com/appkit-react-native/commit/2bd21249f2f44c4dcebfce52d180ae09443789da), [`12d6850`](https://github.com/reown-com/appkit-react-native/commit/12d685099302f32eb46fca8c7fcb0906d205c79b), [`cfe3de1`](https://github.com/reown-com/appkit-react-native/commit/cfe3de17bb19272a94682bcf278421b10b4ed19e), [`11c3ebe`](https://github.com/reown-com/appkit-react-native/commit/11c3ebe7763704b47bd425e7474840793c48a6b0), [`2bd2124`](https://github.com/reown-com/appkit-react-native/commit/2bd21249f2f44c4dcebfce52d180ae09443789da), [`2bd2124`](https://github.com/reown-com/appkit-react-native/commit/2bd21249f2f44c4dcebfce52d180ae09443789da), [`2bd2124`](https://github.com/reown-com/appkit-react-native/commit/2bd21249f2f44c4dcebfce52d180ae09443789da), [`2bd2124`](https://github.com/reown-com/appkit-react-native/commit/2bd21249f2f44c4dcebfce52d180ae09443789da), [`2bd2124`](https://github.com/reown-com/appkit-react-native/commit/2bd21249f2f44c4dcebfce52d180ae09443789da), [`eccf7dc`](https://github.com/reown-com/appkit-react-native/commit/eccf7dcc1af4d6ca5e0e54adfef0608104a186e8), [`2bd2124`](https://github.com/reown-com/appkit-react-native/commit/2bd21249f2f44c4dcebfce52d180ae09443789da), [`55b849e`](https://github.com/reown-com/appkit-react-native/commit/55b849ecefe59e74ae5eb23d6fec6782a1889274), [`4b1e0e9`](https://github.com/reown-com/appkit-react-native/commit/4b1e0e98dde8bd8468bd025a5b9ae4c48dba122d), [`d300240`](https://github.com/reown-com/appkit-react-native/commit/d300240b9e08a3d91ec11a663df3583b274f9cd6), [`2bd2124`](https://github.com/reown-com/appkit-react-native/commit/2bd21249f2f44c4dcebfce52d180ae09443789da), [`2bd2124`](https://github.com/reown-com/appkit-react-native/commit/2bd21249f2f44c4dcebfce52d180ae09443789da), [`2c43c71`](https://github.com/reown-com/appkit-react-native/commit/2c43c71ce8af43123a9d339451679dbdd8172288), [`2bd2124`](https://github.com/reown-com/appkit-react-native/commit/2bd21249f2f44c4dcebfce52d180ae09443789da), [`2bd2124`](https://github.com/reown-com/appkit-react-native/commit/2bd21249f2f44c4dcebfce52d180ae09443789da), [`c9be274`](https://github.com/reown-com/appkit-react-native/commit/c9be2740c3a3ce0dc9f8ce260a0adfb7c10becde), [`2bd2124`](https://github.com/reown-com/appkit-react-native/commit/2bd21249f2f44c4dcebfce52d180ae09443789da), [`71c15ac`](https://github.com/reown-com/appkit-react-native/commit/71c15ac71743c0191f165e62a09aa0f91488edd9), [`2bd2124`](https://github.com/reown-com/appkit-react-native/commit/2bd21249f2f44c4dcebfce52d180ae09443789da)]:
  - @reown/appkit-common-react-native@2.1.0

## 2.0.6

### Patch Changes

- [#574](https://github.com/reown-com/appkit-react-native/pull/574) [`7201173`](https://github.com/reown-com/appkit-react-native/commit/7201173564cccc7182fa226bc7596a75a959404b) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - fix(core): load wallet & network images on React Native

  `FetchUtil.fetchImage` built its data URL with `response.blob()` + `FileReader`,
  but on React Native `fetch(...).blob()` throws "Creating blobs from 'ArrayBuffer'
  and 'ArrayBufferView' are not supported" for binary responses — so wallet and
  network images silently failed to load (placeholders only). Read the bytes via
  `response.arrayBuffer()` and base64-encode them into the data URL instead, using
  a dependency-free encoder (RN guarantees neither `Buffer` nor `btoa`).

- Updated dependencies [[`7201173`](https://github.com/reown-com/appkit-react-native/commit/7201173564cccc7182fa226bc7596a75a959404b)]:
  - @reown/appkit-react-native@2.0.6
  - @reown/appkit-common-react-native@2.0.6

## 2.0.5

### Patch Changes

- [#566](https://github.com/reown-com/appkit-react-native/pull/566) [`b3c8126`](https://github.com/reown-com/appkit-react-native/commit/b3c8126258a2a543b3c6bd0db93341f21a565387) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - chore: pin peer dependency version ranges

- Updated dependencies [[`b3c8126`](https://github.com/reown-com/appkit-react-native/commit/b3c8126258a2a543b3c6bd0db93341f21a565387)]:
  - @reown/appkit-react-native@2.0.5
  - @reown/appkit-common-react-native@2.0.5

## 2.0.4

### Patch Changes

- [#558](https://github.com/reown-com/appkit-react-native/pull/558) [`85ea6a9`](https://github.com/reown-com/appkit-react-native/commit/85ea6a9a1ac8f2f934cc1afd67b39e530fd2d6e8) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - feat: add `logger` option to `createAppKit` for controlling `@walletconnect/universal-provider` log output. Accepts a log level (`'silent' | 'fatal' | 'error' | 'warn' | 'info' | 'debug' | 'trace'`). When omitted, WalletConnect's default logging is preserved.

- Updated dependencies [[`85ea6a9`](https://github.com/reown-com/appkit-react-native/commit/85ea6a9a1ac8f2f934cc1afd67b39e530fd2d6e8)]:
  - @reown/appkit-react-native@2.0.4
  - @reown/appkit-common-react-native@2.0.4

## 2.0.3

### Patch Changes

- [#549](https://github.com/reown-com/appkit-react-native/pull/549) [`4af3f58`](https://github.com/reown-com/appkit-react-native/commit/4af3f5837efa776203db2bcf988792b7778aafc2) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - fix: add modalContentWrapper prop to work around Expo Router modal layering issues

- Updated dependencies [[`4af3f58`](https://github.com/reown-com/appkit-react-native/commit/4af3f5837efa776203db2bcf988792b7778aafc2)]:
  - @reown/appkit-common-react-native@2.0.3
  - @reown/appkit-react-native@2.0.3

## 2.0.2

### Patch Changes

- [#501](https://github.com/reown-com/appkit-react-native/pull/501) [`5308d3c`](https://github.com/reown-com/appkit-react-native/commit/5308d3c0c02d7e516c3c689bd66308b6d6f6cf7d) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - fix: renew uri after failure

- [#530](https://github.com/reown-com/appkit-react-native/pull/530) [`2101e80`](https://github.com/reown-com/appkit-react-native/commit/2101e803ebab4de9c33aa721c0501e12eb49627c) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - feat: support custom wagmi connectors in WagmiAdapter constructor

- [#497](https://github.com/reown-com/appkit-react-native/pull/497) [`5b8eb47`](https://github.com/reown-com/appkit-react-native/commit/5b8eb479880eda9c6d799692f5f48153111d16ad) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - chore: round logo from qr code + added borderWidth 0 to card component

- [#519](https://github.com/reown-com/appkit-react-native/pull/519) [`31a73c5`](https://github.com/reown-com/appkit-react-native/commit/31a73c568100e91e3159a270b496b630460e9098) Thanks [@normanzb](https://github.com/normanzb)! - fix: in EventsController, set `NotifyInSync` to true to avoid omitting events

- [#504](https://github.com/reown-com/appkit-react-native/pull/504) [`43a068e`](https://github.com/reown-com/appkit-react-native/commit/43a068e14b84f73c70877268d2dac91a5060c094) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - fix: refactors the theme management logic to introduce a clearer separation between system theme and user-defined default theme

- [#499](https://github.com/reown-com/appkit-react-native/pull/499) [`7d078de`](https://github.com/reown-com/appkit-react-native/commit/7d078de2fb99eedbec13d16eba42a8ce1d3843c7) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - chore: added useAppKitTheme hook

- [#495](https://github.com/reown-com/appkit-react-native/pull/495) [`474a544`](https://github.com/reown-com/appkit-react-native/commit/474a544f8b32e11db3647353d544dfefa8795654) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - chore: updated the switchNetwork to accept a CAIP network ID string

- [#489](https://github.com/reown-com/appkit-react-native/pull/489) [`b2e4801`](https://github.com/reown-com/appkit-react-native/commit/b2e48012c76e9d7aef88fe216ee11709effe0ab8) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - chore: export account list on useAccount hook

- [#498](https://github.com/reown-com/appkit-react-native/pull/498) [`fd620bd`](https://github.com/reown-com/appkit-react-native/commit/fd620bda62118fc0da0b85971c6ed80c9d084592) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - fix: useAccount hook now returns empty array if appkit is not connected

- Updated dependencies [[`5308d3c`](https://github.com/reown-com/appkit-react-native/commit/5308d3c0c02d7e516c3c689bd66308b6d6f6cf7d), [`5b8eb47`](https://github.com/reown-com/appkit-react-native/commit/5b8eb479880eda9c6d799692f5f48153111d16ad), [`31a73c5`](https://github.com/reown-com/appkit-react-native/commit/31a73c568100e91e3159a270b496b630460e9098), [`43a068e`](https://github.com/reown-com/appkit-react-native/commit/43a068e14b84f73c70877268d2dac91a5060c094), [`7d078de`](https://github.com/reown-com/appkit-react-native/commit/7d078de2fb99eedbec13d16eba42a8ce1d3843c7), [`474a544`](https://github.com/reown-com/appkit-react-native/commit/474a544f8b32e11db3647353d544dfefa8795654), [`b2e4801`](https://github.com/reown-com/appkit-react-native/commit/b2e48012c76e9d7aef88fe216ee11709effe0ab8), [`fd620bd`](https://github.com/reown-com/appkit-react-native/commit/fd620bda62118fc0da0b85971c6ed80c9d084592)]:
  - @reown/appkit-react-native@2.0.2
  - @reown/appkit-common-react-native@2.0.2

## 2.0.1

### Major Changes

- **MULTICHAIN SUPPORT**: Complete architectural overhaul introducing comprehensive multichain support for EVM-compatible chains, Solana, Bitcoin, and more blockchain ecosystems coming soon.

- **SIWX AUTHENTICATION**: Introducing "Sign In With X" feature enabling decentralized authentication across multiple blockchain networks following CAIP-122 standard.

### Added

- **Core Multichain Architecture**:

  - New `@reown/appkit-react-native` core library as the central hub for managing multichain connections, adapters, and events
  - Modular adapter system with dedicated packages for different blockchain ecosystems:
    - `@reown/appkit-ethers-react-native` - EVM support via Ethers.js
    - `@reown/appkit-wagmi-react-native` - EVM support via Wagmi
    - `@reown/appkit-solana-react-native` - Native Solana blockchain support
    - `@reown/appkit-bitcoin-react-native` - Native Bitcoin blockchain support

- **SIWX (Sign In With X) Authentication**:

  - Chain-agnostic authentication framework supporting Ethereum, Polygon, Solana, and more
  - Plugin-based architecture with `siwx` parameter in `createAppKit` configuration
  - **Reown Authentication**: Cloud-managed SIWX sessions with Dashboard integration
  - **Custom Implementation**: `DefaultSIWX` scaffold for custom authentication flows
  - Automatic signature prompts and session management across network switches
  - Session persistence and automatic sign-in for returning users
  - Compliance with CAIP-122 standard for blockchain-based authentication

- **Enhanced Social Login**:

  - **Google Authentication**: Added missing Google social login provider
  - Complete social authentication suite now includes Google, Apple, Facebook, GitHub, Discord, and more

- **Enhanced Configuration**:
  - New `createAppKit` factory function with centralized configuration
  - `adapters` array for pluggable blockchain support
  - `siwx` configuration for authentication setup

### Changed

- ⚠️ **BREAKING: Initialization Process**:
- Replaced monolithic package imports with modular adapter system
- `createAppKit` now requires `adapters` and `networks` arrays instead of chain-specific configs
- `createAppKit` now requires `storage` to handles data persistence
- Configuration moved from adapter-specific functions to centralized `AppKitConfig`

- ⚠️ **BREAKING: Package Structure**:
- Primary entry point changed from `@reown/appkit-wagmi-react-native` or `@reown/appkit-ethers-react-native` to `@reown/appkit-react-native`
- Chain-specific packages now serve as adapters rather than primary libraries
- All hooks and components now imported from `@reown/appkit-react-native`

- ⚠️ **BREAKING: Provider Setup**:
- New `AppKitProvider` wrapper required for all applications
- Wagmi users must now access config via `wagmiAdapter.wagmiConfig`
- Enhanced provider hierarchy supporting multiple blockchain contexts

- **Configuration Options**:
  - `defaultChain` renamed to `defaultNetwork`
  - `chainImages` renamed to `networkImages`
  - New `tokens` property for cross-chain token balance display
  - New `siwx` property for authentication configuration
  - Enhanced metadata and project configuration options

### Deprecated

- **SIWE Authentication**:

  - **SIWE Configuration**: Deprecated in favor of new SIWX authentication system
  - Legacy SIWE setup methods - Use `siwx` parameter with SIWX providers instead

- **Hooks**:
  - `useDisconnect()` - Use `const { disconnect } = useAppKit()` instead
  - All hooks now available from core package

### Migration Required

This is a major release requiring migration for existing applications.

For detailed migration instructions, see: [Migration Guide](https://docs.reown.com/appkit/react-native/core/migration-multichain)

### Documentation

- [Installation Guide](https://docs.reown.com/appkit/react-native/core/installation) for multichain setup
- [Migration Guide](https://docs.reown.com/appkit/react-native/core/migration-multichain) for v2 upgrade
- [SIWX Authentication Guide](https://docs.reown.com/appkit/react-native/core/siwx)

## 2.0.0-alpha.6

### Patch Changes

- [#338](https://github.com/reown-com/appkit-react-native/pull/338) [`53ff4fa`](https://github.com/reown-com/appkit-react-native/commit/53ff4fa9b1ee1531dd34c57f29c9f2f6edcd2e4d) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - chore: bump alpha

- Updated dependencies [[`53ff4fa`](https://github.com/reown-com/appkit-react-native/commit/53ff4fa9b1ee1531dd34c57f29c9f2f6edcd2e4d)]:
  - @reown/appkit-react-native@2.0.0-alpha.6
  - @reown/appkit-common-react-native@2.0.0-alpha.6

## 2.0.0-alpha.5

### Patch Changes

- [#338](https://github.com/reown-com/appkit-react-native/pull/338) [`59385df`](https://github.com/reown-com/appkit-react-native/commit/59385dffb15556f9c500dea9b2abfacd63251a6b) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - bump alpha

- Updated dependencies [[`59385df`](https://github.com/reown-com/appkit-react-native/commit/59385dffb15556f9c500dea9b2abfacd63251a6b)]:
  - @reown/appkit-react-native@2.0.0-alpha.5
  - @reown/appkit-common-react-native@2.0.0-alpha.5
  - @reown/appkit-siwe-react-native@2.0.0-alpha.5

## 2.0.0-alpha.4

### Patch Changes

- [#338](https://github.com/reown-com/appkit-react-native/pull/338) [`cd02dbd`](https://github.com/reown-com/appkit-react-native/commit/cd02dbdfc765a05029c1eee2ab32fe365799867d) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - chore: v2 alpha.4

- Updated dependencies [[`cd02dbd`](https://github.com/reown-com/appkit-react-native/commit/cd02dbdfc765a05029c1eee2ab32fe365799867d)]:
  - @reown/appkit-react-native@2.0.0-alpha.4
  - @reown/appkit-common-react-native@2.0.0-alpha.4
  - @reown/appkit-siwe-react-native@2.0.0-alpha.4

## 2.0.0-alpha.3

### Patch Changes

- [#360](https://github.com/reown-com/appkit-react-native/pull/360) [`f39727b`](https://github.com/reown-com/appkit-react-native/commit/f39727b4785f1c14affa016f72078f531f728297) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - chore: bump alpha

- Updated dependencies [[`f39727b`](https://github.com/reown-com/appkit-react-native/commit/f39727b4785f1c14affa016f72078f531f728297)]:
  - @reown/appkit-react-native@2.0.0-alpha.3
  - @reown/appkit-common-react-native@2.0.0-alpha.3
  - @reown/appkit-siwe-react-native@2.0.0-alpha.3

## 2.0.0-alpha.1

### Patch Changes

- f39727b: chore: bump alpha
- Updated dependencies [f39727b]
  - @reown/appkit-scaffold-utils-react-native@2.0.0-alpha.1
  - @reown/appkit-react-native@2.0.0-alpha.1
  - @reown/appkit-common-react-native@2.0.0-alpha.1
  - @reown/appkit-siwe-react-native@2.0.0-alpha.1

## 1.3.2

### Patch Changes

- [#442](https://github.com/reown-com/appkit-react-native/pull/442) [`4e34173`](https://github.com/reown-com/appkit-react-native/commit/4e3417386473023d102455446a4067a359560cc2) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - chore: Update License to the Reown Community License

- Updated dependencies [[`4e34173`](https://github.com/reown-com/appkit-react-native/commit/4e3417386473023d102455446a4067a359560cc2)]:
  - @reown/appkit-scaffold-utils-react-native@1.3.2
  - @reown/appkit-scaffold-react-native@1.3.2
  - @reown/appkit-common-react-native@1.3.2
  - @reown/appkit-siwe-react-native@1.3.2

## 1.3.1

### Patch Changes

- [#419](https://github.com/reown-com/appkit-react-native/pull/419) [`0d087ef`](https://github.com/reown-com/appkit-react-native/commit/0d087efc6971c0ad9445b565ca51f709f78ac4cf) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - fix: correctly set approved networks and support all networks flag

- [#423](https://github.com/reown-com/appkit-react-native/pull/423) [`30847f7`](https://github.com/reown-com/appkit-react-native/commit/30847f7af9fc9758248c848cc97078fe67f61ee5) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - fix: show network images correctly

- Updated dependencies [[`0d087ef`](https://github.com/reown-com/appkit-react-native/commit/0d087efc6971c0ad9445b565ca51f709f78ac4cf), [`30847f7`](https://github.com/reown-com/appkit-react-native/commit/30847f7af9fc9758248c848cc97078fe67f61ee5)]:
  - @reown/appkit-scaffold-react-native@1.3.1
  - @reown/appkit-common-react-native@1.3.1
  - @reown/appkit-scaffold-utils-react-native@1.3.1
  - @reown/appkit-siwe-react-native@1.3.1

## 1.3.0

### Minor Changes

- [#395](https://github.com/reown-com/appkit-react-native/pull/395) [`922524d`](https://github.com/reown-com/appkit-react-native/commit/922524de7a93184a654054c0e7042c51bbda5aa3) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - feat: added onramp feature

### Patch Changes

- [#395](https://github.com/reown-com/appkit-react-native/pull/395) [`922524d`](https://github.com/reown-com/appkit-react-native/commit/922524de7a93184a654054c0e7042c51bbda5aa3) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - fix: switch universal account type

- [#395](https://github.com/reown-com/appkit-react-native/pull/395) [`922524d`](https://github.com/reown-com/appkit-react-native/commit/922524de7a93184a654054c0e7042c51bbda5aa3) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - chore: bump ethereum-provider version to 2.21.5

- [#395](https://github.com/reown-com/appkit-react-native/pull/395) [`922524d`](https://github.com/reown-com/appkit-react-native/commit/922524de7a93184a654054c0e7042c51bbda5aa3) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - chore: update cloud.reown.com to dashboard.reown.com

- Updated dependencies [[`922524d`](https://github.com/reown-com/appkit-react-native/commit/922524de7a93184a654054c0e7042c51bbda5aa3), [`922524d`](https://github.com/reown-com/appkit-react-native/commit/922524de7a93184a654054c0e7042c51bbda5aa3), [`922524d`](https://github.com/reown-com/appkit-react-native/commit/922524de7a93184a654054c0e7042c51bbda5aa3), [`922524d`](https://github.com/reown-com/appkit-react-native/commit/922524de7a93184a654054c0e7042c51bbda5aa3)]:
  - @reown/appkit-scaffold-react-native@1.3.0
  - @reown/appkit-common-react-native@1.3.0
  - @reown/appkit-siwe-react-native@1.3.0
  - @reown/appkit-scaffold-utils-react-native@1.3.0

## 1.2.6

### Patch Changes

- [#361](https://github.com/reown-com/appkit-react-native/pull/361) [`fc2fda7`](https://github.com/reown-com/appkit-react-native/commit/fc2fda728443965578c3d471f928d4604adda55c) Thanks [@devin-ai-integration](https://github.com/apps/devin-ai-integration)! - Update author field in package.json files to use Discord link

- [#369](https://github.com/reown-com/appkit-react-native/pull/369) [`5e95cb1`](https://github.com/reown-com/appkit-react-native/commit/5e95cb1e6d783ebe1d4c5a64d23c365a13320c95) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - chore: replace internal URL usage with custom logic to avoid polyfill issues

- [#375](https://github.com/reown-com/appkit-react-native/pull/375) [`ae8a386`](https://github.com/reown-com/appkit-react-native/commit/ae8a386a7ad3ffac78281491b82e2a9b31c418ff) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - fix: disable layout animations on ios new arch projects

- [#368](https://github.com/reown-com/appkit-react-native/pull/368) [`c425b73`](https://github.com/reown-com/appkit-react-native/commit/c425b738fcb934f23bbc7b5a10043b4ce7546e91) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - chore: bump valtio to 1.13.2

- Updated dependencies [[`fc2fda7`](https://github.com/reown-com/appkit-react-native/commit/fc2fda728443965578c3d471f928d4604adda55c), [`5e95cb1`](https://github.com/reown-com/appkit-react-native/commit/5e95cb1e6d783ebe1d4c5a64d23c365a13320c95), [`ae8a386`](https://github.com/reown-com/appkit-react-native/commit/ae8a386a7ad3ffac78281491b82e2a9b31c418ff), [`c425b73`](https://github.com/reown-com/appkit-react-native/commit/c425b738fcb934f23bbc7b5a10043b4ce7546e91)]:
  - @reown/appkit-common-react-native@1.2.6
  - @reown/appkit-scaffold-utils-react-native@1.2.6
  - @reown/appkit-scaffold-react-native@1.2.6
  - @reown/appkit-siwe-react-native@1.2.6

## 1.2.5

### Patch Changes

- [#354](https://github.com/reown-com/appkit-react-native/pull/354) [`cb8ad43`](https://github.com/reown-com/appkit-react-native/commit/cb8ad43a859ea5ae7b8bf9febb2442a83d24ff59) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - fix: set empty required chains for connections + updated ethereum provider version

- [#355](https://github.com/reown-com/appkit-react-native/pull/355) [`279cb47`](https://github.com/reown-com/appkit-react-native/commit/279cb4741789d4a44506d99b4e11d2cdc685e178) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - fix: solved issue with apple login on iOS

- Updated dependencies [[`cb8ad43`](https://github.com/reown-com/appkit-react-native/commit/cb8ad43a859ea5ae7b8bf9febb2442a83d24ff59), [`279cb47`](https://github.com/reown-com/appkit-react-native/commit/279cb4741789d4a44506d99b4e11d2cdc685e178)]:
  - @reown/appkit-scaffold-react-native@1.2.5
  - @reown/appkit-common-react-native@1.2.5
  - @reown/appkit-scaffold-utils-react-native@1.2.5
  - @reown/appkit-siwe-react-native@1.2.5

## 1.2.4

### Patch Changes

- [#337](https://github.com/reown-com/appkit-react-native/pull/337) [`c121ae3`](https://github.com/reown-com/appkit-react-native/commit/c121ae3d52cb134e695df44d53eb548c1c934a14) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - fix: disable coverscreen on root modal to solve issues with expo-router

- Updated dependencies [[`c121ae3`](https://github.com/reown-com/appkit-react-native/commit/c121ae3d52cb134e695df44d53eb548c1c934a14)]:
  - @reown/appkit-scaffold-react-native@1.2.4
  - @reown/appkit-common-react-native@1.2.4
  - @reown/appkit-scaffold-utils-react-native@1.2.4
  - @reown/appkit-siwe-react-native@1.2.4

## 1.2.3

### Patch Changes

- [#322](https://github.com/reown-com/appkit-react-native/pull/322) [`e0b59fb`](https://github.com/reown-com/appkit-react-native/commit/e0b59fb217fab570efc876265d13647844bb79d2) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - fix: clear balance if the sdk fails to get it

- [#327](https://github.com/reown-com/appkit-react-native/pull/327) [`bdc0388`](https://github.com/reown-com/appkit-react-native/commit/bdc038847695f45ed2e5b88f70fdec4ae17abcf7) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - fix: deduplicate wallets in all wallet list

- [#331](https://github.com/reown-com/appkit-react-native/pull/331) [`c75e94a`](https://github.com/reown-com/appkit-react-native/commit/c75e94ae97d2e7b5017a2fa879a58fb1d3a03821) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - fix: solved issue with wallet page loaders

- Updated dependencies [[`e0b59fb`](https://github.com/reown-com/appkit-react-native/commit/e0b59fb217fab570efc876265d13647844bb79d2), [`bdc0388`](https://github.com/reown-com/appkit-react-native/commit/bdc038847695f45ed2e5b88f70fdec4ae17abcf7), [`c75e94a`](https://github.com/reown-com/appkit-react-native/commit/c75e94ae97d2e7b5017a2fa879a58fb1d3a03821)]:
  - @reown/appkit-common-react-native@1.2.3
  - @reown/appkit-scaffold-react-native@1.2.3
  - @reown/appkit-scaffold-utils-react-native@1.2.3
  - @reown/appkit-siwe-react-native@1.2.3

## 1.2.2

### Patch Changes

- [#316](https://github.com/reown-com/appkit-react-native/pull/316) [`f3f4f37`](https://github.com/reown-com/appkit-react-native/commit/f3f4f3754673e0e85c110f41d9c77e27e30caa68) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - fix: load transactions when needed

- [#312](https://github.com/reown-com/appkit-react-native/pull/312) [`52484c4`](https://github.com/reown-com/appkit-react-native/commit/52484c4ee17d7651c966d7fe939c51a7af516c14) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - fix: show wallet info in useWalletInfo hook for ethers and ethers5

- [#314](https://github.com/reown-com/appkit-react-native/pull/314) [`d3a9604`](https://github.com/reown-com/appkit-react-native/commit/d3a9604b59fd177465fbf5b04ee3c26200e40384) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - fix: improved state array updates in connection and router controllers

- [#315](https://github.com/reown-com/appkit-react-native/pull/315) [`19e17ef`](https://github.com/reown-com/appkit-react-native/commit/19e17ef9b85e4d81f424438d83c3f3c89dd80c92) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - chore: send expo info in useragent

- Updated dependencies [[`f3f4f37`](https://github.com/reown-com/appkit-react-native/commit/f3f4f3754673e0e85c110f41d9c77e27e30caa68), [`52484c4`](https://github.com/reown-com/appkit-react-native/commit/52484c4ee17d7651c966d7fe939c51a7af516c14), [`d3a9604`](https://github.com/reown-com/appkit-react-native/commit/d3a9604b59fd177465fbf5b04ee3c26200e40384), [`19e17ef`](https://github.com/reown-com/appkit-react-native/commit/19e17ef9b85e4d81f424438d83c3f3c89dd80c92)]:
  - @reown/appkit-scaffold-utils-react-native@1.2.2
  - @reown/appkit-scaffold-react-native@1.2.2
  - @reown/appkit-common-react-native@1.2.2
  - @reown/appkit-siwe-react-native@1.2.2

## 1.2.1

### Patch Changes

- [#308](https://github.com/reown-com/appkit-react-native/pull/308) [`cdc1af3`](https://github.com/reown-com/appkit-react-native/commit/cdc1af3878a9193b34c530d2a867397941ed0bbf) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - chore: added event subscription hook

- [#307](https://github.com/reown-com/appkit-react-native/pull/307) [`bec3342`](https://github.com/reown-com/appkit-react-native/commit/bec3342e41d80a93e6eb5fca4883d97dd7dc64c2) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - fix: changed condition for initial modal loading

- Updated dependencies [[`cdc1af3`](https://github.com/reown-com/appkit-react-native/commit/cdc1af3878a9193b34c530d2a867397941ed0bbf), [`bec3342`](https://github.com/reown-com/appkit-react-native/commit/bec3342e41d80a93e6eb5fca4883d97dd7dc64c2)]:
  - @reown/appkit-scaffold-react-native@1.2.1
  - @reown/appkit-common-react-native@1.2.1
  - @reown/appkit-scaffold-utils-react-native@1.2.1
  - @reown/appkit-siwe-react-native@1.2.1

## 1.2.0

### Minor Changes

- [#299](https://github.com/reown-com/appkit-react-native/pull/299) [`278023f`](https://github.com/reown-com/appkit-react-native/commit/278023fa03c4a09be4c2b2b0d2b65e86d05e589b) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - feat: swaps feature

- [#300](https://github.com/reown-com/appkit-react-native/pull/300) [`db1e2a8`](https://github.com/reown-com/appkit-react-native/commit/db1e2a88d2c263fca438a99e0020aa1b2c55e360) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - feat: added ability to change themeMode and override accent color

### Patch Changes

- fix: set loading when account data is being synced in appkit-wagmi

- Updated dependencies [[`278023f`](https://github.com/reown-com/appkit-react-native/commit/278023fa03c4a09be4c2b2b0d2b65e86d05e589b), [`db1e2a8`](https://github.com/reown-com/appkit-react-native/commit/db1e2a88d2c263fca438a99e0020aa1b2c55e360)]:
  - @reown/appkit-scaffold-react-native@1.2.0
  - @reown/appkit-common-react-native@1.2.0
  - @reown/appkit-scaffold-utils-react-native@1.2.0
  - @reown/appkit-siwe-react-native@1.2.0

## 1.1.1

### Patch Changes

- [#292](https://github.com/reown-com/appkit-react-native/pull/292) [`ff75ba8`](https://github.com/reown-com/appkit-react-native/commit/ff75ba8ce9828b85f0c38a08e0ce33e3020c48d8) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - fix: solved auth ethers connector type error

- Updated dependencies [[`ff75ba8`](https://github.com/reown-com/appkit-react-native/commit/ff75ba8ce9828b85f0c38a08e0ce33e3020c48d8)]:
  - @reown/appkit-scaffold-utils-react-native@1.1.1
  - @reown/appkit-scaffold-react-native@1.1.1
  - @reown/appkit-common-react-native@1.1.1
  - @reown/appkit-siwe-react-native@1.1.1

## 1.1.0

### Minor Changes

- [#265](https://github.com/reown-com/appkit-react-native/pull/265) [`fb85422`](https://github.com/reown-com/appkit-react-native/commit/fb85422e0d544efc21a686287d91b16a638cf99c) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - feat: social login

- [#230](https://github.com/reown-com/appkit-react-native/pull/230) [`b02a7d3`](https://github.com/reown-com/appkit-react-native/commit/b02a7d39f4c23802dd4619671fe263a2faa17775) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - feat: added wallet features for universal wallets

- [#266](https://github.com/reown-com/appkit-react-native/pull/266) [`3193c6f`](https://github.com/reown-com/appkit-react-native/commit/3193c6fac3a2d7f83f53bf982180469e23f156c4) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - feat: smart accounts for social login

### Patch Changes

- [#276](https://github.com/reown-com/appkit-react-native/pull/276) [`1fe0f3f`](https://github.com/reown-com/appkit-react-native/commit/1fe0f3fa0f96d14f63f2ffc96092b2bc239c4f92) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - fix: changed siwe imports to solve issues on some android devices

- [#273](https://github.com/reown-com/appkit-react-native/pull/273) [`aa3ba46`](https://github.com/reown-com/appkit-react-native/commit/aa3ba464c88cf38aae54b5e2185b64b513418b1b) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - fix: watch token balance

- [#268](https://github.com/reown-com/appkit-react-native/pull/268) [`0d2bae4`](https://github.com/reown-com/appkit-react-native/commit/0d2bae4a91063fc9fc6feb10e9fe780924cb670f) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - chore: removed nft tab

- [#272](https://github.com/reown-com/appkit-react-native/pull/272) [`5f7b88c`](https://github.com/reown-com/appkit-react-native/commit/5f7b88c220a312b07c1787dbd8aae2ee8d3a1120) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - chore: small changes for web

- [#274](https://github.com/reown-com/appkit-react-native/pull/274) [`f7e04d4`](https://github.com/reown-com/appkit-react-native/commit/f7e04d48a546d6c2b647abf417761d45570f11ef) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - fix: show custom wallets in all wallets view

- [#275](https://github.com/reown-com/appkit-react-native/pull/275) [`2cb59a4`](https://github.com/reown-com/appkit-react-native/commit/2cb59a46a90bea3b919f47f4be8f485d867890ef) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - fix: improved loading message in social connections

- [#262](https://github.com/reown-com/appkit-react-native/pull/262) [`19bbffd`](https://github.com/reown-com/appkit-react-native/commit/19bbffde847b8d962d30e7dedacd93a4ef0c543c) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - fix: get custom token balance if provided

- [#240](https://github.com/reown-com/appkit-react-native/pull/240) [`6f8ddfa`](https://github.com/reown-com/appkit-react-native/commit/6f8ddfa292a122356565f710de1d2daf19210369) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - fix: changed headers function in event controller

- [#267](https://github.com/reown-com/appkit-react-native/pull/267) [`37983e7`](https://github.com/reown-com/appkit-react-native/commit/37983e71f78f85bcbd6b3c1708ddb359b920319b) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - chore: bump walletconnect deps to 2.17.2 in ethers packages

- [#238](https://github.com/reown-com/appkit-react-native/pull/238) [`68dc856`](https://github.com/reown-com/appkit-react-native/commit/68dc856c4ab39ebd17e1885b8536fa3a1a391186) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - chore: updated packages info

- [#277](https://github.com/reown-com/appkit-react-native/pull/277) [`285a64b`](https://github.com/reown-com/appkit-react-native/commit/285a64bfb310913c79b1ba9a85a82387e41a63ff) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - fix: ui changes in social webview to solve android issues

- [#271](https://github.com/reown-com/appkit-react-native/pull/271) [`636285b`](https://github.com/reown-com/appkit-react-native/commit/636285bb261815b6766b78728219c7820532e150) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - fix: show error message and retry button in case wallet fetch fails

- [#289](https://github.com/reown-com/appkit-react-native/pull/289) [`047cb8e`](https://github.com/reown-com/appkit-react-native/commit/047cb8e2d4a435e1728cf1918c3754c217a60be2) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - chore: updated ethereum provider to 2.17.3

- [#269](https://github.com/reown-com/appkit-react-native/pull/269) [`f5ca754`](https://github.com/reown-com/appkit-react-native/commit/f5ca7548115d25e121931961295d822ecd13833c) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - fix: show wallet view for email wallets

- [#271](https://github.com/reown-com/appkit-react-native/pull/271) [`636285b`](https://github.com/reown-com/appkit-react-native/commit/636285bb261815b6766b78728219c7820532e150) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - feat: improved provider error handling

- Updated dependencies [[`1fe0f3f`](https://github.com/reown-com/appkit-react-native/commit/1fe0f3fa0f96d14f63f2ffc96092b2bc239c4f92), [`fb85422`](https://github.com/reown-com/appkit-react-native/commit/fb85422e0d544efc21a686287d91b16a638cf99c), [`aa3ba46`](https://github.com/reown-com/appkit-react-native/commit/aa3ba464c88cf38aae54b5e2185b64b513418b1b), [`0d2bae4`](https://github.com/reown-com/appkit-react-native/commit/0d2bae4a91063fc9fc6feb10e9fe780924cb670f), [`5f7b88c`](https://github.com/reown-com/appkit-react-native/commit/5f7b88c220a312b07c1787dbd8aae2ee8d3a1120), [`f7e04d4`](https://github.com/reown-com/appkit-react-native/commit/f7e04d48a546d6c2b647abf417761d45570f11ef), [`2cb59a4`](https://github.com/reown-com/appkit-react-native/commit/2cb59a46a90bea3b919f47f4be8f485d867890ef), [`b02a7d3`](https://github.com/reown-com/appkit-react-native/commit/b02a7d39f4c23802dd4619671fe263a2faa17775), [`19bbffd`](https://github.com/reown-com/appkit-react-native/commit/19bbffde847b8d962d30e7dedacd93a4ef0c543c), [`6f8ddfa`](https://github.com/reown-com/appkit-react-native/commit/6f8ddfa292a122356565f710de1d2daf19210369), [`37983e7`](https://github.com/reown-com/appkit-react-native/commit/37983e71f78f85bcbd6b3c1708ddb359b920319b), [`3193c6f`](https://github.com/reown-com/appkit-react-native/commit/3193c6fac3a2d7f83f53bf982180469e23f156c4), [`68dc856`](https://github.com/reown-com/appkit-react-native/commit/68dc856c4ab39ebd17e1885b8536fa3a1a391186), [`285a64b`](https://github.com/reown-com/appkit-react-native/commit/285a64bfb310913c79b1ba9a85a82387e41a63ff), [`636285b`](https://github.com/reown-com/appkit-react-native/commit/636285bb261815b6766b78728219c7820532e150), [`047cb8e`](https://github.com/reown-com/appkit-react-native/commit/047cb8e2d4a435e1728cf1918c3754c217a60be2), [`f5ca754`](https://github.com/reown-com/appkit-react-native/commit/f5ca7548115d25e121931961295d822ecd13833c), [`636285b`](https://github.com/reown-com/appkit-react-native/commit/636285bb261815b6766b78728219c7820532e150)]:
  - @reown/appkit-scaffold-utils-react-native@1.1.0
  - @reown/appkit-scaffold-react-native@1.1.0
  - @reown/appkit-common-react-native@1.1.0
  - @reown/appkit-siwe-react-native@1.1.0

## 1.0.2

### Patch Changes

- [#260](https://github.com/reown-com/appkit-react-native/pull/260) [`d5c55ed`](https://github.com/reown-com/appkit-react-native/commit/d5c55eda869ff874f44770110f2381d144d2c3b4) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - fix: changed init config of email provider

- Updated dependencies [[`d5c55ed`](https://github.com/reown-com/appkit-react-native/commit/d5c55eda869ff874f44770110f2381d144d2c3b4)]:
  - @reown/appkit-common-react-native@1.0.2
  - @reown/appkit-scaffold-react-native@1.0.2
  - @reown/appkit-scaffold-utils-react-native@1.0.2
  - @reown/appkit-siwe-react-native@1.0.2

## 1.0.1

### Patch Changes

- [#257](https://github.com/reown-com/appkit-react-native/pull/257) [`4b1ce96`](https://github.com/reown-com/appkit-react-native/commit/4b1ce966d087b7bf79efdda7d3e63bd89e5b9433) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - fix: added timeout for secure site

- [#259](https://github.com/reown-com/appkit-react-native/pull/259) [`656ed84`](https://github.com/reown-com/appkit-react-native/commit/656ed849754ad90dbb51b4e7a79183ccf8ae11de) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - fix: changed siwe import package

- Updated dependencies [[`4b1ce96`](https://github.com/reown-com/appkit-react-native/commit/4b1ce966d087b7bf79efdda7d3e63bd89e5b9433), [`656ed84`](https://github.com/reown-com/appkit-react-native/commit/656ed849754ad90dbb51b4e7a79183ccf8ae11de)]:
  - @reown/appkit-common-react-native@1.0.1
  - @reown/appkit-scaffold-react-native@1.0.1
  - @reown/appkit-scaffold-utils-react-native@1.0.1
  - @reown/appkit-siwe-react-native@1.0.1
