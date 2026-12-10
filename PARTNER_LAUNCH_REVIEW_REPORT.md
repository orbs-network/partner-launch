# Partner launch review · 10 December 2026

A Spot or Perps payment could be claimed and its workspace saved while the workspace stayed hidden after a Telegram failure. The wallet could then encounter an existing-workspace conflict on retry. The submission handlers now commit the verified workspace, payment claim and notification reservation together. Refreshing My workspaces shows that workspace even when delivery is uncertain. The user approved this creation policy and enforcing Perps referral eligibility in production.

## Findings

| Task | Priority | Result | Evidence and validation |
|---|---|---|---|
| PL-01 · Notifications | P0 | Fixed for creation | `server/setup-notification.ts`, `request-repository.ts` and `retry-workspace-notification.ts` separate creation and delivery. Both product journeys exercise a Telegram 503, a page reload, one payment and a visible workspace. Unit cases cover retries and ambiguous delivery. |
| PL-02 · Payment recovery | P0 | Fixed identified recovery gaps, with limits below | Spot saves recovery information before opening the wallet, checks the workspace tag on a direct receipt and accepts a known hash on a fresh device. Database uniqueness and signed claims still bind payment to the workspace. Perps uses its persisted wallet/network deposit and registration proof. The two-wallet browser case and payment suites cover recovery and conflicting claims. |
| PL-03 · Financial verification | P0 | Hardened and tested locally | The payment fixtures now transfer 100,000 token units and run the production database constraints. An explicitly blank Spot recipient fails closed. The deploy helper checks recipient overrides. The server checks Spot transfer logs and tagged calls, and Perps checks the selected lane, payer, target and canonical receipt. Historical verification fixtures are retained. |
| PL-04 · Authorization | P1 | Fixed confirmed exposures | Production ignores the Perps referral override. Public wallet summaries expose only the presence of an edit. The private endpoint verifies the signed login and stored owner and removes contact from the response. Browser tests cover public, unsigned, correct-owner and wrong-owner reads. Admin decisions and notification retries emit structured operator events. |
| PL-05 · Concurrency | P1 | Partial | Workspace creation releases the SQL connection before calling Telegram. Notification attempt counters prevent stale operators from acknowledging a newer attempt. The Perps owner lock and unique payment indexes serialize claims. Registry and chain verification can still occupy a database connection. Load and pool saturation have not been measured. |
| PL-06 · API reliability | P1 | Partial | Submission errors carry additive codes, messages and retry hints alongside the existing error string. Duplicate fee conflicts direct the user to My workspaces. The existing read clients and query cache handle read retries and background status loading. Other route families retain their own error contracts. Edge enforcement requires deployment configuration. |
| PL-07 · Lifecycle | P1 | Fixed committed-cancellation retries; ambiguous sends remain | An authorized retry can acknowledge a workspace already cancelled without sending a second notification. Cancelled rows cannot be reported as newly created by replaying the old submission. Cancellation changes the portal record. Refunds and disabling live trading require independent decisions. |
| PL-08 · Regression coverage | P1 | Expanded | The browser runner uses disposable wallets, local Anvil, isolated PostgreSQL and simulated upstreams. The payment and registration suites exercise individual errors. No hosted-provider soak test, production database test or real-wallet transaction was performed. |
| PL-09 · Onboarding UX | P2 | Fixed saved-workspace dead end | Completion and My workspaces both explain pending team notification and survive refresh. Status prefetch, the existing payment card and the two-step pay/create interaction are retained. Desktop and phone cases exercise the paths. |
| PL-10 · Copy | P2 | Fixed | Removed the unsupported Perps review deadline. Spot retains its stated review window for delivered requests. Payment, creation, notification and activation now have distinct feedback. |
| PL-11 · Prompts | P2 | Updated | The shared hosting guidance asks for permission to publish. Configured link overrides reject embedded URL credentials. The four referenced official skill files were reachable during review. Upstream skill links still track a moving branch; reachability does not validate future revisions. |
| PL-12 · Architecture and docs | P2 | Updated current contracts | README, project instructions, prompt examples and change log reflect the creation policy. The retry handler is shared by both products. The changes reuse existing tables and indexes. Historical onboarding notes remain for compatibility. |

## Operations and payment recovery

- **Saved workspace, missing team message.** Open the workspace in admin. A definite rejection is queued. Select **Send workspace to team**. For an uncertain attempt, first check the team chat for the workspace ID. Confirm delivery if found, or mark the attempt for retry if missing. Approval and registration have their own checks. Telegram does not offer an idempotency key. A retry sends a workspace reference and does not reconstruct transient contact details.
- **Spot transfer without its draft.** Connect the paying wallet, enter the original app name and open the fee step. The app checks existing records and recent tagged transfers. If the transfer predates the scan, get its Arbitrum transaction hash from the paying wallet's history, append `#spot-payment=0x…` to the fee-step URL, and reload. The server verifies the transaction against the workspace before claiming it. Uncertain funds should be reconciled before another transfer. Without a saved starting block the automatic scan covers the latest 5,000 blocks. If both the original signed quote and the previous recipient configuration are lost, escalate to operations with the transaction hash.
- **Perps deposit without its draft.** Reconnect the payer and select the original network. Verify its existing deposit, then complete any outstanding registration signature. An unavailable registry or RPC should be retried with the existing payment. A production URL flag cannot authorize a wallet with an ineligible existing referral.
- **Amount and finality.** Spot charges 0.1 native USDC on Arbitrum One. Perps deposits 0.1 USDC into the owner's trading account on the selected supported network. The server checks successful canonical inclusion. Spot verifies finality before dismissing a mismatched or reverted transfer. Successful inclusion can precede final settlement. Raising confirmations on individual networks changes the wait before creation and needs a product/operations decision.
- **Rollout.** Apply the existing migrations through 039 with the project's normal process. This patch adds no migration. Keep the receipt signing key stable across instances and releases. Configure the documented recipient, chain gateway and server-only credentials. Review any outstanding `queued` or `sending` rows in admin. Production row counts, configuration, hosted log retention and WAF rules were not inspected.

