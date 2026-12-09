# Partner Portal code review

Reviewed December 8, 2026 at `0683595` on `main`. The highest-priority issues affect people who have already sent funds or signed a DEX registration. Each can occur during ordinary use, even when the initial wallet transaction succeeds.

## Findings

### 1. P1 · A replaced Perps deposit can leave a paid user stuck on “Verifying deposit”

The portal saves the original transaction hash. Its active wallet listener can follow a replacement, but closing the tab ends that listener. On return, the server treats a missing original transaction as pending and the client keeps polling it. The recovery dialog is available only when the portal lacks a hash. A user can therefore see success for the replacement in the explorer and still have no way to enter it or create the workspace. In a local fixture, two successive status reads both returned the original pending hash. [Wallet listener](../src/features/onboarding/perps-deposit.ts#L71) · [Receipt lookup](../server/perps-deposit-receipt.ts#L27) · [Recovery button](../src/features/onboarding/steps/DepositStep.tsx#L86)

**Fix and acceptance check.** Offer the existing recovery dialog for a pending hash as well as a missing hash. After the server verifies the replacement, update the active deposit query and saved hash together. Cover closing the tab, speeding up the transaction, then returning with only the successful replacement hash. The user should reach Create workspace without another payment.

### 2. P1 · A long-lived tab can send the deposit to an obsolete Perps contract

Network selection prefetches the deposit target. That query is permanently fresh for the lifetime of the client. Payment preflight uses the cached target and checks token metadata and contract bytecode. An old rollup can still pass those checks after a registry change. The receipt verifier resolves the currently enabled lane and rejects a transaction sent to a different address. I changed the target between prefetch and preflight in a local fixture. Preflight reused the original address and made no second target request. [Target cache](../src/features/onboarding/deposit-target-query.ts#L8) · [Payment preflight](../src/features/onboarding/perps-deposit.ts#L32) · [Server verification](../server/perps-deposit-receipt.ts#L27)

**Fix and acceptance check.** Keep the fast network-step preview. Refresh the authoritative target before asking for approval or deposit, and ask the user to review a changed address. Define how receipts will be verified across a lane rotation. Exercise a registry change between network selection and payment, and another between broadcast and receipt verification.

### 3. P1 · A DEX registration signature expires halfway through the promised review window

The create-workspace dialog tells users the team will approve the request within 48 hours. The signed registration has a 24-hour window, and Telegram gives the operator that earlier deadline. A request first picked up at hour 30 is still within the user-facing commitment but already outside the registration window. The normal creation flow routes an existing workspace away from signing a new registration. [User-facing commitment](../src/features/onboarding/components/CreatePerpsWorkspaceDialog.tsx#L17) · [Signature lifetime](../src/features/onboarding/subpartner-registration.ts#L7) · [Operator deadline](../server/subpartner-notification.ts#L55) · [Existing workspace gate](../src/features/onboarding/components/PerpsWorkspaceGate.tsx#L24)

**Fix and acceptance check.** Submit the signed registration during its valid window if team review can happen separately. If approval must precede registration, provide a re-sign action on the existing workspace and show its expiry to the operator. Test an operator opening a 30-hour-old request. Recovery should preserve the workspace ID and deposit.

### 4. P2 · Telegram delivery writes a team approval that has not happened

When Telegram acknowledges a funded, signed Perps submission, the same transaction writes `status = 'approved'`, `approved_at = now()` and `approved_by = 'automatic'`. The user has just been told that team approval is pending. The admin detail then displays the automatic approval timestamp in its approval history. An operator cannot use that timestamp to establish when a person reviewed the workspace. [Delivery commit](../server/setup-notification.ts#L180) · [Approval write](../server/request-repository.ts#L127) · [Admin history](../src/features/admin/WorkspaceOverview.tsx#L74)

**Fix and acceptance check.** Record funding verification and successful delivery as their own events. Reserve team approval fields for the review decision, and keep trading activation tied to the registry. Immediately after submission, the operator should see the verified deposit, delivery time, and pending review. Only a subsequent approval should populate the reviewer and approval time.

### 5. P2 · Spot can offer an existing integration’s ID and then mark the new workspace Active

Spot ID availability checks the portal’s workspace and payment tables. Spot activation checks a different source, the public Spot configuration, and matches only the ID. A pre-existing integration present only in the public config can therefore be offered as available. After submission the portal can show Active for the new workspace based on the older integration’s entry. A local fixture with one config-only ID produced both an available ID and a matching status key. [ID allocation](../server/available-spot-app-id.ts#L12) · [Config projection](../server/spot-config-status.ts#L19) · [Activation check](../src/features/pending-requests/useSpotConfigStatus.ts#L24) · [Workspace badge](../src/features/pending-requests/WorkspacePreviewRow.tsx#L37)

**Fix and acceptance check.** Include existing registry IDs in candidate selection and recheck before reserving a payment. For activation, match the expected configuration wherever the registry exposes it. With an empty portal database and an occupied registry ID, onboarding should offer a different ID before the user builds or pays.

### 6. P2 · A failed workspace refresh can hide Create workspace after a successful deposit

The workspace provider retains cached rows on a refresh error but requires `query.isSuccess` to allow creation. A failed background refresh with previously loaded data thus makes creation unavailable. The deposit step hides its Create workspace button in that state. It consumes the workspace loading flag but never displays the refresh error or provides a retry for the workspace list. The deposit itself can already show as confirmed. [Provider state](../src/features/pending-requests/WalletRequestsProvider.tsx#L14) · [Deposit step inputs](../src/features/onboarding/steps/DepositStep.tsx#L41) · [Create action](../src/features/onboarding/steps/DepositStep.tsx#L114)

**Fix and acceptance check.** Show the workspace-check error and a retry at the creation action. Retain the confirmed payment while refreshing eligibility. Test an initial successful empty list, a failed refetch, and a successful retry for the same wallet.

### 7. P2 · Switching wallets overwrites the first wallet’s unfinished Spot draft

Switching from wallet A to wallet B remounts the Spot form with a fresh draft. The persistence effect immediately writes B’s draft into the single Spot storage key previously used by A. Switching back starts another fresh draft. Simply viewing the form with B can erase A’s DEX name, contact, step and payment-attempt reference. The payment record remains in PostgreSQL, but recovering it now takes extra work. [Wallet remount](../src/features/onboarding/spot/SpotSetup.tsx#L37) · [Draft restoration](../src/features/onboarding/spot/spot-draft-storage.ts#L20) · [Persistence effect](../src/features/onboarding/spot/useSpotSetup.ts#L64)

**Fix and acceptance check.** Store drafts by wallet with a separate anonymous draft, and migrate an existing single-key draft to its known owner. Switch A → B → A with different names and a pending reservation for A. Each wallet should recover its own progress and A should retain the original payment attempt.

### 8. P2 · A Spot submit request can keep the wizard busy indefinitely

The Spot client waits for both the submission response and its JSON body without an application deadline. The form keeps its attempt guard and loading toast until that promise settles. The server’s Telegram timeout covers one upstream call. It does not bound the browser connection or time spent waiting on a database lock. The adjacent Perps client already provides a 30-second deadline. [Spot submission request](../src/features/onboarding/spot/submit-spot.ts#L11) · [Busy state and toast](../src/features/onboarding/spot/useSpotSubmission.ts#L57) · [Perps deadline](../src/features/onboarding/submit-perps.ts#L21)

**Fix and acceptance check.** Bound the complete Spot request, retain the original paid request ID and token, and report an uncertain result when the deadline expires. Hold a test response open after the server commits. The user should regain control and an exact retry should return the existing delivery.

### 9. P2 · Deploy can publish empty runtime settings and still report success

The deployment runner validates the RPC URL and Spot receipt key, then substitutes an empty string for every missing template setting. It passes those values as explicit runtime overrides. A local file missing the admin signing key, database URL, or Telegram settings can therefore produce a production deployment with broken sign-in or submission. Verification checks the homepage title and script references, which are independent of those functions. This is a separate failure mode from the removed admin session table. [Environment assembly](../scripts/deploy.mjs#L20) · [Runtime overrides](../scripts/deploy.mjs#L145) · [Readiness check](../scripts/deploy.mjs#L157)

**Fix and acceptance check.** Validate settings required by enabled features before publishing, including the admin key’s 64-hex format. Keep optional overrides explicit. Exercise the deployment preflight with each required setting omitted and confirm it names the missing setting before publishing, without printing its value.

### 10. P2 · Telegram can contain an admin link to a workspace that rolled back

The submission handler sends Telegram while the new workspace is still in an open database transaction. If Telegram accepts the message and the database commit subsequently fails, the team has a real notification and an admin link with no committed destination. An exact user retry can send a second message. The current error copy acknowledges uncertain delivery, but it cannot repair the operator’s link. Both products use this handler. [Transaction start](../server/setup-notification.ts#L120) · [Telegram send](../server/setup-notification.ts#L167) · [Commit and error path](../server/setup-notification.ts#L182)

**Fix and acceptance check.** Commit a pending workspace and a uniquely keyed notification job together. Make the admin link resolve the committed record, and track delivery attempts against it. Define how an uncertain Telegram acknowledgement is reconciled, since retries across that boundary can still duplicate a message. Simulate a database failure after Telegram acceptance and check that operators have one durable workspace to reconcile.

### 11. P2 · A growing Perps lane permanently loses its current open-interest breakdown

The non-affiliate query selects at most 1,000 trader addresses across the lane’s full indexed trade history. As soon as another wallet falls outside that aggregation, the code rejects the entire snapshot. Even a lane with very few open positions today can cross that threshold through historical trading alone. At the limit, the handler also needs 250 sequential batches of four account lookups within a single 16-second deadline. The user receives the same unavailable response for a permanent coverage limit as for a temporary outage. [Trader selection](../server/current-token-interest.ts#L8) · [Position scan](../server/current-token-interest.ts#L43) · [Request budget](../server/current-token-interest-handler.ts#L6)

**Fix and acceptance check.** Source the breakdown from an aggregate of current positions, or build a complete paginated snapshot outside the dashboard request. Preserve the timestamp of the last complete result. Check a lane with 1,001 historical traders and a handful of open positions. Its top-token totals should remain available and agree with the complete position set.

### 12. P3 · New Spot workspaces lose the policy version shown in admin

Spot submission validates the exact current policy version and constructs a policy snapshot, but the workspace writer omits that version from the saved details. The admin query reads `details.policyVersion`, and its overview hides empty values. Consequently a newly submitted Spot workspace has no visible policy version even though acceptance was required. Perps saves its version. [Spot validation](../server/spot-submit.ts#L32) · [Spot record](../server/spot-submit.ts#L80) · [Admin projection](../server/admin-workspaces.ts#L32)

**Fix and acceptance check.** Persist the server-validated policy version on new Spot records and preserve it through exact retries. Submit a Spot workspace and confirm its admin detail shows the accepted version. Leave historical versions unknown when reliable evidence is unavailable.

### 13. P3 · Admin sign-in failures discard the information an operator needs

Expected credential rejections get their own response. For an unexpected login failure, the handler sends the generic 503 and discards the exception. A malformed signing key and a temporary failure fetching Google’s verification keys therefore look the same at the portal boundary. The recent production sign-in investigation needed separate configuration and schema checks because the response could not identify which dependency failed. [Google verification](../server/admin-session.ts#L45) · [Session signing](../server/admin-session.ts#L61) · [Error handler](../server/admin-requests.ts#L63)

**Fix and acceptance check.** Retain the generic browser message. Log a bounded server-side reason, the sign-in stage, and a request identifier. Exclude credentials, cookie values, and signing keys. A missing signing key and a simulated Google timeout should produce distinguishable operator diagnostics.

## Earlier review follow-up

| Earlier concern | Current behavior |
|---|---|
| Reloading during a Perps wallet prompt | The client now saves an awaiting-wallet marker before opening the prompt. The remaining replacement-hash case is finding 1. [Deposit flow](../src/features/onboarding/perps-deposit.ts#L117) |
| Lost Spot payment attempt or unsigned reservation | The server now requires an owner signature for reservation and supports signed owner recovery for an unclaimed payment. [Authorization and matching](../server/spot-payment.ts#L44) |
| Missing Perps submission details in Telegram | The notification now includes the workspace summary and deposit information alongside the signed registration. [Notification assembly](../server/perps-submit.ts#L72) |
| My workspaces cannot retry an initial error | The list now offers Try again after an initial failure. Finding 6 concerns a later refresh on the deposit screen. [List error state](../src/features/pending-requests/SetupsPage.tsx#L99) |
| Full open-interest cache rejects new scopes | A full cache now runs the loader for an uncached key. [Shared snapshot](../server/shared-snapshot.ts#L14) |
| Admin email allowlist and session table | Verified Orbs Google accounts and eight-hour signed cookies are the selected design. Browser logout clears the cookie. Individual server-side revocation is outside that design. [Session implementation](../server/admin-session.ts#L59) |

## Verification and scope

Lint, TypeScript, the production build, the Spot payment checks and the referral lookup checks passed on the reviewed revision. The existing scripts cover payment claims and rollback, replacement hashes for Spot, referral caching, signature verification, and Perps submission retries. The three additional local fixtures exercised the target cache, pending Perps hash, and config-only Spot ID cases described above.

The review traced the UI, handlers, persistence, and operator-facing outcomes in source. The additional checks used synthetic data. Production wallet transactions, Telegram delivery, live Google sign-in, and deployed database contents were outside this review. The failure scenarios above identify behavior the code permits, not a count of affected production workspaces.
