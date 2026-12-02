# Code review: 2026-12-02

**Scope:** the full working tree on branch `workspace-dashboard-polish`, uncommitted changes included. Four parallel reviews covered:

- the server and API routes
- Perps onboarding
- Spot, My setups and admin
- the app shell, login and analytics

No code was changed. Items marked ✅ were checked against the source after the review. The remaining items are the reviewers' findings and were not re-checked.

**Severity:** 🔴 high · 🟠 medium · 🟡 minor · ⚡ performance

---

## 1. Security and authorization

### 🔴 ✅ S1: The Perps deposit path accepts an unproven owner
- **Where:** `server/perps-submit.ts:35-41`
- **Problem:** when `depositTxHash` is present, the only check is that the transaction's `from` equals the `setup.ownerWallet` the client sent. Nothing proves the caller owns that wallet, and nothing checks that the affiliate ID's `creatorAddress` matches it.
- **Scenario:**
  1. An attacker watches the chain for `depositForAccount` transactions.
  2. They post `/api/perps-submit` with the victim's `ownerWallet` and transaction hash, plus their own `revenueWallet` and affiliate ID.
  3. The victim's real submission then fails with a 409 conflict.
- **Fix:** require the same owner proof as the `reuseBalance` branch (lines 42-57): `submissionProof` or `authenticateWallet` with owner equal to `setup.ownerWallet`, plus `referralCodeStatus(...).creatorAddress === owner`. Do this before verifying the receipt.

### 🔴 ✅ S2: Analytics accepts a bare claimed address, and login proofs never expire
- **Where:**
  - `server/analytics.ts:84-86`
  - `server/analytics-session.ts:45-62`
  - `src/features/login/login-session.ts:49-52`
- **Problem:**
  - When `session` is missing, `address = item.address` is accepted with no signature.
  - `signedAt` is never checked for age, either on the server or when the browser restores a session.
- **Scenario:** `curl -H 'Origin: https://launch.orbs.network' -d '{"address":"0xPartnerAdmin",...}' /api/analytics-stats` returns private analytics. A leaked proof works forever.
- **Fix:**
  - Remove the address-only branch and use `authenticateWallet` (session cookie or a one-time proof).
  - Reject proofs whose `signedAt` is older than about 12 hours, on both the client and the server.

### 🟠 ✅ S3: Logging out never revokes the server session
- **Where:** `server/wallet-session.ts:80`
- **Problem:** `endWalletSession` is never called, and no route exposes it.
- **Scenario:** after Sign out or a wallet switch, the HttpOnly cookie still authorizes `/api/workspace-edit`, `/api/cancel-partnership` and Perps `reuseBalance` for up to 12 hours.
- **Fix:** add a POST `/api/session-logout` route, same-origin only, that calls `endWalletSession` for both the `wallet` and `admin` kinds. Call it on logout, wallet change and disconnect.

### 🟠 ✅ S4: Cancelling a partnership deletes the row, so IDs and deposits can be reused
- **Where:** `server/cancel-partnership.ts:32-36`
- **Problem:** `DELETE FROM portal_setup_requests` drops the uniqueness guarantees on the Partner ID, the affiliate ID and the deposit transaction. Spot cancel keeps a `status='cancelled'` row instead.
- **Fix:** `UPDATE ... SET status='cancelled'`, or keep a tombstone table.

### 🟠 S5: Spot submissions are unauthenticated
- **Where:** `server/spot-submit.ts:29-30, 58-61`
- **Problem:** `ownerWallet` is stored exactly as the client sent it and becomes the owner of record. Inserting the row reserves the Partner ID permanently.
- **Scenario:** a script reserves popular DEX names, or puts fake setups into another wallet's My setups.
- **Fix:** require a signed owner proof before the ID is reserved.
- **Note:** AGENTS.md currently says Spot setup never needs a signature, so this needs a product decision.

### 🟠 S6: `/api/rpc` is an open proxy with one global limit
- **Where:** `server/rpc-proxy.ts:30-32`
- **Problem:**
  - The Origin check can be bypassed by setting the header.
  - The limiter is one counter per instance (600 a minute), not per IP.
  - `eth_getLogs` has no block-range cap.
