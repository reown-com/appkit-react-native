# AppKit React Native SDK

Multichain web3 SDK by Reown that connects React Native apps to wallets (WalletConnect plus custom connectors like Coinbase and Phantom) on EVM, Solana and Bitcoin, with a prebuilt themeable modal.

The published SDK supports React Native >=0.72 and React >=18, while the repo and sample apps run on RN 0.88 / React 19: don't rely on APIs newer than the supported range.

Public docs (check them when changing public API behavior): https://docs.reown.com/appkit/react-native/core/installation

## Repo layout

- `packages/*` — published packages (`core`, `appkit`, `ui`, `common`, adapters `ethers` / `wagmi` / `solana` / `bitcoin`, `coinbase` connector, `cli`).
- `apps/native` — Expo sample app (`yarn ios` / `yarn android`); `apps/gallery` — Storybook for UI components.
- `examples/expo-multichain` — standalone npm app, **not** part of the yarn workspace (own `package-lock.json`), so `yarn build` / `yarn test` don't cover it.

## Architecture

- **Controllers** — Valtio state in `packages/core/src/controllers/`; views read them with `useSnapshot(ControllerState)`.
- **Adapters** implement `BlockchainAdapter` per chain family; **connectors** are wallet connection methods (`WalletConnectConnector` by default).
- Chains and accounts use CAIP ids (`eip155:1`, `eip155:1:0x...`).
- **Routing** — `RouterController` switches between views in `packages/appkit/src/views/`; route ids live in `RouterControllerState`.

## UI

Base components (`wui-*`) live in `packages/ui`; AppKit-specific views and partials (`w3m-*`) in `packages/appkit`.

1. **Use existing components** — never create custom primitives; use the `wui-*` components.
2. **Follow the theme system** — all colors come from `useTheme()`; no hardcoded hex values. Check both light and dark mode.
3. **Use FlexView** — prefer it over `View`; it supports `gap` and padding arrays (`padding={['l', 'xl', 's', 'xl']}` = [top, right, bottom, left]).
4. **Use design tokens** — spacing, border radius and typography variants are defined in `packages/ui/src/utils/ThemeUtil.ts`; don't use raw pixel values.

When building a view, copy the pattern of an existing one in `packages/appkit/src/views/`.

## Development

Running the sample app needs a Reown project ID: copy `apps/native/.env.example` to `apps/native/.env` and set `EXPO_PUBLIC_PROJECT_ID` (create one at https://dashboard.reown.com). Unit tests and builds need no setup.

**Before pushing, run** (CI runs the same checks):

```bash
yarn format
yarn lint
yarn typecheck
yarn test
```

- Unit tests live in each package's `src/__tests__/`. Run one package with `yarn workspace @reown/appkit-<name>-react-native test`.
- Read `TESTING.md` before adding Jest mocks: shared mocks go in `jest-shared-setup.ts`, package-specific ones in the package's `jest-setup.ts`. It also covers the Playwright E2E tests in `apps/native/tests/`, which CI runs on every PR.
- Maestro flows in `examples/expo-multichain/.maestro/` run locally only. Update them when you change UI labels or test IDs they rely on.

Rules:

- The SDK must work in both **Expo** and **React Native CLI** projects.
- **Keep third-party dependencies minimal** — avoid new libraries; justify any that are absolutely necessary.
- Conventional commits: `fix:`, `feat:`, `refactor:`, `docs:`, `test:`, `chore:`.
- Changesets: a changeset must list **all published packages** (they are versioned together), not only the one you changed. Exception: `@reown/appkit-react-native-cli` is versioned separately — include it only when the CLI itself changes.

## Branches and releases

- `main` is the only long-lived branch: branch from it and open PRs against it.
- Every merge to `main` updates the open `chore: version packages` PR (from `changeset-release/main`) and publishes a `canary` to npm. Merging that PR publishes the release.
- Each release gets a git tag and a GitHub Release per package (e.g. `@reown/appkit-react-native@2.0.6`).

### Hotfixes

- If `main` can be released, fix it there and merge the version PR like any release.
- Otherwise, branch `release/<major>.<minor>.x` from the release tag, merge the fix (with its changeset) into it, then run the **Hotfix Release** workflow (`.github/workflows/hotfix-release.yml`) from `main` with that branch as its `branch` input (older tags don't contain the workflow, so don't dispatch it on the branch). It versions, tests, publishes and pushes the version commit and tags.
- Its `dist-tag` input is `latest` only when the branch is the newest published line; otherwise use a tag for the line (e.g. `v2-0`). The workflow fails if `latest` would point to a version older than the current one, or if every version is already on npm.
- `dry-run` is on by default: it versions, checks and tests without publishing or pushing. Run it once, then again with `dry-run` off to publish.
- Bring the fix back to `main`: merge the whole release branch when you published with `latest` (so `main` has the bumped versions and changelogs), or cherry-pick the fix when it was an older line.

## Dependency updates / Dependabot

- Direct dependencies: bump the version in the `package.json` that declares it. Transitive ones: root `resolutions` (yarn) or `overrides` in `examples/expo-multichain`.
- Update related packages together (e.g. `storybook` and all `@storybook/*`). Patch/minor only, never major.
- Refresh lockfiles: `yarn install` at the root; `npm install` in `examples/expo-multichain`, then check it still bundles with `npx expo export`.

## Pull Requests

- Opening a PR or refreshing its description: `/pr-handoff` (`.claude/skills/pr-handoff/`), which writes the agent blocks through `/visual-recap`.
- `Why`, `Decisions`, `Worth looking at` and the Breaking change checkbox in `.github/pull_request_template.md` are author-owned. Never write them unless the author supplies or approves the exact text in the current conversation.