## API inventory

All names below are under `/api/`. Same-origin and rate checks alone do not establish ownership.

| Routes | Caller, authority and dependencies |
|---|---|
| `spot-submit`, `perps-submit` | Setup creation. Signed product-specific proof, verified funding, PostgreSQL, chain/registry and Telegram. Exact attempts reuse the stored outcome. A new creation cannot consume another workspace's fee. |
| `spot-payment` | Funding step. Wallet status returns public transfer information and a server-signed quote. Legacy recovery/reservation actions use an owner proof or attempt-scoped credentials according to the action. PostgreSQL and Arbitrum RPC. |
| `perps-deposits`, `perps-account-balance`, `perps-deposit-target`, `chain-collateral` | Funding and lane reads. Wallet/network and on-chain target state are public. The deposits POST registers chain-verified evidence, without authorizing spending. Account-balance is a GET compatibility route. |
| `wallet-requests`, `request-status`, `workspace-recovery` | Wallet catalog is a public display projection. Individual request status requires its secret. Pending edit contents require the signed owner and matching workspace ID. PostgreSQL. |
| `workspace-edit`, `perps-app-url`, `renew-registration` | Owner changes and registration renewal. Check the applicable login or action-specific signature, workspace identity and version or eligibility. PostgreSQL and product-specific verification/notification dependencies. |
| `spot-cancel`, `cancel-partnership` | Spot cancellation proof or partnership owner login/scoped removal capability. Check selected workspace and confirmed name or signed details. Telegram and PostgreSQL. Committed cancellation can be recovered. A send accepted upstream followed by a lost acknowledgement can still need operator reconciliation. |
| `perps-status`, `spot-status`, `affiliate-availability`, `spot-app-id-status`, `perps-referral`, `partner-registry-status`, `website-status` | Public setup and workspace status lookups. External registry, network configuration and website checks depend on the route. Client status queries share cached reads. |
| `analytics-access`, `analytics-stats` | Protected analytics. Origin-bound wallet login and verified scope are checked server-side. |
| `perps-affiliate-analytics`, `perps-trader-metrics`, `current-token-interest`, `dex-changes` | Public workspace and market summaries or release information. Rely on indexed trading data, registry or upstream release information. Scope and cache behavior depend on the route. |
| `admin-requests`, `session-logout` | Google sign-in challenge, domain and nonce verification, session checks, workspace review, approval and notification reconciliation on the admin route. Logout handles session cleanup. Confirm log retention with the hosting operator. |
| `rpc` | Browser gateway for allowlisted read methods on supported networks. Upstream credentials remain on the server. |

Protect expensive chain, analytics, authentication and mutation routes at the edge. The in-process rate counters are per warm instance. Configure shared throttling and monitor 429s, handler latency, SQL pool occupancy, queued notifications and unresolved sends. Keep reusable wallet proofs, tokens and RPC credentials out of logs.

## Verification entry points

The shared submission transaction starts in `server/setup-notification.ts:53`. Admin retries start in `server/retry-workspace-notification.ts:5`. The on-chain receipt checks are in `server/spot-fee-chain.ts:60` and `server/perps-deposit-receipt.ts:23`. The fresh-device lookup starts in `src/features/onboarding/spot/spot-transfer-receipt.ts:25`. The private edit read is in `src/pages/api/workspace-recovery.ts:9`.

## Release limitations

The local tests address the confirmed workspace-loss and public edit-disclosure bugs. Production sign-off still depends on an authorized operator checking the configured recipient, RPC features (including smart-wallet tracing), migrations and notification reconciliation. Finality thresholds, domain-wide admin membership and any cancellation/refund policy change require explicit ownership. Wallet login proofs can be reused until expiry within their origin. Per-action nonces, an independently retained audit trail, cancellation reconciliation after uncertain delivery, and concurrency testing under production-like load remain follow-up work.

## Validation

| Command or check | Result and scope |
|---|---|
| `npm run typecheck`, `npm run lint` | Passed on the integrated working tree. |
| `npm run test:spot-payment` | Passed. Includes fee matching, signature and quote checks, rejected claims, recovery, delivery uncertainty and guarded admin retries for both products. |
| `npm run test:referral-lookup` | Passed. Includes wallet-scoped lookup, existing referral eligibility, funded submission, registry failure, signature vectors, historical records and retries. |
| `npm run build` | Passed with the Next.js production compiler. Intermediate checks encountered a build lock and incompatible telemetry callback signatures while concurrent edits were in progress. The checks were rerun after integration. |
| `npm run test:e2e` | All 25 desktop, mobile and tablet browser tests passed in the isolated environment. The baseline suite had 21 passing cases. |
| `npm run test:e2e -- -g 'unconfirmed team delivery'` | Four isolated desktop and mobile cases passed. Both Telegram and the telemetry collector returned errors. Each product still completed, appeared on reload and issued exactly one simulated payment. |
| `git diff --check` | Passed. |

The browser suite builds a temporary checkout and uses local chain, database, registry, identity and notification fixtures. These results cover restoration after broadcast, fresh-device Spot recovery, competing Dex IDs, wallet isolation, unsigned private lookup, owner and wrong-owner reads, and retrying a committed cancellation. Dedicated chain-reorg injection across all supported networks, an adversarial two-process database stress run, a post-acknowledgement database outage during cancellation, and a real provider outage were outside the executed matrix. The deploy command and production migrations were not run.