- **Fix:**
  - Limit per IP using `x-vercel-forwarded-for`.
  - Cap `toBlock - fromBlock` and reject `"earliest"`.
  - Drop `eth_getProof` and `eth_getStorageAt` if the client doesn't need them.

### 🟡 S7: `/api/wallet-requests` lists any wallet's setups
- **Where:** `server/wallet-requests.ts:28-30`
- **Problem:** request IDs, wallets, deposit transactions and `appUrl` are returned for any address. The code comment says this is intentional.
- **Fix:** require a wallet session, or return only statuses when the caller is unauthenticated.

---

## 2. Bugs that leave a user stuck or lose work

### 🔴 ✅ B1: A failed deposit attempt can block the user for good
- **Where:** `src/features/onboarding/perps-deposit.ts:134-141` (see also `:86`)
- **Problem:** `"submitting"` is saved before `writeContract`, and only `UserRejectedRequestError` clears it. These errors leave it in place even though nothing was broadcast:
  - chain mismatch
  - gas-estimate revert
  - insufficient funds
- **Scenario:**
  - Every later Deposit click throws "A deposit may have been submitted…".
  - `hasDepositRecovery` also blocks the existing-balance route.
  - Start over is the only way out.
- **Fix:**
  - Also clear the marker for errors raised before broadcast: `ChainMismatchError`, `ConnectorChainMismatchError`, `EstimateGasExecutionError` and `InsufficientFundsError`.
  - Better: store `submitting:<pending nonce>`. On recovery, clear the marker if the pending nonce is unchanged.

### 🟠 ✅ B2: A cancelled replacement transaction blocks recovery for good
- **Where:** `src/features/onboarding/perps-deposit.ts:99-105`
- **Problem:** `onReplaced` stores the replacement hash even when `reason === "cancelled"`. That hash fails `matchesTradingDeposit` on every retry.
- **Fix:** when the reason is `cancelled`, call `removeItem(key)` and throw "Deposit was cancelled".

### 🔴 ✅ B3: One failed background poll replaces My setups with an error banner
- **Where:**
  - `src/features/pending-requests/WalletRequestsProvider.tsx:12-14`
  - `SetupsPage.tsx:76, 92-93`
- **Problem:** refetches run every 30s with `retry: false`. A failed refetch sets `error` while the old `data` is still present, and the page then hides the header, the Edit dialog, the timeline and the details.
- **Scenario:** a single 503 removes an open Edit dialog and its draft, and a save that is in flight finishes without any feedback.
- **Fix:**
  - Block the page only when there is no data: `error: address && !query.data ? query.error?.message ?? null : null`.
  - Show failed refreshes as a notice that doesn't replace the page.
- **Same pattern:** `src/features/analytics/AnalyticsPage.tsx:31,58` and `useAnalytics.ts:23`. Also stop polling on 401/403: `refetchInterval: q => status < 500 ? false : 60_000`.

### 🟠 ✅ B4: Edit workspace bypasses the server's version conflict check
- **Where:** `src/features/pending-requests/WorkspaceEditDialog.tsx:95`
- **Problem:** it sends `request.workspaceVersion` from the live, polled prop instead of the version the draft was opened with.
- **Scenario:** tab A opens at version 3, then tab B saves version 4. A's poll updates the prop to 4, so A's stale draft passes the 409 check and overwrites B's change.
- **Fix:** `const [baseVersion] = useState(() => request.workspaceVersion ?? 0)`, and send `baseVersion`.

### 🟠 B5: A successful edit can be reported as a failure
- **Where:** `WorkspaceEditDialog.tsx:98`
- **Problem:** `assertCurrent()` runs after `response.ok`, when the server has already committed. If the wallet changed, the user sees an error even though the change was saved. If the dialog unmounted, `refresh()` and the success toast never run.
- **Fix:** remove the check after the response. Always call `refresh()` and show the toast. Guard only the local state updates with `mounted`.

### 🟠 ✅ B6: The completion-screen Back lock is never set
- **Where:** `src/hooks/useStepHistory.ts:42`
- **Problem:** the lock is only set when `urlForStep` is passed, and neither caller passes it (`useOnboardingWizard.ts:163`, `useSpotSetup.ts:70`).
- **Scenario:** Back from Spot completion goes through old step history entries, then switches away, and the completion screen (kept only in page memory) is lost.
- **Fix:** when `step === null`, always set `completionEntry.current = { url, state }`.

