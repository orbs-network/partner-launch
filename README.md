# Orbs Partner Portal

For current workspace creation, notification recovery, payment recovery and the API access inventory, see the [partner launch review](PARTNER_LAUNCH_REVIEW_REPORT.md).

Spot and Perps share the PostgreSQL table `workspaces`. Apply `migrations/030_rename_workspaces.sql` with the server release that uses this name. Configure the server-only `PORTAL_DATABASE_URL`. The workspace sync action is temporarily hidden for both products. When enabled, the Spot sync dialog reads the eight latest commits from the [Spot template repository](https://github.com/orbs-network/orbs-spot/commits/main). The Perps sync dialog reads the eight most recent entries from [the public frontend changelog](https://github.com/orbs-network/perpetual-hub-frontend/blob/main/docs/changelog.md). The portal does not track whether a DEX has applied a change. On databases with the historical migrations applied, run `migrations/018_requests_only.sql` alongside the release that verifies browser-held signatures. It removes the old wallet sessions, used nonces, and affiliate proof tables. Existing setup rows are preserved. Users with only a legacy session cookie sign again on their next protected action.

Migration 021 preserves historical Perps funding evidence by wallet and network. Admin details display a deposit amount when a verified transaction receipt exists. A legacy balance check remains a separate kind of evidence.

Apply `migrations/022_perps_verified_deposit_primary_key.sql` after migration 021 to give each Perps deposit record a primary key for the Neon table editor.

Migration 025 added registration proof storage under the original table name. After migration 030, apply `migrations/031_workspace_dex_registration_proof.sql` to retain historical proofs on the renamed table. Unsigned Perps requests leave this column empty.

Apply `migrations/026_spot_deposits.sql` after migrations 020–025. Spot and Perps read recorded deposits and manual credits from the database on page load. Apply [migration 043](migrations/043_unclaimed_spot_receipts.sql) before deploying this change. Apply [migration 044](migrations/044_spot_one_usdc_fee.sql) before collecting the 1 USDC fee. Spot records a verified fee in `spot_deposits` when the transfer confirms. The signed setup claims the receipt and assigns the Dex ID. Unrecorded browser transactions are not reused by either payment button. Migration `029_rename_perps_deposits.sql` gives the confirmed Perps deposits table its current name, `perps_deposits`. Apply `migrations/027_remove_perps_deposit_attempts.sql` after deploying the portal version that no longer uses deposit attempts. Set a stable, secret 64-character hexadecimal `SPOT_PAYMENT_RECEIPT_KEY` and configure the Arbitrum-capable `RPC_URL` in every server environment. `SPOT_DEPLOYMENT_FEE_RECIPIENT` optionally overrides the default Arbitrum One recipient `0x4677bE1D35103D5A0c5951Ad75A2caaaaB67E4eE`; changing the recipient does not change outstanding payments. Keep the receipt key stable across deployments and instances so verified payments remain recoverable. For smart wallets that batch their token transfer, the Arbitrum RPC must support `debug_traceTransaction` with `callTracer` to verify the payment call. `npm run test:spot-payment` checks transfer matching and fee claims without sending funds.

Run `node --experimental-strip-types --env-file=.env.local scripts/migrate-partner-ids.mjs` to populate the shared `partner_id` column and remove the old `app_id` column. Spot IDs use the existing configuration-key generator; Perps IDs retain their original values. Partner IDs are unique case-insensitively within each product, including cancelled requests; Spot and Perps can use the same ID. If existing requests have duplicate IDs within a product, the migration rolls back and the conflicts must be resolved first. Deploy compatible server code alongside this migration: older deployments still require `app_id`.

Workspace edits and cancellations commit after Telegram acknowledges delivery. For a queued Spot or Perps submission, **Send workspace to team** retries delivery using the original verified workspace.

Workspace creation records Telegram delivery on the workspace row. Apply [migration 037](migrations/037_workspace_notification_fields.sql) with this release. It also upgrades databases that applied migration 034, preserving existing attempts and removing the old table. The Perps onboarding UI reads the connected wallet’s recorded deposits on the selected network. For either product, opening the portal with `?skip-tg=true` saves a signed setup without queuing a Telegram message. After updating the server, apply [migration 039](migrations/039_drop_perps_deposit_target_windows.sql) to remove the obsolete registry history table. For an unconfirmed Telegram notification, open the workspace in admin, check the team chat, then confirm receipt or mark it for retry and use **Send workspace to team**. Approval is a separate action. The signed registration and its expiry are available in the same workspace after an owner renews it.

Apply migrations 040 through 042 in order with the admin deposits release. A signed-in Orbs admin signs each grant with `0x50015A452E644F5511fbeeac6B2aD2bf154E40E4`. The signature covers the product, amount, recipient wallets, admin email, portal origin, expiry and grant ID. Each credited wallet gets one row in `spot_deposits` or `perps_deposits` with the original signed message, signature and grant ID. The transaction hash stays empty. Each wallet can use one credit per product on Arbitrum One. The signed setup consumes the credit. The deposits list shows who granted each credit and whether it has been applied. [Migration 042](migrations/042_deposit_credit_proofs.sql) copies existing proofs and preserves workspace claims. Historical grants that created zero deposits are archived if present.

Admin sign-in uses a seven-day signed cookie. Sign-out clears it from the browser. Rotating `ADMIN_SESSION_SIGNING_KEY` invalidates all outstanding sessions. Databases without an `admin_sessions` table can skip migration 033. Open `/admin` with a verified Orbs Google Workspace account to search all submitted Spot and Perps workspaces by name, ID or owner wallet, check their workspace and trading statuses, and publish Spot DEX changes. Apply `migrations/028_unprefix_tables_and_drop_admin_sessions.sql` with this server release. Set the server-only `ADMIN_SESSION_SIGNING_KEY` to 32 random bytes encoded as 64 hexadecimal characters, shared across all instances. Register each portal origin (including the local development port) under Authorized JavaScript origins for the web OAuth client in `src/config/admin-google.ts`. Google sign-in requires a verified `@orbs.com` email and the signed `orbs.com` hosted-domain claim. The portal verifies the signed session cookie and its origin and expiry on every admin action.

The Portal sends one `app-visit` per document load to `https://bi.orbs.network/putes/partner-portal`. Spot fees and Perps deposits report the payment attempt, broadcast transaction hash, and confirmation or failure. Setup submissions report the attempt and its outcome, including wallet rejection. A refresh starts a new visit. Restoring a wallet, payment, or setup and navigating between steps are silent.

In Elastic Discover, use the index pattern `orbs-partner-portal.*` with `timestampIso` to include historical records. Filter by `sessionId` and sort by `storyStep` to follow a visit, or group by `operationId` to follow one payment or submission. `submission-success` records a server acknowledgement, and `notificationDelivered` records whether the team notification succeeded. Collection is best effort and excludes mock sessions, contact details, signed payloads, credentials and raw error text.

Spot configuration matches and enabled Perps lanes are checked separately from team approval. A Spot key match does not prove ownership or approval. Signatures and proofs are excluded from analytics.

A new Perps setup carries a suggested Partner ID derived from its DEX name or retained from its draft. Assignment and activation require separate team review.

This Partner Portal workspace helps creators prepare a branded DEX or integrate dPERPS into an existing app, bot or service. It uses Next.js, React, RainbowKit and wagmi, viem, TanStack Query and a locally persisted Zustand draft.

Welcome offers **Launch spot** for a ready-made Spot UI or an existing DEX. The flow is Integration → App name → Platform fee and revenue wallet → Build your DEX or integration instructions → Review → deployment fee. Spot supports multiple chains and does not ask for a single chain. The platform fee ranges from 0% to 1% in 0.001% increments. Spot uses the connected owner wallet for fees. Historical DEX URLs are retained in saved records. Details edits clear policy acceptance. Before submission, the owner pays a one-time 1 USDC deployment fee on Arbitrum. The portal verifies the successful USDC transfer in its canonical Arbitrum block to the configured recipient and binds it to the owner and Spot Partner ID. The portal follows transfers started in the open payment step. If payment remains unrecorded, clicking **Submit fee** or **Deposit** starts a fresh wallet transaction. After a confirmed failure, Deposit checks the current Arbitrum USDC balance and requests a fresh wallet approval.

After confirmation, **Submit setup** asks the deposit wallet to sign the Spot workspace details and the Arbitrum transaction hash. The server checks the signature against the payer on the verified transfer before submitting the workspace. Cancelling the signature leaves the deposit available to retry.

Spot’s revenue wallet field includes the same **Use my wallet** action as Perps, sharing the button and explicit connection helper. An already connected wallet fills only on click; otherwise the action opens the wallet picker. When the entered address matches the connected wallet (ignoring casing/outer whitespace), the action becomes invisible while preserving its space so the label/input row stays fixed. It is disabled, excluded from keyboard focus and hidden from assistive technology until edits, wallet changes or disconnect make it relevant again. Cancellation preserves manual input and permits retry; late or stale connection results cannot overwrite a changed setup. Navigation stays locked while the field connection is pending. Filling clears policy acceptance and never signs, logs in, switches chains or transfers funds.

After saving, **Supported Spot chains** directly introduces all 22 networks with their names and local logos, without a repeated availability sentence, using the numeric entries of [Spot config.json](https://github.com/orbs-network/spot/blob/3b0fba9b91c696033a9d61b965ec4ed179b09c31/config.json). The `*` shared-defaults entry is excluded. The pinned display catalog is `src/config/spot-chains.ts`, separate from perpetual lanes and wallet networks; update it against the upstream numeric keys when support changes. Asset sources are recorded in `public/chain-logos/README.md`. The list is informational and does not activate the saved app or configure fee routing. It requires no runtime config request or loading stage.

New Spot submissions save the IDs and names from that catalog in the setup's `details.spotNetworks`. Workspace details show this submission-time snapshot, even if the catalog changes later; a snapshot does not establish that a specific DEX is deployed on those networks. Older requests without a snapshot show **Not recorded** rather than assuming the current catalog is historical fact.

Only the final Spot Review step and the saved summary link to the official [Spot integration docs](https://docs.orbs.com/advanced-orders/shared), using `SPOT_DOCS_URL` from `src/config/links.ts`. App name, DEX URL and Fees wallet omit this link. Documentation opens in a separate tab without changing the draft.

After saving, Spot shows **Approval pending** in the same ActivationStatusCard used by Perps, with its pending spinner, reduced-motion override and accessible description/status announcement. It replaces the old inline pending sentence. The Spot card checks for a matching suggested Partner ID in the public configuration; this is not an approval receipt or proof of ownership. Delivery is not approval or activation. The supporting copy states that partner approval can take up to 48 hours, alongside the existing integration-while-waiting guidance. Delivered Spot records repeat that window on a separate line in the Pending requests description; local unsent records and Perps do not. This user-provided estimate adds no countdown or automatic approval.

Spot completion offers a copyable integration prompt and access to Your setups. The owner signs in with their wallet to view submitted requests. Create new starts a blank Spot setup without changing an independent Perps draft.

Confirming **Start over** in an unfinished Spot setup clears that Spot draft and returns to the main Set up perps/Set up Spot choices, removing `?setup=spot`. The independent Perps details and submitted requests are preserved; only its navigation returns to Welcome. Keep my progress/Escape preserve the current step and return focus. Spot completion’s Create new still starts a blank Spot setup. Perps uses `?setup=perps` while the wizard is active; the saved draft and current step remain in local storage. Back to Welcome, Start over, and successful submission remove the route marker without putting setup details in the URL. A direct Perps link opens the saved unfinished step or a new App name step.

Perps collects 0.1 USDC in the owner’s trading account. The owner then signs the DEX ID registration, which the server verifies through `/api/perps-submit`. Spot asks the wallet to approve the Arbitrum transfer directly. The server verifies the transfer before crediting the fee and assigning the Partner ID. Apply `migrations/032_spot_wallet_prompt.sql` and `migrations/036_spot_deposit_drafts.sql` before deploying this Spot payment flow.

Perps creators choose an integration, enter their DEX name and optional contact, select Arbitrum One, and set their trading fee and revenue wallet. Ready-made UI integrations can include a website. Review records acceptance of the current terms. **Deposit & submit** shows the amount and selected network. As soon as the deposit transaction succeeds, **Submit setup** requests the owner’s DEX ID signature and sends the verified registration and setup details to the team.

**My setups** is available at `/setups` and shows Spot requests, unsigned Perps requests awaiting review, and established Perps workspaces for the connected submitting wallet without a signature. Established workspaces can display Spot order history or Perps analytics. Unsigned Perps requests show their review status. Perps analytics uses the connected address without requesting a signature. Wallet connection does not authenticate the caller to the server: anyone who knows an address can request that wallet's displayed setup summaries. Previously saved additional app owner wallets remain request details and do not associate those wallets with the request; the setup form no longer collects them. Spot cancellation requires a separate, request-bound wallet signature; administration and workspace access retain their own authentication. Workspace edits require an origin-bound signed login from the submitting wallet. The server verifies that proof before updating the portal record and notifying the team in Telegram. Existing approval status is unchanged. Partner IDs cannot be changed through workspace edits. Approval changes the portal record; trading configuration must be updated separately. Approval does not establish trading activation. Previously saved browser-local summaries remain untouched and are not automatically assigned to a wallet.

Active Perps steps and Perps completion show **Set up perps** above their headings, matching Spot’s **Set up Spot** label. Both use the shared SetupLabel with a decorative product icon, consistent type/color/spacing and no additional label on Welcome.

The shared header uses the official Orbs logo without a subtitle, black in light mode and white in dark mode. Product copy elsewhere uses **dPERPS**. Perps uses one app setup route, with API integration offered after submission; technical settings use accessible native disclosures or optional settings. Inputs are 48px tall (percentage inputs 44px), with border feedback instead of an outer focus outline. Existing shared controls, theme tokens, keyboard focus, reduced motion and System/Light/Dark appearance behavior remain in use.

Filled primary, secondary and destructive buttons are borderless, including navbar controls. Outlined actions retain their border; keyboard focus keeps the shared visible outline.

Creator/API and Spot footers reuse one `StartOverButton` built on the shared Button primitive: a 44px touch target, equal 12px horizontal padding, 11px text and the same hover/focus/disabled states at desktop and mobile widths. The confirmation dialog keeps its separate destructive confirmation action and returns focus to the shared trigger on cancellation.

Page/session/analytics/chart/announcement-image loading uses accessible skeletons with reduced-motion support. Lazy Spot loading retains the normal header and a card-shaped skeleton instead of visible loading text. Skeletons disappear as soon as the actual work completes; no synthetic step or minimum loading duration is added. Wallet signing, connection and submission actions retain accurate progress feedback.

Components describe the interface; feature-local hooks handle navigation and wallet work. Non-React signing, validation, estimates, storage and migration stay in focused modules. Prefer Tailwind utilities and shared control variants; custom CSS is limited to theme tokens, base defaults and motion.

Typography uses the same Montserrat font files as [orbs.com](https://www.orbs.com/),
self-hosted in `public/fonts/montserrat/` with their SIL Open Font License.
The shared Tailwind font tokens cover page text, inputs, identifiers and toasts;
`src/config/typography.ts` supplies the same family to light/dark wallet dialogs
and generated preview cards. The Latin font is preloaded before the app starts.

The header logo matches the current [Orbs website](https://www.orbs.com/): its local official gradient symbol beside uppercase Montserrat text, with the same weight, size and spacing. The symbol retains its colors in both themes, while the text follows the Portal theme. The existing accessible Orbs home link is unchanged. See `public/orbs/SOURCES.md` for provenance.

The shared navbar stays at the top while scrolling, with an opaque theme background and a border. Its height is 84px on desktop and 74px at widths up to 720px; document scroll padding keeps section targets and focused content clear of it. Menus and dialogs stay above the navbar.

Spot pending requests offer **Cancel request**. The server verifies a cancellation-specific signature from the submitting wallet, locks the pending database row, sends the cancellation to Telegram and marks the record cancelled after delivery. The request stays pending if delivery fails. Cancellation requests notify the team and do not themselves deactivate an app.

## Spot Telegram delivery

Perps submissions use the same bot and group through `POST /api/perps-submit`. The server validates the current policy, single network and public details, delivers the summary to Telegram, and stores a pending request in PostgreSQL. Contact appears only in the notification. The connected address and suggested Partner ID identify the request for review. Workspace ownership, analytics access, token spending and trading activation require separate authorization.


Create a bot using [@BotFather](https://t.me/BotFather), add it to the destination group/channel and allow it to post. Configure these **server-only** environment variables in the Partner Portal Vercel project (Production, and Preview if needed), then deploy the updated source:

| Variable | Value |
| --- | --- |
| `SPOT_TELEGRAM_BOT_TOKEN` | The BotFather bot token. Never prefix with `VITE_` or commit it. |
| `SPOT_TELEGRAM_CHAT_ID` | The exact numeric destination chat ID, including its minus sign for groups. |

For local development/preview, put the same settings in ignored `.env.local` and restart the Next.js server. Static-only hosting cannot serve these endpoints. The bot sends the request heading, original app name, a generated camelCase Partner ID, DEX URL when supplied, and fees wallet. For example, `denis test app` produces `denisTestApp`. The server derives the ID from the validated name for both submission and cancellation notifications, treating spaces/hyphens as word separators, lowercasing words and capitalizing subsequent words while preserving Unicode letters. The generated ID is a suggestion, not a reserved or activated registry entry; no caller-supplied ID is trusted. Policy validation and internal submission timestamps are retained but omitted from the Telegram message. Cancellation uses the **Spot setup cancellation request** heading with the same identifying fields, without a new policy-acceptance requirement. The destination and message templates are server-controlled; request data cannot select another chat or arbitrary message.

Next.js API routes reuse the server handlers and validators; the routes run in the Next.js Node server.

All three notification endpoints reject cross-origin browser requests, non-JSON/oversized bodies and invalid names/wallets/optional URLs. Submission additionally requires current policy acceptance; cancellation validates the identifying fields without accepting a new policy. Portal POST requests wait for a response. GET requests retain their timeouts. Once a verified workspace commits, creation returns success even when notification fails. The response reports delivery separately. Cancellation requires acknowledged delivery. The endpoint limits attempts per client IP per warm function instance (5/minute); configure a Vercel WAF rate-limit rule covering `POST /api/spot-submit`, `POST /api/spot-cancel` and `POST /api/perps-submit` for protection shared across instances. Origin checks and this public form do not authenticate a wallet. Telegram `sendMessage` has no idempotency key: an uncertain network outcome followed by a manual retry may duplicate a message. No automatic delivery retry or exactly-once guarantee is claimed.

## Run locally

Use Node.js 22.12 or a newer supported LTS release.

This standalone project lives at `/Users/denis/Documents/projects/partner-portal` and supports both Spot and Perps. For a new checkout, copy [.env.example](.env.example) to `.env.local` and fill in your WalletConnect project ID and the settings for the services you use. Run from the project root:

```sh
npm ci
npm run dev
```

All required source is in this checkout. `vendor/README.md` records the extracted analytics modules; no sibling repository or npm workspace is required.

Open the local URL printed by Next.js, normally `http://127.0.0.1:3000`. Use `npm run dev -- --port 3001` to choose another port.

```sh
npm run typecheck
npm run lint
npm run build
npm run preview
```

## Running the production server

Run `npm run build` followed by `npm start` on a Node.js host. The Next.js server serves the application and its API routes together; database and Telegram credentials remain server-only. When HTTPS terminates at a reverse proxy, set `PORTAL_PUBLIC_ORIGIN` to the exact public origin (for example `https://launch.orbs.network`) and preserve the original Host header. This keeps origin checks and secure cookies correct without trusting forwarded headers. On Vercel, the existing environment variables remain supported; Vercel may package Next.js routes as platform functions.

## Deployment

The deployment runner lives in [`scripts/deploy.mjs`](scripts/deploy.mjs). It resolves repository inputs from its own location, independently of the shell’s working directory. Install the Vercel CLI with `npm install --global vercel`, then run from this directory:

```sh
npm run deploy -- --dry-run     # Print the production target; no Vercel commands
npm run deploy -- --build-only  # Pull settings and build; do not publish
npm run deploy                 # Confirm, publish, verify, then log out
```

The target is project `prj_FuUQY7dLPoEwSzrFfXThDwldZhrN` in organization
`team_t6YZC010wIUd8yFGN6mkglL9`, the same organization as `admin-frontend`.
After verifying the project and organization, publishing sets Root Directory to
the repository root (unset/null; the CLI uses `--auto-detect root-directory`) and Framework Preset to Next.js if needed, then pulls and verifies
them again before building. Other remote settings are left unchanged.
Build-only does not change remote settings and reports the actual root/preset
if they need configuration. `vercel.json` specifies the standalone `npm ci` install,
build command, and Next.js framework preset. Activation status is a local mock function and needs no registry endpoint or rewrite. Authenticated analytics endpoints remain Node functions.

Copy `.env.example` to `.env.local` and fill in the values for the deployment.
Both build-only and publish read portal settings from that file. An omitted optional
setting uses the application default. Add new portal setting names to `.env.example`
so the runner can identify which variables belong to the app.

The runner uses your Vercel CLI login, pulls platform settings and builds a temporary
snapshot of the current tracked and non-ignored source edits. It passes portal
settings to the build process and supplies the same values to the published
deployment through Vercel's runtime environment. The env file stays outside the
source snapshot. Git and dashboard deployments use the Vercel project's own settings.

Build validation compares the generated page title with the title in the staged
source `src/pages/_app.tsx`, so branding changes do not invalidate correct output. Publishing
waits for the returned deployment to be READY and checks that its HTML has the same
source title and references the new build's script assets. It prints the actual deployment URL;
no custom domain is assumed. Temporary files are removed and `vercel logout` runs
after verification or any failed publishing attempt. Logout failure makes the
command fail and requests manual logout. Dry-run, cancelled, and build-only runs
keep the session; build-only output is saved under
`.vercel/local-builds/partner-portal` at the repository root.

## Analytics after wallet sign-in

The signed-in **Workspace** and **Analytics** pages share one selected workspace.
Analytics uses the extracted Partner Analytics snapshot’s period activity, top markets, live
account/platform metrics, thirteen charts with expand dialogs, and CSV export.
It follows the selected saved workspace's exact registered Partner ID and
network. Unknown or not-yet-connected partners/networks and historical
multi-network workspaces show an unavailable state; they never fall back to
another partner's figures. **Global on Arbitrum One (42161)** remains the preview
assumption only when the wallet has no saved workspace. There are no independent
partner or network filters. The owned workspace selection, period (`24h`, `7d`,
`30d`, `90d`, `1y`) and view are preserved in the URL; workspace links still require wallet sign-in; My setups analytics requires only wallet connection. Live snapshots do not depend on the period selector. Cumulative
fees are user trading commissions, not partner earnings or available payouts.
A local saved request selects the requested scope but grants no analytics access.

Perps analytics checks the submitted wallet address for a current live partner-admin grant on the selected registered partner and network. My setups supplies the connected address without a signature; an address is only a claim, so anyone who knows an authorized address can request that partner's analytics. Treat these figures as accessible, not private. The separate signed workspace continues to supply and verify its existing login proof. Both routes require a same-origin request, resolve the requested partner and single enabled network against the live registry, and recheck the backend grant before reading analytics data. Requests and responses use `no-store`; wallet, workspace, network and period query keys isolate displayed results.

Next.js API routes use the shared server handlers. The shared
read-only service is `partner-analytics/lib/analytics-service.ts`; financial
aggregation, metric explanations, formatting and CSV logic remain in the
existing analytics app. The deployment runner includes these source modules
in its isolated snapshot, without the Next.js runtime. Registry lookup uses
`https://perps-api.orbs.network/api/v1/partner-registry`; unavailable or invalid
registry responses block analytics until they recover. The backend admin check
remains required for every selected lane. Admin checks do not send an Origin
header; the backend must accept originless server requests for analytics to work.
Static-only hosting does not serve these endpoints. Optional server settings are
`PARTNER_ANALYTICS_BACKEND_URL` (default `https://perps-api.orbs.network`) and
`ANALYTICS_BI_INDEX` (default `orbs-perps2.*`); neither is a `VITE_` variable.
Unauthorized wallets, pending activation and unavailable data show explicit
states rather than fabricated zero metrics.

### Local end-to-end tests

From the repository root, install the optional test tools and browsers once. The suite also requires Foundry’s `anvil` on PATH and a non-root account for PostgreSQL.

```sh
npm ci --prefix tests/e2e
npm exec --prefix tests/e2e -- playwright install chromium firefox webkit
npm run test:e2e
```

The runner builds a temporary copy with the configured Spot and Perps amounts and the production database constraints. It starts an isolated Anvil chain and PostgreSQL database, applies the migrations, and creates disposable wallets. Each browser case runs against a fresh loopback Next.js process. The suite exercises receipt and signature verification, delivery acknowledgements, and workspace persistence using local fixtures for Telegram, Google identity, registries and analytics. The existing `npm run test:spot-payment` and `npm run test:referral-lookup` commands cover payment recovery, historical amounts, and referral and registration checks.

To keep a successful run’s PostgreSQL records, use `npm run test:e2e -- --keep-db`, then `npm run qa:db`. The latter prints the real workspace and verified deposit rows and starts a read-only loopback database. Its private connection URL and query results are saved in the indicated run under the ignored `.local-qa/` directory. Stop it with Ctrl+C.

To write both onboarding journeys directly to the portal database configured in `.env.local`, run `node --env-file=.env.local tests/e2e/run.mjs --record-in-db --project=mobile onboarding.spec.mjs`. Each invocation creates a persistent `portal_qa_…` schema with empty copies of the three portal tables. The copies use the nonzero payment constraints. In the database table browser, select the printed schema or query its `workspace_deposits` view for workspace IDs, wallets, local-chain transaction hashes, amounts and statuses. The local blockchain and simulated notification service still handle every transaction and delivery.

## Creator and API paths

Welcome offers **Launch perpetuals** and **Launch spot**. The Perps deposit requirement appears after Review.

The Perps flow includes integration choice, DEX name, network, earnings, review, and deposit requirement. The ready-made UI path also includes build instructions.

On Networks, select Arbitrum One and choose **Next** to advance to Earnings. Fresh setups start with no selection. Other Perps networks are labeled **Coming soon**. Existing setups keep their recorded network.

1. **App name:** enter an App name of 3–80 characters: letters only, with a single space or hyphen between letter groups. Reject punctuation such as `/qqd`, digits, leading/trailing separators and repeated/mixed separators. Both Perps and Spot share this validation. Show validation beneath the relevant input with a red border only after an attempted submit, with no validation toast or format hint. Fields stay neutral before the first attempt; visible errors update as values are corrected. Apply this to App name/Partner ID, networks, wallets, extra fee and policy checkboxes. Preserve invalid input, field focus, busy/duplicate guards and valid submission behavior. Wallet-fill connection/cancellation feedback still uses attempt-scoped toasts. Existing API-marked saved drafts retain their original Partner ID field/validation; no new API path or metadata migration is introduced. There is no website whitelist feature in the Portal. Creator names retain the existing internal ID suggestion; API IDs remain exact and are never regenerated from hidden metadata. Keep restored IDs, validation, branding metadata and signed formats. The team confirms assignment at activation. This page has no website, network repeat, logo picker or color control.
2. **Networks:** select exactly one supported network. Radio selection replaces the prior choice in setup and workspace settings; keyboard arrows are supported. A fresh Perps setup starts without a selected network; saved choices remain intact. Network cards show selection through their border and background, with no visible radio circle. Native radios remain accessible; keyboard focus adds a whole-card outline. Workspace network cards use the same treatment.
3. **Earnings:** choose a revenue wallet and an extra trading fee of 0%–0.1% in 0.001% steps, defaulting to 0%. The fee is added on filled trading volume, not a percentage share of protocol fees.
4. **Review setup.** Check the details and accept the current terms. **Next** opens Deposit & submit.
5. **Deposit & submit.** Deposit 0.1 USDC on the selected network, or reuse a verified deposit for the same wallet and network. Choose **Submit setup** to sign the DEX ID registration. The portal displays **Setup submitted** after the server verifies the Dex ID signature and saves the setup.

All new Perps requests use the same app setup and deposit flow. After submission, choose the primary AI app-building action or open Add perps to your DEX with our API for the official guide, public client and copyable API prompt in one modal. API integration does not require a frontend fork or hosting project. Choosing API instructions does not edit launchPath, the submitted setup, policy acceptance, signature or receipt; only the prompt’s presentation mode changes. An explicit saved copy continues to own its Partner ID and networks. Existing API-marked records retain their metadata and proof formats.

The route retains numeric/stable positions: Welcome 0, Networks 1 (networks), App name/Partner ID 2 (partner), Earnings 4 (revenue), Review setup 5 (terms) and Deposit & submit 6 (funding). Position 3 (websites) is reserved for historical saved IDs, and is excluded from navigation and progress. Unfinished drafts on the removed Website step resume at Earnings, subject to the same prerequisite checks, retaining added URLs and all other details. Back/Next visits identity → networks → earnings; no saved step is renumbered or storage version changed. Historical origin metadata remains private inside signed records; no UI control edits it.

The internal [connection guide](../docs/partner-integration/01-connection.md#route-every-request-explicitly) and [signing guide](../docs/partner-integration/02-signing.md) establish that API integration uses an assigned Partner ID plus chain ID for request routing and signature scope. Their historical staging values are not copied into this setup. Use the assigned current endpoint, activated lane, contract and collateral configuration from the public guide or team. A caller assigned an existing lane uses its existing ID; preparing a new partner request does not activate one automatically.

## Names, branding and requests

`displayName` stores the human-facing DEX name. New workspaces use the DEX ID from the wallet-signed registration. Historical records retain their registered IDs and original proof formats.

Existing logo data and brand color remain in saved drafts and downloaded setups. App details does not collect these appearance preferences; agree the UI name, logo and colors with the integrator and apply them in the creator's public frontend copy. Existing branding metadata is a reference to confirm, not an instruction to apply a default appearance. Display-name, branding, wallet, cap, share, network and website edits clear review acceptance and terms evidence when their setup values change. Changing the operational identity clears the matching one-time setup confirmation; other edits preserve it and historical payment records.

The revenue wallet must be a non-zero EVM address. It is never inferred from a login/setup signer. After **Next step**, show invalid fields with red borders and their messages underneath, and focus the first invalid field. Before that attempt, fields remain neutral. Repeated invalid submissions keep the inline errors visible. Invalid restored fee settings remain blocked until the user explicitly chooses **Use default fee** beneath the fee error; no stored rate is silently changed, and stale actions cannot overwrite later edits. Revenue wallet, share and cap are local partner-economics requests, not API authentication inputs or live payout configuration.

`builderFeeTenthsBps` stores the per-order extra trading fee as an integer from 0–100: f=1 → 0.001%, f=10 → 0.01%, f=100 → 0.1%. Exact decimal parsing rejects negatives, out-of-range values and finer precision without rounding/clamping. The slider uses integer steps; Review, completion and workspace show the same three-decimal percentage. The value and per-order-builder-fee model are bound into the setup hash and included in private exports. Historical feeCapBps/requestedCreatorShareBps fields remain distinct to preserve existing signed records; they are never converted to builder fees. Old unsigned drafts need an explicit new fee selection, and submission rejects an absent or invalid builder fee.

Earnings shows the required revenue wallet and **Extra trading fee** only. Input and slider share integer f units, endpoints are 0%/0.1%, and Home/End select valid endpoints even after invalid input. The monthly example is removed. Use my wallet becomes invisible while retaining its layout space when the entered revenue address matches the currently connected wallet, ignoring address casing. The hidden control is disabled, skipped by keyboard navigation and hidden from assistive technology. It reappears for a different/empty address, wallet switch or disconnect without moving the field row. It retains its explicit field-fill-only connection behavior; it does not sign, log in, switch networks or move funds.

The fee-share slider keeps native range behavior with a fixed-size thumb and stable track/thumb colors across pointer hover and press. Only keyboard focus adds a small thumb ring. Its 44px interaction area, 0.01% steps, keyboard endpoints and percentage/input synchronization remain intact.

Review groups the app name/ID and its network badge in one header. The badge opens network selection; The identity Edit action opens App name/Partner ID, and earnings Edit opens Earnings. There is no separate Networks row. Review and the saved/sent Setup details preview use the same shared summary card: App name or Partner ID with its network badges, extra trading fee above the revenue-wallet explorer link, with no website section on Review, completion or the workspace. Typography, labels, spacing and field order stay consistent; Review adds the Edit actions and clickable network badges, while saved details stay read-only. Review’s Edit buttons are 32px tall with 4px vertical padding, including on mobile. Review, completion and saved setup details omit the fee cap; the stored rate, validation and private export retain it.

Requested rates, revenue routing and payouts remain pending activation; the Earnings step does not display projected monthly income.

## Confirmation and wallet safeguards

A Perps submission sends the current setup summary and a per-attempt request ID and token. The server binds retries to the original details and confirms creation after the verified workspace and deposit are committed. Telegram delivery is tracked separately.

The browser reuses the creation receipt if a local summary write fails. Refreshing an unfinished draft retains its attempt credentials for an exact retry.

Unsigned Perps completion displays **Setup submitted** and **Trading activation pending**. The corresponding pending summary has no management or analytics actions. Established Perps workspaces retain their registration and activation checks.

Historical signed proofs, receipts and their original verification formats remain available for older records.

Dormant live-USDC helpers remain unused. They currently target a separately assigned Arbitrum reserve/hedger account; do not reuse them as creator-account collateral or as selected-chain payment without confirmed configuration and recipient semantics. Their target verification, exact approvals, transaction-hash persistence and historical receipt observer remain intact. No real destination is invented or enabled by the mock preview.

The stable `funding` step ID opens **Deposit requirement**. Its Back action returns to Review.

The trading-fee-cap control is removed from Earnings. Existing disclosure animation utilities remain available, and the shared dialogs retain their existing motion and reduced-motion behavior.

Setup steps and their progress indicators change immediately for pointer and keyboard navigation, without a fade, slide or color animation. Replaced forms still unmount immediately, and heading focus/scroll behavior remains intact.

## Completion, publishing and sharing

Completion uses **Setup submitted**. Building/publishing an app and activating trading are separate stages. A simulated receipt never provisions a partner, collects payment, configures payouts, connects analytics or notifies the team.

Creator completion places **Launch your DEX in 2 minutes** directly after status and before collapsed **Setup details**. Completed setup details are read-only, with no edit action after submission. On phones, the primary action copies launch instructions and explains that building continues on a computer; failed clipboard access opens the selectable instructions. Desktop opens the assistant instructions dialog, with keyboard focus returned to its trigger after closing. The Codex/Claude folder-access and own-hosting-account guidance appears inside that dialog beneath its introduction, rather than below the launch button; the introduction avoids repeating it. Mobile retains its copy-and-continue-on-a-computer guidance. **Share your launch**, Workspace and Create new remain available. There is no developer-resource section or hosting selector. The requested flow reviews the branded preview before Netlify setup, checks availability of a `.netlify.app` address and reuses the creator’s recorded site. The creator signs in through their own browser. Free hosting requires current account/terms checks; costs, upgrades, automatic recharge and DNS changes require approval. Publishing does not activate trading or modify signed setup.

The shared Review and saved-details card visibly labels new Perps identity as **App name**, while existing API-marked records retain **Partner ID**. Creator details omit the extra Partner ID row beneath the app name; API details retain Partner ID as their primary identity. It groups the project name/ID and network badges together, shows the requested fee share, and uses a compact wallet row. Full names, IDs and wallet addresses wrap on narrow screens; percentages keep their exact formatting. Revenue wallet addresses in Review and Setup details link to the first selected known network’s explorer in a new tab, with the full address and destination network available to assistive technology. Invalid/unset addresses or absent explorer metadata remain plain text.

Perps and Spot reuse the same SetupActions footer on **Setup submitted**. Both Spot integration paths and the Perps ready-made UI path include **Share setup**. All footer controls retain 44px touch targets.

Perps completion ends with **Create new** (accessible name: **Create new setup**). The confirmation asks **Create another setup?**, explains that it starts fresh details, and offers **Not now** and **Create another**. Cancel returns focus to the trigger. Confirm resets the active draft and returns to Welcome without a browser archive write or readback gate. Busy actions remain blocked; current-page submitted snapshots stay in memory until refresh.

The workspace shows the newest current-page submitted snapshot per logical workspace in a compact read-only summary with Continue building. It shows app name/Partner ID, network, extra trading fee, revenue wallet and submission time; network settings remain separate below. There is no website summary or editor. Completed snapshots are wallet-scoped and immutable in page memory, never browser local storage. Existing old browser archive keys are ignored and left untouched. Refresh empties this catalog; it does not fetch or invent server workspaces. Viewing a snapshot never replaces the active draft or changes signed proofs.

All new Perps completions include the AI launch prompt and a secondary **Add perps to your DEX with our API** button that opens one modal containing the getting-started guide, public API client link, unchanged selectable prompt and **Copy integration prompt** action. It opens the dialog on desktop and mobile, without a nested prompt dialog. Copy integration prompt is the sole filled action inside; the guide and public API client use compact text links with 44px interaction targets. It is absent from Welcome and unfinished setup. The API prompt is available on the final submitted-setup screen and references the canonical [perpetual-hub-api-integration skill](https://github.com/orbs-network/agent-skills/blob/master/skills/perpetual-hub-api-integration/SKILL.md), explicitly requiring its `SKILL.md` and linked references before integration code, with the assigned partner/network instead of example defaults.

Both AI prompt dialogs focus their headings and offer selectable instructions if clipboard access fails. The Perps ready-made UI flow asks the coding agent to request missing branding and get design approval; it no longer offers an automatic design-choice option. Prompts are copy-only: users paste them into their chosen assistant themselves.

The Creator prompt is a short public brief with app name, submitted Dex ID and selected network, sanitized permanent folder, branding preference and a safe Portal-return URL. A configured actual activation contact is included only when present. Read the bundled public **launch-bootstrap.html** before Git/cloning; only safe folder reuse/official-checkout discovery and explicit AGENTS/partner-launch skill reads stay inline. Bootstrap carries no-admin Git/tooling, dependency preparation, preview/hosting order and account/security rules, and links to the maintained official skill.

Every Creator variant says **Free hosting only**. The Perps UI prompt waits for design acceptance; silence is never approval. It requests a real branded preview before hosting, preserves existing addresses/sites, defers missing WalletConnect and keeps publication separate from activation. Browser-only signup/login/MFA, no-chat-secrets, current plan/terms checks and no financial actions remain in bootstrap and the official skill.

The brief reports the published address and returns the creator to the original Portal tab. If the Perps workspace lacks its website URL, the owner adds the verified HTTPS address in My setups. The Portal-return URL is general navigation, not a durable per-partner status record. HTTPS and HTTP loopback origins are accepted for this navigation URL; unsafe values fall back to the public Portal. Displaying/copying the prompt runs no commands or publication.

The public frontend currently has temporary chain discovery for `global` only. Check referral registration and network activation separately; an unavailable state must not be bypassed by copying another partner's contracts. Provider URLs are sufficient for previews; custom domains can follow later.

The unified completion offers **Launch your DEX in 2 minutes** (copy instructions on mobile), the official frontend link, collapsed read-only setup details, activation status and a shareable DEX announcement. Opening **Add perps to your DEX with our API** shows **Start your integration** inside the prompt modal, with [official API getting-started documentation](https://docs.orbs.com/perps/api), public client references, the selectable integration prompt and its copy action. The prompt includes the submitted Dex ID and numeric chain ID (or the saved Partner ID for an older dedicated lane) and keeps activation pending. The API option does not change setup metadata or require frontend hosting; existing API-marked records retain their prior API-only completion presentation. Optional public resource files remain bundled as [API getting started](public/api-getting-started.md), [launch guide](public/launch-guide.md), and the [resource index](public/integration-readme.md); they link to the repo-owned skill.

The assistant prompt includes the public project name, ID, selected networks, and asks the integrator to confirm UI branding separately. Saved/default portal colors do not become mandatory frontend instructions. Wallet addresses, signatures and embedded logo data stay out of assistant launch URLs. Provider accounts, local source and domains belong to the creator; preparing a handoff does not authorize unrelated deployment, financial actions or posting.

The workspace keeps its existing partner/network access checks and live analytics integration; a local setup request never grants analytics access or payout authority.

**Share setup** is available only on the **Setup submitted** screen. It opens a preview of the same 1200×630 PNG saved by **Download image**. The banner features the DEX name, product and a layered orbital illustration in the brand color. **Share to X** opens a composer with the public name and the product link. The user can attach the downloaded image and publish the post. The portal renders the image locally when the dialog opens and releases it on close.

## Activation status mock

`mockActivationStatus(partnerId)` resolves to `unconfirmed` locally for every partner, including `wewef`. Completion and workspace status call this function on load and refresh; no `/registry` or `/api/registry` request, Vercel function or rewrite remains. The status stays **Trading activation pending**, with a rotating status icon, the query-driven refresh skeleton and review explanation. The status icon stops rotating for reduced-motion users; error and confirmed icons stay static. A distinct local-only query key avoids reusing older registry status cache entries.

This placeholder never confirms partner assignment or activates trading. The real partner API must be connected explicitly before authoritative activation is displayed. Real wallet login and analytics authorization remain independent. The Next.js server serves the analytics and Spot submission endpoints.

## Portal scope and API boundaries

The Portal no longer displays or edits website whitelist data. Website rows, local origin settings, signed website-update dialogs, approval guidance, admin-console links and corsStatus exports are removed. Copied prompts and bundled launch/API resources omit whitelist instructions. Existing signed origins and stable step IDs remain private historical metadata so proofs are not rewritten; fresh setups keep the existing empty origins field in their canonical hash. Login-origin binding and safe hosting/navigation URL handling remain intact. Backend CORS/WebSocket enforcement is unchanged; this frontend removal grants no access.

## Saved progress and export

Unfinished Perps progress uses local-storage key `perpetual-hub-onboarding`, schema version **2**, including its existing proof/receipt retry data and historical pending-payment recovery. Completing setup removes that key while keeping the completed draft in memory for the current screen. Legacy completed active drafts are discarded at this store-specific hydration boundary and open Welcome; generic sanitization/serialization remains unchanged so signed hashes and snapshot identities are stable.

Unfinished progress survives refresh in the same browser profile/origin. After successful completion, refresh opens Welcome with blank setup details, even when a verified login session is restored. Restoring authentication does not automatically navigate to the workspace; My workspace remains an explicit action. Blocked draft storage falls back to current-page progress. A failed pending-summary write keeps Perps submission open for retry. Start over affects the unfinished draft and cannot reverse payments or signatures.

The setup export retains public identity/branding/wallet/terms/proof data. New configurations use feeModel: per-order-builder-fee with builderFeeTenthsBps (integer f=0–100); historical share-model exports retain their exact earlier fields/model. Actual order fee fields, backend enforcement and payout routing require a separate integration; changing Portal configuration does not activate them.

## Wallet workspace and sessions

**Log in** or **My setup** opens management after wallet login. The workspace catalog still uses completed snapshots from the current page; the database-backed Your setups list is separate. A database approval does not by itself grant workspace analytics access.

Editable network settings are keyed by wallet and stable logical workspace identity, independently of editable fields or the snapshot revision. With no scoped settings saved, the selected snapshot supplies an in-memory baseline; only an explicit **Save changes** writes a separate settings record. Stored scoped edits take precedence over that baseline. The old wallet-wide sample settings are never copied or migrated into selected workspaces, and switching does not mutate signed snapshots or the active onboarding draft. Unsaved edits are guarded when changing the dropdown, navigating between Workspace/Analytics or using browser history; cancelling keeps the current selection and input. Clean views can select a newer current-page snapshot, while dirty input is preserved until saved or discarded.

With no saved workspace, settings remain wallet-local. Current editable profiles contain only the read-only Partner ID and selected network; old origin properties do not participate in editing, validation or dirty state. Reading old records does not write storage. No local selection or settings save changes accepted terms, setup confirmation, real server permissions, partner activation or the creator display name.

Invalid network saves show an inline error and red borders only after Save is attempted; selecting a valid network clears the error. Success and unavailable-storage feedback still use toasts.

The browser saves a signed wallet login in local storage for up to 12 hours. Admin Google sessions last up to seven days and use a separate HttpOnly cookie. Admin sign-out clears the cookie in that browser. Disabling the Google Workspace identity prevents future sign-ins. Previously issued cookies remain valid until expiry or signing-key rotation. Rotating the signing key invalidates all admin cookies. Wallet-protected requests continue to use the signed wallet login. Signing out clears the browser credentials. Copies of a signature remain usable until expiry. Setup submission grants no management permissions.

## Environment configuration

Next.js reads `.env.local` on startup and build. Set `RPC_URL` to the RPCman gateway and `VITE_WALLETCONNECT_PROJECT_ID` to the public WalletConnect project ID. The RPC credential stays server-side. The `VITE_` settings configure the browser bundle and require a rebuild after edits. Run `npm run deploy` to publish with the values from this file.

| Variable | Purpose |
| --- | --- |
| `VITE_WALLETCONNECT_PROJECT_ID` | Required WalletConnect project ID; use the project's own value for deployment. |
| `VITE_FRONTEND_REPO_URL` | Optional public frontend repository; defaults to `https://github.com/orbs-network/perpetual-hub-frontend`. |
| `VITE_API_GUIDE_URL` | Optional HTTPS API guide override; defaults to `https://docs.orbs.com/perps/api`. |
| `VITE_FUNDING_TARGETS` | Legacy live-funding configuration; unused by the confirmation-only flow. |

## Code layout and verification

- `src/config`: chains/RPC fallback, wallet configuration and public resource links.
- `src/features/onboarding`: creator/API routes, draft, identity/branding, revenue requests, review, guarded signing and completion.
- `src/features/earnings`: hypothetical revenue calculation and disconnected metric presentation.
- `src/features/login`: signed login and session restoration.
- `src/features/partner-management`: wallet-scoped settings.
- `public`: launch/API guides and the portable launch skill.

Run `npm run lint`, `npm run typecheck` and `npm run build` after changes. Test hosted wallet connections, Telegram and activation separately.

Browser RPC reads go through the same-origin `/api/rpc` proxy. The proxy and server-side verification use the configured `RPC_URL` gateway first. If it is unavailable, they retry reads on the network’s default public HTTP endpoint from the bundled viem chain definitions. Each RPC read attempt has a seven-second budget including failover. The first endpoint gets half that budget when a backup is available. After a gateway timeout, the server instance prefers the fallback on that chain for 30 seconds. Both endpoints must return the expected chain ID. Wallet providers handle signing and transaction submission.

### Mobile drawers

Below 768px, all Portal dialogs use the shared shadcn/ui Radix drawer backed by Vaul: pending requests and cancellation, Start over/Create new, Creator/API prompts, saved-setup instructions, sharing previews and expanded analytics charts. Desktop keeps centered dialogs. Mobile sheets fill the width with rounded top corners, a drag handle, inner scrolling and bottom safe-area padding. Dragging is restricted to the handle; text selection, prompt scrolling and request selectors keep working. Titles/descriptions, keyboard focus/return, close actions and reduced-motion preferences remain accessible. Busy cancellation drawers block dismissal, and breakpoint remounts wait until the action settles. The wallet provider retains its own mobile bottom sheets; setup/submission/signing behavior is unchanged.

Mobile onboarding uses the available dynamic viewport height: the step card fills spare space and the progress/Start over row sits immediately above the bottom Powered by Orbs/Terms links on short steps. Longer steps extend the document and scroll with the full page; the card has no independent scrollbar. This applies to Spot and Perps setup/completion, preserves normal-flow Pending requests, existing step-change heading/page reset and form state, and keeps bottom safe-area padding. Desktop retains its existing natural layout.
