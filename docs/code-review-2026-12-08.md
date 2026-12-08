# Code review — 2026-12-08

Scope: uncommitted working-tree changes on `main` (about 140 modified files plus new server modules and migrations 022–031). A second pass focused on API routes and their client callers.
`npm run typecheck` and `npm run lint` pass. No code was changed during this review.

| # | Severity | Area | Finding |
|---|---|---|---|
| 1 | High | Perps onboarding | Reloading during the wallet prompt could lead to a second deposit. |
| 2 | Important | Spot payment | A paid tagged deposit can't be recovered once the draft's `paymentId` is lost |
| 3 | Important | Spot payment (security) | `start` no longer needs a wallet proof, so anyone can reserve Partner IDs |
| 4 | Important | Perps deposit | The finality check was removed from receipt verification |
| 5 | Important | Perps submission | The Telegram message for a new subpartner drops the setup details |
| 6 | Important | Admin (security) | Admin access covers the whole domain, and sessions can't be revoked |
| 7 | Nit | Perps deposit | Unguarded `localStorage` access breaks the status check |
| 8 | Important | Perps deposit API | An unresolved deposit hash can block retries |
| 9 | Important | API clients | Timeouts and cancellation were removed from several API calls |
| 10 | Important | My setups | My workspaces offers no retry after an initial list error |
| 11 | Important | Analytics API | A full open-interest cache rejects uncached scopes on that instance |
| 12 | Nit | Website status API | `/api/website-status` has no rate limit |
| 13 | Nit | Perps submission | New-subpartner Telegram messages can omit the @ on a bare username |

Findings 8–13 come from a second pass focused on API calls.

---

## 1. Reloading during a Perps wallet prompt could lead to a second deposit

The December 8 Perps flow intentionally collects **0.1 USDC** and requests a DEX ID signature. The defect concerned recovery. A wallet could broadcast the deposit and the browser could reload before it had saved the transaction hash. The next visit could then offer another deposit.

The app now records an in-flight attempt before opening the transfer prompt. After an interruption the user can supply the original or replacement transaction hash and recover the deposit. [Deposit execution](../src/features/onboarding/perps-deposit.ts) · [Broadcast recovery](../src/features/onboarding/perps-deposit-status.ts)

## 2. A paid tagged deposit can't be recovered once the draft's `paymentId` is lost

**Where:** [server/spot-payment.ts:42](../server/spot-payment.ts) (`matchesAttempt`), [src/features/onboarding/spot/useSpotSetup.ts:75](../src/features/onboarding/spot/useSpotSetup.ts) (`update`)

For tagged rows, `matchesAttempt` only accepts the tag computed from the browser-held `paymentId`. Even the signed owner has no fallback, and the server keeps no other copy of the nonce. The client discards that nonce in normal flows:

- Renaming on Review sets `partnerId: undefined, paymentId: crypto.randomUUID()`.
- Start over and switching wallets reset the draft.
- Another browser or device never has the nonce.

**Failure scenario:** The user pays on the Deposit step, goes Back to Review and edits the DEX name. The new ID needs a new payment. The old verified row matches no future request, so the user loses the in-app recovery path for the 0.1 USDC payment and the old Partner ID remains reserved.

**Fix:** Let a signed owner recover a verified, unclaimed tagged row for their wallet and Partner ID. Also block renaming and reset once `fee.payment.state` is `pending` or `paid`.

## 3. `start` no longer needs a wallet proof, so anyone can reserve Partner IDs

**Where:** [server/spot-payment.ts:34](../server/spot-payment.ts)

For a tagged attempt, the server accepts a claimed wallet address without requiring proof of ownership. Starting an attempt inserts a row that the Partner ID availability check treats as a reservation. An abandoned attempt can therefore keep a name occupied without a verified payment. [Availability check](../server/available-spot-app-id.ts)

Require wallet authentication when creating or releasing a reservation. If reservations expire, retain the payment attempt and its verification data, including the tag and first block, with a recovery path for the authenticated payer. A null server-side hash can also mean the wallet broadcast the transfer just before the browser closed. [Spot transfer and hash persistence](../src/features/onboarding/spot/useSpotDeploymentFee.ts)

## 4. The finality check was removed from receipt verification

**Where:** [server/perps-deposit-receipt.ts:37](../server/perps-deposit-receipt.ts)