### 🔴 ✅ B7: Smart-contract wallets can never sign in
- **Where:**
  - `src/features/login/hooks/useDemoLogin.ts:130`
  - `src/features/login/login-session.ts:74`
  - `server/analytics-session.ts`
- **Problem:** viem's standalone `verifyMessage` only checks ordinary single-key (ECDSA) signatures. Coinbase Smart Wallet (offered by default) and Safe fail every time.
- **Fix:** use `verifyMessage(config, {...})` from `wagmi/actions`, or a public client's `verifyMessage`. Both support ERC-1271 and ERC-6492.

---

## 3. Other bugs

| Severity | Where | Problem | Fix |
|---|---|---|---|
| 🟠 ✅ | `SetupsPage.tsx:41` | An unknown `?id=` silently shows `requests[0]`. `workspace-location.ts:19` also matches IDs case-insensitively, which is wrong for case-sensitive Spot IDs. | Show a "not found" state when the ID doesn't match. Compare Spot IDs exactly. |
| 🟠 ✅ | `onboarding/hooks/useExistingAffiliate.ts:9,13` | `chainId: "42161"` is hardcoded and left out of the query key. Submission checks the selected chain. | Pass the selected `chainId`, add it to the key and to `enabled`. |
| 🟠 ✅ | `onboarding/hooks/useSetupSubmission.ts:49-50` | Errors are routed by matching words in the message. A network timeout that mentions "affiliate ID" becomes a field error, and a server message containing "denied" reads as a wallet cancellation. | Use a typed `AffiliateIdError`, and check for `UserRejectedRequestError` with `BaseError.walk`. |
| 🟠 | `onboarding/hooks/useOnboardingWizard.ts:122` | "Continue with existing balance" accepts a balance cached for up to 15s. | `fetchQuery({...perpsAccountBalanceOptions(...), staleTime: 0})` |
| 🟡 | `onboarding/hooks/useSetupSubmission.ts:87-89` | The duplicate-workspace check uses stale data from `ensureQueryData`. | `fetchQuery({...workspaceOptions, staleTime: 0})` |
| 🟠 | `spot/useSpotSubmission.ts:68-73`, `useSpotSetup.ts:44-49,132`, `App.tsx:101,137` | While a Spot submit is in flight, the header My setups and Create new stay clickable. On finishing, it calls `replaceState(null, …)` on `/setups` and scrolls the visible page. | Disable the header trigger while setup is busy. Skip URL changes and scrolling on `/setups`. Use `history.state` instead of `null`. |
| 🟠 | `spot-analytics/SpotAnalytics.tsx:39,63` | The range selector is hidden when there is no data, which is exactly when the error says "choose a shorter range". | Always render the range Select. |
| 🟠 | `spot-analytics/api.ts:51-58` | One invalid or out-of-order order clears `ordered`, so paging never stops early and every range hits `MAX_PAGES`, then a 422. | Skip invalid rows without clearing `ordered`. Stop when a page's newest timestamp is before `start`. |
| 🟠 ✅ | `server/request-database.ts:12` | The pg Pool has no `'error'` listener, so a dropped idle client crashes the process. | `pool.on("error", …)` with logging that excludes the connection string. |
| 🟠 | `server/setup-notification.ts:109-165`, `workspace-edit.ts:53-75`, `spot-submit.ts:82-91`, `cancel-partnership.ts:30-36` | `BEGIN`, locks, then a Telegram call with a 10s timeout, then `COMMIT`, on a pool of 3. Three slow calls starve every other database route on that instance. | Commit a "sending" state, call Telegram, then mark it delivered in a second short transaction. Or raise `max` and lower the timeout. |
| 🟠 | `server/setup-notification.ts:33-44` | One shared 5-per-minute limiter covers availability, submit, edit and cancel. Once the map holds 10,000 IPs, it refuses every new IP. | Give each endpoint its own map, and evict the oldest entry instead of refusing. |
| 🟠 | `admin/useAdminRequests.ts:17` | `adminCall` has no timeout. One hung approval leaves an infinite toast and keeps every button disabled. | `signal: AbortSignal.timeout(15_000)`, combined with the query `signal`. |
| 🟡 | `admin/useAdminRequests.ts:55,66,98` | `signInError` is never cleared by retry or refresh. The double-click guard reads state that is a render behind. | Clear the error in retry and refresh. Use a ref for the in-flight guard. |
| 🟡 | `onboarding/hooks/useOnboardingWizard.ts:113-115`, `steps/ReviewStep.tsx:16` | "Connect wallet & continue" connects but doesn't continue. | Reuse `useConnectToContinue` so the step resumes after the wallet connects. |
| 🟡 | `onboarding/steps/RevenueStep.tsx:28-34` | On legacy drafts with no fee, "Use default fee" doesn't clear the blocking fee error. | Call `setBuilderFeeTenthsBps(DEFAULT)` when the fee is undefined. |
| 🟡 | `onboarding/hooks/usePerpsDepositStep.ts:31-33` | The store is changed before the storage check, so with storage unavailable a valid balance skip is silently lost. | Run the guards first. |
| 🟡 | `onboarding/perps-deposit.ts:126` | The allowance is read without pinning a block, so a lagging RPC node can fail a successful approval. | `blockNumber: receipt.blockNumber` |
| 🟡 | `onboarding/hooks/usePerpsAccountBalance.ts:11` | `AbortSignal.any` is missing on Safari below 17.4. | Add a small fallback that combines the signals. |
| 🟡 | `login/hooks/useDemoLogin.ts:75-83` | A false "Your wallet changed" message appears when the account switches while a session restore is in progress. | Track user-started sign-ins with a separate `signingRef`. |
| 🟡 | `login/hooks/useDemoLogin.ts:36-39` | A stalled WalletConnect reconnect leaves the whole portal on a skeleton. | Add a timeout of about 10s that calls `setRestoring(false)`. |
| 🟡 | `app/App.tsx:165-167` | Two `AppLayout`s are rendered, so `#main` points into the hidden copy and the "Skip to main content" link does nothing. | Render one header, or don't give the hidden copy the `main` id. |
| 🟡 | `pending-requests/WalletApprovalNotifications.tsx:21` | Toasts that never expire outlive a wallet switch. | Dismiss the toasts tied to the previous address. |
| 🟡 | `pending-requests/wallet-requests-query.ts:10,14` | The fetch has no `signal`. `perpsIds` counts rows that were dropped as invalid. | Pass `signal`. Derive `perpsIds` from the parsed requests. |
| 🟡 | `server/wallet-session.ts:67-75` | The nonce is burned before the session is stored, outside a transaction. Cleanup runs on every sign-in. | Put the nonce and session inserts in one transaction. Run cleanup occasionally. |
| 🟡 | `server/perps-referral.ts:53-57` | Upstream fetches have no `redirect: "error"` and no size cap. | Match `affiliate-availability.ts:18-21`. |

