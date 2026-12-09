# Partner Portal code review

## Review scope and baseline

Reviewed the full working tree of `partner-portal` on 8 December 2026. The baseline was `main` at `0683595445ed77471dabb1da666d6c369a634253`. The checkout had 49 modified tracked files and 11 untracked files at discovery. The review included these changes and later working-tree edits, including deposit target caching and removal of the Perps renewal row. The final verification snapshot contained 612 repository files. Source references below use working-tree line numbers.

The repository contains one private Next.js Pages Router application. The React client coordinates wallet actions, browser drafts and query caches. API handlers verify chain evidence and signatures, persist workspace and payment records in PostgreSQL, and send notifications through Telegram. Admins authenticate through Google Workspace. Analytics combines first-party handlers with a vendored client snapshot. The review followed both onboarding flows through payment, submission, operator review and the owner dashboard. Three independent reviews covered Perps, Spot, and account/admin/analytics behavior. Findings were challenged against alternate recovery paths, callers and tests.

Current routes, enabled features, the latest documented contracts and current code determined reachability. Historical instructions and older audits describe several superseded flows. Generated output, installed dependencies and vendor internals were excluded from line-by-line coverage. The build and fixtures used isolated copies and existing dependencies.

## Executive summary

A clean Linux build is at risk because the frozen install omits the CSS compiler's Linux binary. Three payment paths can offer a second Spot fee or leave a user waiting for a transaction that was never sent. A definite Telegram rejection can also leave a Perps owner with a workspace they can neither open nor resubmit. Address these release and recovery issues before the next relevant release. Lint, typecheck, both repository test suites and the macOS production build passed.

| Priority | Accepted findings |
| --- | ---: |
| P0 · Critical | 0 |
| P1 · High | 5 |
| P2 · Medium | 8 |
| P3 · Low | 1 |
| **Total** | **14** |

## Prioritized findings

### [CR-001] P1 — The frozen Linux install omits the native CSS compiler

**Production readiness · High confidence · Lockfile and npm install plan verified · S**

`package-lock.json:9477-9505`, `postcss.config.mjs:1`, `vercel.json:4`. Vercel runs `npm ci`. Lightning CSS declares Linux binaries, but its only resolved platform package in the lockfile is Darwin ARM64. The Tailwind PostCSS build loads Lightning CSS, whose native loader needs a binary for the host. An isolated npm 10 Linux x64/glibc dry run also omitted that binary. A clean builder using that plan will reach the CSS build without its native module. A cached install or a macOS build can conceal the issue. No live Vercel failure was observed.

**Fix and regression.** Regenerate the lockfile with all supported optional platform packages. Build on clean Linux x64 with an empty dependency cache using the same install command as production.

### [CR-002] P1 — Spot can ask an owner to pay again after a verified fee

**Payment correctness · High confidence · Handler fixture and client code trace · M**

`src/features/onboarding/spot/useSpotSetup.ts:20-49` and `:94-101`, `server/available-spot-app-id.ts:15-20`, `server/spot-deposit-attempt.ts:17-22`, `src/features/onboarding/spot/spot-payment-client.ts:24-33`. After payment but before submission, an owner can reopen on a fresh browser and enter the same app name. Availability excludes their paid ID and offers a suffixed ID. The client checks payment against that new ID. The server supports recovery against the original requested ID with owner proof, but the wizard does not invoke that action. In the fixture the owner's original ID recovered the fee, while the new ID returned unpaid. Following the normal prompt can result in a second 0.1 USDC transfer. Dashboard Create new can also clear the draft without saving an attempt for recovery (`src/app/App.tsx:49-56`).

**Fix and regression.** Offer authenticated recovery for the original app name before collecting another fee. Show the recovered reservation to its owner and preserve their ability to intentionally start a distinct setup. Test payment followed by a fresh browser and by dashboard Create new before submission.

### [CR-003] P1 — A rejected Perps notification can leave the owner's only workspace inaccessible

**Submission reliability · High confidence · Confirmed by code trace · M**