The `finalized` block read and the `PerpsDepositPending("Waiting for deposit finality.")` guard were deleted. Only the current canonical-hash check remains. Its result is written to `perps_deposits` permanently and is never checked again.

**Failure scenario:** A successful deposit lands in a block that is later reorged out. `recordPerpsDeposit` has already inserted the row, so `verifiedPerpsFunding` returns `hasDeposited: true`. The wallet can then create a workspace with no deposit on chain.

**Fix:** Restore the finalized-block comparison, or re-verify the stored receipt before it is used for submission.

## 5. The Telegram message for a new subpartner drops the setup details

**Where:** [server/setup-notification.ts:131](../server/setup-notification.ts), [server/perps-submit.ts](../server/perps-submit.ts) (`verifyNewRequest`)

`verifyNewRequest` now returns `{ html }`, and setup-notification replaces `notification.text` with it outright. `perps-submit.ts` passes the workspace summary into `subpartnerNotification` only when `affiliate.registered`. For a first-time subpartner, the Telegram message includes the registration details but omits the DEX name, revenue wallet, selected network, integration mode and verified deposit summary. The team must open the workspace to look up those details.

For the existing registration workflow, pass the server-verified registration status separately from the summary. The formatter currently uses the presence of `existingWorkspaceSummary` to choose the heading and decide whether to enforce the new SP-ID format. Preserve both checks when adding the public setup fields, escape them once when rendering HTML, and include a deposit line only for an actual verified payment. [Registration validation and notification](../server/subpartner-notification.ts)

## 6. Admin access covers the whole domain, and sessions can't be revoked

**Where:** [server/admin-session.ts:152](../server/admin-session.ts) (`adminEmail`), `endAdminSession`

- Any valid HS256 session token for an `@orbs.com` email is accepted, with no allowlist, so every Google Workspace account in the domain is an admin.
- The token is stateless. `endAdminSession` only clears the browser cookie, so the changelog's claim that "Signing out revokes that session" is not true.
- Suspending or offboarding an account doesn't end its access until the token expires, up to 8 hours later.
- The old code re-checked the `PORTAL_ADMIN_WALLETS` allowlist on every request. AGENTS.md ("Server sign-in") still describes that model.

**Failure scenario:** An Orbs contractor with an orbs.com account signs in to `/admin` and gets the full workspace directory and DEX-change publishing. If their cookie is captured, or their account is suspended, the JWT stays valid until `exp`.

**Fix:** Check the email against an explicit admin allowlist on each request. Consider a revocation list or a shorter lifetime. Update AGENTS.md and the changelog to match.

## 7. Unguarded `localStorage` access breaks the status check (nit)

**Where:** [src/features/onboarding/perps-deposit-status.ts:36](../src/features/onboarding/perps-deposit-status.ts) (also `clearBroadcast`, line 15)

`readDepositStatus` and `clearBroadcast` call `localStorage.getItem` and `removeItem` without try/catch, even though `saveBroadcast` guards its write.

When the server reports a verified deposit, the function already returns successfully even with storage blocked. When the server reports no deposit, the unguarded read can throw before the client checks a hash supplied by the draft. Cleanup can also throw after receipt verification.

Check a supplied hash even when storage is unavailable and make cleanup best effort. If the client cannot read its broadcast history, report the recovery problem before enabling another transfer.

---

# Second pass: API calls

## 8. An unresolved deposit hash can block retries

**Where:** [server/perps-deposit-receipt.ts:28](../server/perps-deposit-receipt.ts) (`verifyPerpsDepositReceipt`), [server/perps-deposits.ts](../server/perps-deposits.ts), [src/features/onboarding/perps-deposit-status.ts](../src/features/onboarding/perps-deposit-status.ts)

`client.getTransaction` throws `TransactionNotFoundError` for a hash the server RPC doesn't know. That error is neither `PerpsDepositPending` nor `InvalidDepositTransaction`, so `/api/perps-deposits` POST returns 503. While the hash remains unknown:

- `readDepositStatus` throws on 503.
- `usePerpsDeposits` has `retry: false` and polls only when there is a `pendingHash`.
- `depositToTradingAccount` calls `readDepositStatus` before opening the wallet, so it aborts too.
- The `perps-broadcast-deposit-v1:*` key in localStorage is never cleared, so reloading doesn't help.