---

## 4. Performance

| Where | Problem | Fix |
|---|---|---|
| `useOnboardingWizard.ts:37`, `PartnerSubmitStep.tsx:16`, `TermsStep.tsx:22`, `ReviewSummary.tsx:8`, `useSetupExport.ts:5` | `useOnboardingStore()` has no selector, so every keystroke re-renders the wizard. Each render reads localStorage, runs `getStepError` for 8 steps and keccak-hashes the setup. | Use `useShallow` selectors, read actions through `getState()`, and memoize `canSkip`. |
| `useDepositProgress.ts:55` → `useSetupSubmission.ts:55` → `useFundingConnection.ts:55` | Callbacks are recreated each render, so the modal-cancel effect runs on every render. | Use `useCallback`/`useMemo`, or a ref. |
| `useSetupRequestStatus.ts:20` | The inline `select` re-runs every render. | Wrap it in `useCallback` keyed on `chainIds.join(",")`. |
| `SpotAnalytics.tsx:30`, `spot-analytics/catalog.ts:2` | The whole range is re-downloaded every 60s (up to 100 pages × 2 adapters). The catalog cache (30s) expires before the poll (60s). | Poll every 5 minutes or only on manual refresh. Cache the catalog for 10 minutes or more. Fetch only newer orders. |
| `perps-analytics/api.ts:18-56`, `PerpsAnalytics.tsx:31` | A heavy BI `_search` runs every 60s from each tab. | Poll every ~5 minutes, or proxy through the server with `withStatsCache`. |
| `useRegistryStatus.ts:13`, `useSpotConfigStatus.ts:19`, `SetupsPage.tsx:97` | Status polls every 60s forever, once per Perps row on the list page. | `refetchInterval: q => ready ? false : 60_000`, and poll only the selected row. |
| `server/partner-registry.ts:4-13` | The registry (up to 1 MB) is fetched on every call. | A 30-60s in-memory cache plus a shared in-flight promise. Don't cache failures. |
| `server/affiliate-availability.ts:71-76` | Up to 1,000 database queries and HTTP checks run one after another. | Generate about 20 candidates, check them with one `= ANY($1)` query, and probe the referral API with limited concurrency. |
| `server/perps-workspace-lock.ts:12`, `migrations/` | The lock query on `lower(owner_wallet)` has no matching index (the existing one is partial on `delivered_at`). | `CREATE INDEX ... (lower(owner_wallet)) WHERE product='perps' AND status <> 'cancelled'` |
| `server/request-repository.ts:111-115` | The admin list has no `LIMIT`. | Paginate with `LIMIT 100` and a `created_at` cursor. |
| `server/perps-deposit-receipt.ts:19-28`, `chain-collateral.ts:29-35` | A viem client is built per request, and `symbol`, `decimals` and `chainId` are read again each time. | Create clients at module level and memoize the token check. |
| `vendor/partner-analytics/src/utils/formatters.ts:7-69` | A new `Intl` formatter is built on every call. | Cache formatters by their options. |
| `analytics/AnalyticsPage.tsx:10` | papaparse is statically imported. | Use a dynamic `import()` when export is clicked. |