`server/setup-notification.ts:135-143`, `:181-185` and `:199-204`, `src/features/onboarding/perps-request-attempt.ts:7-18`, `server/perps-workspace-lock.ts:10-15`, `server/request-repository.ts:119-126`, `server/admin-requests.ts:60-65`. A definite Telegram rejection such as HTTP 429 leaves the committed workspace queued for retry. An unchanged retry in the original tab can succeed. If the owner loses the tab's session storage, a new request gets a different ID and the one-workspace guard rejects it. The owner list omits undelivered rows, and the admin delivery action only reconciles rows in the sending state. The error directs the owner to a workspace the dashboard cannot show.

**Fix and regression.** Allow a verified owner to resume the queued workspace or provide a durable operator retry for that state. Preserve the existing workspace ID, payment and one-workspace constraint. Simulate a definite rejection, close the session, then complete from a new session with exactly one workspace and one accepted notification.

### [CR-004] P1 — A definite gas failure prevents retrying a Perps deposit

**Payment reliability · High confidence · Confirmed by local fixture · S**

`src/features/onboarding/perps-deposit.ts:118-132`, `src/features/onboarding/perps-deposit-status.ts:38-54`, `src/features/onboarding/steps/DepositStep.tsx:90-105`. The client records an awaiting-wallet marker before the deposit write. It clears that marker for explicit user rejection. A wallet that rejects the write for insufficient native gas can produce no transaction or hash, yet leave the marker in place. In a fixture with sufficient token balance and allowance, a second attempt raised the missing-hash error before calling the wallet. Replenishing gas leaves the user blocked.

**Fix and regression.** Clear the exact wallet/chain marker for errors that establish the transaction was never broadcast. Preserve recovery for ambiguous provider failures. Test a definite insufficient-gas failure followed by a successful retry and a separate provider timeout that continues to guard against a duplicate.

### [CR-005] P1 — Reloading after a Spot prompt claim can strand an unpaid attempt

**Payment reliability · High confidence · Handler fixture and client code trace · M**

`src/features/onboarding/spot/useSpotDeploymentFee.ts:37-53`, `:87-93` and `:129-153`, `server/spot-payment.ts:91-106` and `:154`, `src/features/onboarding/spot/useSpotSetup.ts:158-162`. The server claims the wallet prompt before the browser calls the wallet. The client holds the private claim in React state. If the page closes in that interval, reopening finds a claimed attempt with no hash, and transfer discovery has nothing to find. A fixture using the real handler confirmed that a fresh claim could not prompt. Same-name Start over can restore the stranded attempt.

**Fix and regression.** Persist enough state to resume an undispatched claim. Provide owner reconciliation for genuinely ambiguous dispatch while preserving the duplicate-payment guard. Test a full reload before dispatch and a delayed broadcast after dispatch.

### [CR-006] P2 — A rotated Perps contract can remain in use for payment and registration

**Contract integration · High confidence in cache behavior · Query fixture and verifier trace · M**

`src/features/onboarding/hooks/usePerpsFundingRequirement.ts:28-32`, `src/features/onboarding/deposit-target-query.ts:9-48`, `src/features/onboarding/perps-deposit.ts:32-49`, `server/subpartner-notification.ts:34-41`. Network selection prefetches a contract for up to 55 minutes. During that window the payment and signing paths can reuse it after the registry rotates. A QueryClient fixture returned the previous address for both operations and made one registry request in total. The registration verifier resolves the current Arbitrum address. After rotation, signing again can repeat the same failing signature. A new deposit can also target a former contract if it still accepts the call. Historical receipt recovery exists in `server/perps-deposit-receipt.ts:43-56`. The operational consequences of a particular on-chain rotation depend on the contracts.

**Fix and regression.** Invalidate and re-resolve the signing target when the verifier detects a contract mismatch. For new payments, enforce an advertised validity window or revalidate at the irreversible step. Test rotation after prefetch while retaining recovery for a valid earlier payment.

### [CR-007] P2 — A previously verified payment can survive a chain reorganization in the database

**Payment correctness · High confidence · Confirmed by code trace · M**