On reload, the Deposit step can repeatedly show a verification error for the same hash. Its Retry action repeats the status check.

Treat an unknown hash as unresolved and retain it for recovery. Allow the payer to provide a replacement hash and verify which transaction finalized and whether it made the expected deposit. Only a confirmed outcome that rules out payment should clear the attempt and permit a new transfer. Elapsed time and a higher account nonce cannot establish that outcome.

## 9. Timeouts and cancellation were removed from several API calls

**Where:**
- [src/features/analytics/api.ts:14](../src/features/analytics/api.ts) (`request`, used by `fetchAnalytics` and `checkAnalyticsAccess`): both `withTimeout` and the query signal were removed.
- [src/features/pending-requests/workspace-auth.ts:16](../src/features/pending-requests/workspace-auth.ts) (`postAsWallet`): mutations now use a bare `fetch(url, init)`. Cancel partnership and Workspace edit use it.
- [src/features/onboarding/submit-perps.ts:21](../src/features/onboarding/submit-perps.ts): `withTimeout()` was removed from the `/api/perps-submit` call.

One stalled request can now leave the UI loading or locked indefinitely.

**Failure scenario:** The database hangs on `/api/workspace-edit`. The edit dialog stays busy with `dismissible=false`, so the user can't close it or retry without reloading. For analytics, an in-flight request never settles, so the 60s `refetchInterval` never starts a new one. Requests for a previous range also keep running after the user switches range.

**Fix:** Pass the query signal through `withTimeout(signal)` for analytics. Give the mutation POSTs a long, bounded timeout and use the existing uncertain-delivery wording when it expires.

## 10. My workspaces offers no retry after an initial list error

**Where:** [src/features/pending-requests/wallet-requests-query.ts:15](../src/features/pending-requests/wallet-requests-query.ts) (`walletRequestsOptions`)

The 120s `refetchInterval` was replaced with:

- `staleTime: Infinity`
- no refetch on focus or reconnect
- `retry: false` and `retryOnMount: false`

A transient 503 on the first visit leaves My workspaces displaying an error with no retry action on that page. The list is shared per wallet and refreshed after workspace creation. For a selected workspace, the Analytics tab is available and activation is checked independently. [Workspace page](../src/features/pending-requests/SetupsPage.tsx) · [Activation checks](../src/features/pending-requests/useRegistryStatus.ts)

Expose the existing refresh action alongside the list error so the user can recover without reloading the page. This preserves the intended once-per-wallet lookup during normal navigation.

## 11. A full open-interest cache rejects uncached scopes on that instance

**Where:** [server/current-token-interest-handler.ts:39](../server/current-token-interest-handler.ts)

Each function instance keeps up to 256 open-interest entries for 60 seconds. At capacity, an existing scope still receives its cached result. A request for a different scope on that instance receives 503 until an entry expires or is removed. Other instances have independent caches.

**Fix:** Reuse `sharedSnapshot`, which skips the cache when full instead of failing (as `perps-trader-metrics` does). Alternatively, evict the oldest entry.

## 12. `/api/website-status` has no rate limit (nit)

**Where:** [src/pages/api/website-status.ts:19](../src/pages/api/website-status.ts)

The route needs no sign-in, and each call becomes a perps-api `/config` OPTIONS request. Unlike the other proxy routes, it has no `allowAttempt` limit. `useRegistryStatus` also polls it every 60s for each open card.

**Failure scenario:** A script loops `GET /api/website-status?origin=https://a.example`, and the portal forwards every call to perps-api.

**Fix:** Add the per-IP limiter the analytics routes use, plus a short shared cache per origin.

## 13. New-subpartner Telegram messages can omit the @ on a bare username (nit)

**Where:** [server/perps-submit.ts:76](../server/perps-submit.ts) (`verifyNewRequest`)

The server validates the contact in `preparePerpsRequest` before building either message. For a direct request containing the valid bare username `alice_team`, the prepared contact is `@alice_team`. The new-subpartner formatter reads the trimmed request value and displays `alice_team`. Valid t.me links retain their original form in both paths. [Request preparation](../src/features/onboarding/perps-request.ts) · [Contact normalization](../src/lib/contact.ts)

**Fix:** Pass the validated `setup.contact` from the prepared request, and keep it out of the stored details as now.