---

## 5. Unused code (latent bugs)

- **Onboarding:** `hooks/useDepositStepStatus.ts`, `hooks/useFundingPayment.ts` (plus `useFundingState`), `hooks/useChainCollateral.ts`, `hooks/useFundingBalance.ts` and the `useDepositPreflight` hook.
- **Pending requests:** `CancelPartnership.tsx`, `PerpsAppUrlEditor.tsx`, `cancel-spot.ts`, `ApprovalNotifications.tsx`, `useMockApprovals.ts`, `mock-approvals.ts` and the hooks in `store.ts`.
  - `store.ts:24-26` parses corrupt JSON again on every snapshot.
  - The `CancelPartnership.tsx:29` cleanup effect can clear the parent's busy lock in the middle of a request.
- **Server:** `spot-payment.ts`, `spot-fee-claim.ts` and `spot-fee-chain.ts` query `portal_partner_payments`, which migration 012 dropped.
- **Fix:** delete these files, or mark them as intentionally inactive.

---

## 6. Checked and found sound

- **Session cookies:** the flags are HttpOnly, SameSite=Strict and `Path=/api`, with Secure on HTTPS. Expiry is checked in SQL. The admin allowlist is re-checked on every request. The nonce insert is atomic.
- **Limits and timeouts:** body size limits are in place, every Telegram and RPC fetch has a timeout, and secrets are kept out of responses.
- **Signing and submission guards:** wallet, revision and setup-hash checks run after every `await`. Duplicate clicks are blocked with `inFlight` refs and Web Locks.
- **Draft data:** draft hydration (`sanitizeDraft`) is sound. Fee and USDC parsing is exact, with no floats.
- **App setup:**
  - The wagmi config is built at module level, and the QueryClient lives in `useState`.
  - The portal loads with `ssr:false`, and the theme script prevents a flash.
  - `useStepHistory` cleans up its listener. Analytics query keys include range, partner and chain. `refetchOnWindowFocus` is off globally.

---

## Needs a product decision

- **S2, S3 and S5:** these change how sign-in works for analytics and Spot. AGENTS.md says Spot setup never needs a signature.
- **S7:** listing any wallet's setups without sign-in is marked intentional in the code.