`server/perps-deposit-receipt.ts:38-45`, `server/perps-verified-funding.ts:34-42`, `server/perps-submit.ts:58-65`, `server/spot-fee-chain.ts:63-71` and `:94-97`, `server/spot-fee-claim.ts:12-18`. Each product checks that the receipt's block is canonical when it first records success. A successful receipt can be recorded before finality. If the block is orphaned before workspace creation, Perps reuses the stored receipt and Spot claims the existing verified row. The workspace can then pass its funding check even though the accepted transfer no longer exists on the canonical chain.

**Fix and regression.** Keep the Create workspace action available after mining. Recheck canonicality when first consuming an unfinalized receipt, or store and verify a durable finality marker. Test a change in block hash between initial verification and workspace submission for both products.

### [CR-008] P2 — A Perps owner with a known deposit hash cannot enter it on a fresh device

**Payment recovery · High confidence · Confirmed by code trace · S**

`server/perps-verified-funding.ts:7-14`, `src/features/onboarding/perps-deposit-status.ts:38-54`, `src/features/onboarding/steps/DepositStep.tsx:90-105`. If a wallet broadcast a successful deposit on another device and that device never registered the hash with the server, a clean browser has neither a local marker nor a database match. The deposit step shows Deposit. The existing hash-recovery control only appears for a missing-hash marker or pending verification. Even an owner holding the explorer receipt can be led to fund their own Perps account a second time and pay gas again.

**Fix and regression.** Expose the existing verified-hash recovery action alongside the initial deposit action. Test with clean browser storage, an empty server lookup and a valid prior hash. Recovery should enable creation without a new wallet write.

### [CR-009] P2 — A reverted smart-wallet Spot payment can permanently disable its retry

**Wallet compatibility · High confidence · Confirmed by code trace · M**

`server/spot-fee-chain.ts:73-92`, `server/spot-transfer-call.ts:17-29`, `server/spot-payment.ts:136-154`. Batched smart-wallet transfers have an outer recipient different from the USDC contract. A reverted batch has no successful transfer log and misses the direct-transfer revert branch. It becomes an invalid hash once finalized. That path clears the hash but leaves the prompt claimed. The user who attempted the tagged payment can remain pending after the chain has established that their batch failed.

**Fix and regression.** Recognize a finalized failed batch only when the evidence binds it to this wallet and tagged transfer. Restore retry for that attempt. Test both the matching failed batch and an unrelated failed batch, which must leave the reservation protected.

### [CR-010] P2 — A workspace change can reach Telegram before its database commit

**Data consistency · High confidence · Confirmed by code trace · M**

`server/workspace-edit.ts:96-104`, `server/setup-notification.ts:175-196`, `server/spot-submit.ts:117-129`, `server/cancel-partnership.ts:35-53`. For example, adding a website to a workspace sends the team an instruction for the new origin before committing the edit. If Telegram accepts the message and commit fails, the team has a configuration instruction that the saved workspace does not contain. A retry can duplicate the instruction. The maintained cancellation handlers also perform delivery before the change commits. Initial onboarding has a separate durable delivery reservation.

**Fix and regression.** Record edits and cancellations as identifiable pending operations before delivery, then reconcile each acknowledged operation against its workspace version. Inject a commit failure after Telegram acknowledgment and verify that retry resolves one operation and leaves a consistent workspace and operator instruction.

### [CR-011] P2 — An analytics outage replaces valid open-interest history with an empty chart

**Analytics reliability · High confidence · Confirmed by local fixture · S**

`server/perps-affiliate-analytics.ts:46-54`, `src/features/perps-analytics/affiliate-api.ts:18-25` and `:77-81`, `src/hooks/useAnalyticsPeriodData.ts:15-20`, `src/features/perps-analytics/AnalyticsDetails.tsx:55-57`. When the primary history lookup fails, the API sends HTTP 200 with null history. The client converts it to an empty series. A same-scope QueryClient fixture showed that a failed upstream poll replaces an existing point with an empty, successful query result. A user loses the previous chart and the dashboard cannot distinguish the outage from a genuinely empty period.

**Fix and regression.** Return a recoverable error for failure of the primary history query and retain its last successful scoped data and timestamp. Keep a missing optional comparison independent. Test a successful poll followed by an upstream timeout, plus a genuine empty series.

### [CR-012] P2 — The admin revocation instructions overstate what sign-out does

**Security operations · High confidence · Confirmed by code trace · S**

`README.md:17` and `:309`, `server/admin-session.ts:63-82` and `:89-91`. The sign-in section says sign-out deletes a server session and removing an email from a deployed allowlist prevents further access. The current implementation signs an eight-hour cookie, checks the Workspace domain and clears the browser cookie on sign-out. An operator following the outdated instructions can leave an outstanding session valid for the rest of its lifetime.

**Fix and regression.** Align the sign-in section with the current runbook. Distinguish browser sign-out, disabling future sign-in at the identity provider and invalidating outstanding cookies through signing-key rotation. Verify the documented steps against session creation and validation.

### [CR-013] P2 — The deploy helper rejects two documented public configuration settings

**Deployment compatibility · High confidence · Confirmed by local fixture · S**

`.env.example:2-11`, `README.md:318-319`, `next.config.mjs:14-20`, `scripts/deploy.mjs:21-27` and `:83-84`. The frontend supports `VITE_API_GUIDE_URL` and `VITE_FRONTEND_REPO_URL`. The deploy helper uses the example environment file as its allowlist, and that template omits both. A dry run using an isolated example file with the guide override failed with an undeclared-setting error before invoking the deployment CLI. Operators using the documented override cannot deploy through that helper.

**Fix and regression.** Add both supported public keys to the template and test a dry run with each override. Keep rejection of genuinely undeclared settings.

### [CR-014] P3 — A Spot approval toast stays visible after switching wallets

**Account-scoped UI · High confidence · Confirmed by code trace · S**

`src/features/pending-requests/WalletApprovalNotifications.tsx:12-33`, `src/app/App.tsx:105`. The dashboard creates an indefinitely visible approval toast with a wallet-specific ID. Disconnecting or switching wallets stops new toasts for the old wallet but never dismisses the visible one. The next account still sees “The team approved your workspace” for the previous account.

**Fix and regression.** Remove the previous account's visible notifications on disconnect or switch. Record a permanent dismissal only when the user explicitly dismisses the toast. Test wallet A → B → A with an undismissed approval.

## Verification results

Environment used for the isolated checks was macOS ARM64, Node 22.23.1, npm 10.9.8 and Next.js 16.4.6. The working copy used the existing dependency installation. The production build used a synthetic public WalletConnect ID and an isolated environment.

| Command | Result |
| --- | --- |
| `npm run lint` | Passed. |
| `npm run typecheck` | Passed. |
| `npm run test:spot-payment` | Passed, including the imported recovery tests. |
| `npm run test:referral-lookup` | Passed, including the imported registration, pending-request and open-interest tests. |
| `env -i PATH="$PATH" HOME="$HOME" NEXT_TELEMETRY_DISABLED=1 VITE_WALLETCONNECT_PROJECT_ID=00000000000000000000000000000000 npm run build` | Passed on macOS. Next generated all eight pages in its static generation stage and produced the API routes. |
| `npm ci --dry-run --ignore-scripts --offline --os=linux --cpu=x64 --libc=glibc --no-audit --no-fund --json` | Exited successfully on copied manifests, with a peer-dependency warning. The frozen plan omitted the Linux Lightning CSS binary. Repeated with `--long` in place of `--json` to inspect package names. |
| `node review-probes.mjs` | Temporary isolated fixture confirmed CR-004, the cache reuse in CR-006, the query replacement in CR-011, and CR-013. |
| `node spot-recovery-probe.mjs` | Temporary isolated fixture exercised the real Spot payment handler against an in-memory database. It confirmed the recovery responses in CR-002 and the prompt lock in CR-005. |

The fixtures used synthetic identities, stubbed wallet/chain/upstream responses and local data. No external transactions, live wallet signatures, deployments, package installs or production credentials were used. Findings labeled as code traces were checked across callers and guards. They do not represent observed production incidents.

## Coverage and gaps

| Module or flow | Depth | Examined and remaining boundary |
| --- | --- | --- |
| Root package, Next/Vite/Vercel configuration, environment template and deploy tooling | Deep | Install and build paths, public configuration, deployment allowlist and local scripts. Linux execution and hosted deployment remain unverified. |
| Perps onboarding, signing, deposits and submission | Deep | Step progression, scoped persistence, chain/token/amount evidence, historical target windows, wallet locks, recovery, typed registration and notification retries. Wallet/provider behavior was modeled locally. |
| Spot onboarding, payment and submission | Deep | ID allocation, owner/draft scope, payment tags, receipt checks, replacement and recovery, persistence and submission. Smart-wallet behavior was traced in code. |
| API entry points, shared server controls and PostgreSQL | Deep | Origin/body checks, access controls, request identity, delivery transitions and SQL constraints on critical paths. Migration history was inspected. SQL locking and production migration execution were not exercised on a real database. |
| Login, admin, pending requests and partner management | Deep | Authentication and session lifecycle, owner/admin action handlers, workspace edits, approval and registration metadata, query scoping and dashboard state. Google and Telegram were not contacted. |
| Perps, Spot and shared analytics | Sampled | Affiliate referral coverage and open-interest queries received a deep pass. Other metrics, market data, cache keys, private/public scopes and the vendor integration were sampled. No production latency benchmark. |
| App shell, routes, reusable controls, prompts and static content | Sampled | Navigation, account switching, loading/error states, integration links, public assets and relevant shared components. No interactive browser, visual or accessibility audit. |
| Tests, operational docs and migration/deployment instructions | Sampled | Both test entry points were run. Fixtures and existing audit notes were checked against current behavior. Deployment, release and operational instructions were traced to code for material findings. |
| Vendor internals, installed packages, generated bundles and external services | Not reviewed | Vendor interfaces and native package loading were inspected where called by first-party code. No independent vendor audit, external advisory scan, live chain test, hosted service test or production data access. |

## Unverified concerns

- **Large referral histories.** `server/affiliate-open-interest.ts:19-40` batches historical snapshots, while `src/features/perps-analytics/affiliate-api.ts:64` gives the client 20 seconds. A year of data for 1,000 indexed wallets can require roughly 53 sequential searches. Production latency and cache hit rate were unavailable. Benchmark that scope against representative indexed data before treating it as a performance defect.
- **Registry transitions and chain behavior.** Confirm whether production guarantees that a superseded contract remains callable for the entire advertised cache window. Exercise rotation, reorganization, and reverted smart-wallet receipts with controlled provider fixtures that match the deployed networks and wallets.
- **Platform and database verification.** Run the documented clean Linux install/build in a release runner and apply migrations to an ephemeral PostgreSQL instance with representative older rows. The audit verified the Linux dependency plan and application SQL paths locally. Actual hosted toolchain behavior, database contention and upgrade timings remain open.

## Prioritized remediation plan

| Order | Work | Effort and release check |
| ---: | --- | --- |
| 1 | Restore reproducible production installation (CR-001). | S. Gate the release on an empty-cache Linux build. |
| 2 | Recover paid Spot reservations and interrupted prompt claims (CR-002, CR-005). Include reverted smart-wallet attempts (CR-009) in the same recovery test matrix. | M per finding. Exercise lost storage, a hard reload before dispatch, a delayed broadcast and a finalized failed batch. A recoverable payment should never require a second transfer. |
| 3 | Restore Perps queued submissions (CR-003), release definite pre-broadcast failures (CR-004) and expose prior-hash recovery (CR-008). | M / S / S. Verify fresh-session resumption, gas replenishment and recovery from another device, with one workspace and one deposit. |
| 4 | Revalidate changed contract targets and payment evidence (CR-006, CR-007), then make workspace edit/cancel notifications recoverable (CR-010). | M each. Exercise registry rotation, orphaned receipts and acknowledgment followed by a commit failure. |
| 5 | Correct the admin runbook and deployment overrides (CR-012, CR-013). Preserve good analytics data and wallet-scoped notifications (CR-011, CR-014). | S each. Verify the operator procedure, both public overrides, failed polling and account changes. |
