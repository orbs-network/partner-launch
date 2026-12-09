# Orbs Partner Portal product and UX review

**8 December 2026 · Local working tree · `0683595445ed`**

## Executive summary

The portal makes it easy to choose a product and review setup details. Its most consequential problems happen when a partner interrupts setup or hands control to a wallet. I reproduced two ways to lose a saved draft and a Perps registration prompt that described a signature while the wallet was being asked to switch networks.

| Priority | Critical · P0 | High · P1 | Medium · P2 | Low · P3 |
| --- | ---: | ---: | ---: | ---: |
| Accepted findings | 0 | 3 | 5 | 1 |

**Three changes to prioritize**

1. **Protect unfinished work across navigation and account changes.** Opening the product chooser should preserve both drafts. Returning to the original Perps owner should restore that owner's editable fields.
2. **Tell partners which wallet request is open.** A partner who deposited on Base should see why registration uses Arbitrum, which DEX ID they are signing for, and the fee they chose.
3. **Give returning Spot owners a consistent answer about readiness.** Team approval, trading configuration and the availability of order history are different events. Use those facts consistently in the list, detail header and Analytics.

**Worth preserving.** The integration cards explain who each path serves and offer a demo before connection. An empty Spot name produced an inline error and focused the field. Escape returned focus to the network-list trigger on desktop and the Start over trigger on mobile. Declining the simulated Perps network switch left the verified deposit available. The Spot completion screen paired its approval window with something the partner could do while waiting.

## Product understanding and assumptions

The portal serves a creator launching a branded DEX, a developer integrating trading into an existing product, a returning owner checking activation or earnings, and Orbs staff reviewing workspaces. The first useful outcome is a setup the owner can submit with informed consent. Later outcomes include publishing or integrating the frontend, confirming trading availability and understanding activity. A reasonable business objective is more partners reaching a correctly attributed, working integration. Conversion and abandonment were not measured.

**Resolve the Spot payment requirement before release.** The supplied project instructions describe Spot onboarding without a deposit. The current README and the running six-step flow require a one-time **0.1 USDC deployment fee on Arbitrum**. Perps separately describes **0.1 USDC of trading collateral** on the selected network. This difference changes what a partner must fund. If the supplied Spot contract governs this release, the fee gate is a release blocker. If the paid flow governs, align the project instructions and disclose the fee before the build handoff. The finding counts above concern behavior within the running product. [Spot project instructions, line 57](AGENTS.md#L57) · [Current Spot README, line 27](README.md#L27) · [Spot step definitions, line 12](src/features/onboarding/spot/spot-setup.ts#L12) · [Perps funding contract, line 21](AGENTS.md#L21)

The review follows the paths exposed by this checkout, including `/workspaces`, the Perps API choice during onboarding and the Spot Analytics tab. Older instructions describe different surfaces. The December change record also explicitly removed Spot cancellation and retained the **Deposit** label on payment-status retries. Those decisions shaped the recommendations. [Routing](next.config.mjs#L4) · [Spot cancellation decision](docs/changelog.md#L47) · [Payment retry decision](docs/changelog.md#L99)

## Journey and coverage map

| Journey and user goal | Prerequisites and states exercised | Depth | Result and boundary |
| --- | --- | --- | --- |
| Welcome → product → integration choice | Fresh visitor, both products, API and ready-made choices, desktop wallet picker, supported-network dialog | Deep | Partners can inspect choices before connecting. External demo and agent apps were outside the walkthrough. |
| Spot → name → platform fee → build → review → deployment fee | Anonymous draft, invalid name, reload, mobile reset drawer, simulated owner connection, status error, previously paid response, submission acknowledgement | Deep | Reached **Workspace submitted** using fixture responses. Found a draft reset and ambiguous payment recovery. |
| Perps → API → name → Base → earnings → review → deposit → register | Simulated owner, 0.050% fee, unpaid and previously funded responses, rejected network switch, two wallet accounts | Deep | Reached the network-switch request and exercised recovery. Actual signing and team delivery were outside the walkthrough. |
| Ready-made Perps UI and developer handoff | Integration choice and demo link in browser, handoff copy and registration prerequisites in source | Sampled | Source distinguishes local development from publishing with an assigned DEX ID. No integration was built or deployed. |
| Returning owner → workspace list → overview → analytics | Disconnected and connected states, synthetic approved Spot record, missing configuration, empty adapter catalog, successful order history, failed refresh | Deep | Verified status disagreement, repeated retry cards and stale figures. Perps analytics was traced through the shared components. |
| Staff directory → search → page 2 → detail → Back | Local client fixtures for staff session, search results and workspace detail, desktop queue and phone-sized detail view | Sampled | Verified loss of search and page. Google authentication, approvals and delivery reconciliation were outside the walkthrough. |
| Real settlement, approval, live trading and hosted DEX operation | Require wallet, operational services or a published frontend | Not reviewed | No claim about settlement, delivery, production service reliability or trading outcomes. |

## Prioritized findings

### UX-01 · P1 · “Start one” clears saved setup details before product selection

Returning partner → `/workspaces` → **Start one**. **Confidence** high. **Effort** S.

- **Observed.** At 390 × 844, I entered **Harbor Review** in Spot, advanced, refreshed, and confirmed the name remained. I opened the signed-out workspace page, clicked **Start one**, and chose Spot. The wizard returned to Integration and the name was blank. The handler clears the current Spot draft and resets the Perps store before the chooser opens. A pending Perps deposit has a separate guard. [Workspace entry point](src/features/pending-requests/SetupsPage.tsx#L95) · [Creation handler](src/app/App.tsx#L49)
- **Impact.** A visitor following an ordinary navigation link loses work without seeing which draft will be replaced. The same handler serves the connected empty state. The observed loss was form data.
- **Change and acceptance.** Open product choices with both drafts intact. Choosing an unfinished product resumes its step. If replacement is offered, name the product and ask once at replacement. With both drafts populated, verify that opening the chooser, picking the other product and cancelling replacement each preserve the original fields.

### UX-02 · P1 · Perps says “Signing…” while the wallet requests a network switch

Funded Perps workspace on Base → **Create workspace** → DEX ID registration. **Confidence** high. **Effort** M.

- **Observed.** With a fixture-confirmed Base deposit, the funding card showed **Deposited / Network Base**. The simulated wallet's first request was `wallet_switchEthereumChain` to `0xa4b1` (Arbitrum One). At that moment the dialog said **Sign in your wallet** and **Signing…**. It asked the owner to confirm their ID and fee but showed neither value. Declining the switch returned to the funded step. [Captured dialog](docs/ux-review-evidence-2026-12-08/perps-registration.png) · [Signing phase](src/features/onboarding/hooks/useSetupSubmission.ts#L113) · [Network switch and typed signature](src/features/onboarding/perps-affiliate.ts#L33)
- **Impact.** A careful owner sees a different network and a different action from the ones the portal describes. The portal supplies no matching values to check against the signature. This is a trust issue at a financial handoff. The exercise established no loss of funds.
- **Change and acceptance.** Use the existing progress row. First show **Switch to Arbitrum One to register your DEX ID. Your deposit is on Base.** Once on Arbitrum, show **Sign DEX ID registration** with the exact ID and human-readable fee. For an Arbitrum-connected wallet, go directly to signing. Reject either prompt and verify that the confirmed deposit remains usable. Keep the existing signature domain and single **Create workspace** action.

### UX-03 · P1 · Returning to the original Perps wallet does not restore its draft

Unfinished Perps setup → change wallet → return to the original owner. **Confidence** high. **Effort** M.

- **Observed.** Wallet A had **Harbor Futures**, Base and a 0.050% fee. While the footer said **Your progress is saved automatically**, I switched the simulated account to B and back to A. A returned to Integration and its DEX name was blank. The account-change handler resets the single persisted draft and separately retains a deposit recovery reference. [Account change](src/features/onboarding/SetupRouter.tsx#L28) · [Draft storage](src/features/onboarding/store.ts#L24) · [Save indicator](src/features/onboarding/OnboardingWizard.tsx#L136)
- **Impact.** Switching wallets for another task can erase an otherwise resumable setup. This differs from UX-01 because there is no creation or reset action to confirm.
- **Change and acceptance.** Store editable Perps progress by owner. A new wallet starts with its own empty or saved draft. For A → B → A, restore each owner's name, network, fee and reachable step, including after refresh. Preserve the existing wallet, terms, proof and deposit checks. An unscoped historical draft needs an explicit ownership rule so it cannot appear under two accounts.

### UX-04 · P2 · An approved Spot workspace becomes “Pending” when opened

Spot owner → list → workspace detail. **Confidence** high. **Effort** S.

- **Observed.** A synthetic team-approved record with a successful configuration lookup and no matching entry displayed **Approved** in the list and **Pending** in the detail header. The same account can receive an approval notification. Both displays had the same underlying record. [List status](src/features/pending-requests/WorkspacePreviewRow.tsx#L31) · [Detail status](src/features/pending-requests/SetupsPage.tsx#L43) · [Approval notification](src/features/pending-requests/WalletApprovalNotifications.tsx#L28)
- **Impact.** Opening the record appears to reverse the team's decision. The owner has to guess whether review or trading activation is outstanding.
- **Change and acceptance.** Share the Spot status mapping between list and detail. Once approved, show **Approved** with **Trading configuration pending** until configuration matches. Exercise pending review, approved without a match, active, and failed lookup. Only a confirmed match plus approval should display **Active**.

### UX-05 · P2 · A failed analytics refresh leaves old figures looking current

Returning partner → Analytics → Refresh. **Confidence** high. **Effort** S.

- **Observed.** After a successful fixture read displayed **$123.45** in placed order value, I made the history fetch return HTTP 503 and clicked **Refresh analytics**. Once refresh finished, the same value remained with no warning or alert. The shared range card renders cached data before checking for a query error. [Range card](src/components/AnalyticsRangeCard.tsx#L59) · [Refresh control](src/components/AnalyticsRangeCard.tsx#L14)
- **Impact.** A partner checking recent trading activity cannot tell a refresh failed. Keeping the last good figure is useful, provided its age is visible.
- **Change and acceptance.** Display **Couldn’t refresh. Showing data from [time].** alongside the affected metrics with one retry per failed data source. Test success → failure → success, including a background refresh. The prior value and timestamp should survive failure, and the warning should clear only on a successful read. Keep first-load errors and partial fee coverage distinct.

### UX-06 · P2 · One missing Spot catalog entry produces five analytics errors

New Spot owner with a Partner ID → Analytics before trade history becomes available. **Confidence** high. **Effort** S–M.

- **Observed.** A successful catalog response without an adapter for the workspace produced five copies of **This partner is not available in Spot order history yet** and five **Try again** controls. On desktop, the first two empty chart cards consumed most of the viewport. Tile retries reuse the resolved adapter map. [Captured dashboard](docs/ux-review-evidence-2026-12-08/spot-analytics.png) · [Analytics screen](src/features/spot-analytics/SpotAnalytics.tsx#L29) · [Empty adapter result](src/features/spot-analytics/api.ts#L31) · [Catalog cache](src/features/spot-analytics/catalog.ts#L24)
- **Impact.** One expected prerequisite looks like five independent failures. Retrying a chart cannot discover a newly available adapter while the same cached catalog is in use.
- **Change and acceptance.** Show one panel reading **Order history isn’t available for this workspace yet**, with **Check availability** that refreshes the catalog. Test an empty catalog, a catalog outage, an adapter with zero orders, and an adapter with trades. Each should have a distinct outcome. Existing workspaces with usable history should still see it.

### UX-07 · P2 · The Spot deposit page loses its recovery instructions when the toast closes

Spot owner → deployment fee → payment-status service unavailable. **Confidence** high. **Effort** S.

- **Observed.** A fixture status failure showed a dismissible error toast. After dismissal, the page showed **0.1 USDC**, **Deposit**, and a disabled **Create workspace**, with no indication of the unresolved check. Clicking **Deposit** sent a status lookup and opened no wallet request. The implementation gives the toast six seconds and intentionally retains the Deposit label. [Error and retry branches](src/features/onboarding/spot/SpotPaymentFeedback.tsx#L59) · [Product decision](docs/changelog.md#L99)
- **Impact.** An owner returning from their wallet has to decide whether a button labeled **Deposit** might move money again. The underlying retry safely checks first, but the persistent screen does not explain that.
- **Change and acceptance.** Keep **Deposit** and the existing toast. While status is unresolved, place **We couldn’t check your payment. Select Deposit to check again.** below the amount and associate it with the button. Dismiss the toast, navigate away and back, and retry. The instruction should last until status resolves. An unpaid result can offer payment, and a paid result should unlock creation.

### UX-08 · P2 · Returning from admin detail resets the reviewer's queue

Staff → directory search → page 2 → workspace detail → Back. **Confidence** high. **Effort** S–M.

- **Observed.** With 13 fixture results, I searched for **Harbor**, opened the last result on page two, and used browser Back. Search was blank, **Previous** was disabled and page one was displayed. The query, input and page live in the unmounted directory component. The **All workspaces** link also targets the bare directory. [Directory state](src/features/admin/AdminWorkspaces.tsx#L49) · [Detail return link](src/features/admin/AdminWorkspaceDetails.tsx#L63)
- **Impact.** Staff reviewing several workspaces must reconstruct the queue after each visit.
- **Change and acceptance.** Preserve the submitted search, page and selected row in the directory's history entry. On return, restore the results and keyboard focus to the row if it still exists. A directly opened detail link can return to the default directory. Test both return controls and a result that has since disappeared.

### UX-09 · P3 · The Orbs home link has a 28 px touch target

Mobile visitor → header → return to product choices. **Confidence** high. **Effort** S.

- **Measured.** At 320 and 390 CSS px wide, the Orbs home link measured **103 × 28 px**. The adjacent appearance, wallet and workspaces controls each measured **44 × 44 px**. The project's mobile header target is 44 px. [Header link](src/components/AppLayout.tsx#L30) · [Mobile target requirement](AGENTS.md#L32)
- **Impact and acceptance.** The logo gives a touch user less vertical room to activate a frequent navigation action. Give the link a 44 px minimum height with the existing mark centered. Verify the hit area, appearance and focus indicator at 320 and 390 px. The 44 px threshold comes from the project’s mobile interaction requirement.

## Product opportunities and decisions

| Decision to evaluate | Evidence and tradeoff | Expected impact, confidence and effort | Validation |
| --- | --- | --- | --- |
| **Preview the product-specific commitment on the integration step.** | The ready-made Spot flow invites the owner to customize and publish before the fee page gives the amount and network. Perps and Spot use the same amount for different purposes. A single line after product selection could explain the wallet, amount, network and purpose while keeping Welcome focused. Resolve the Spot policy first. | High qualitative impact, medium confidence, S. **Validate first.** | Ask first-time partners what they need and where the money goes before they copy a build prompt. Compare comprehension and completion of the demo-selection task. |
| **Make the zero-fee choice explicit.** | Welcome promises fee earnings and both fee controls begin at 0%. “At 0%, this DEX earns no platform fee” would explain the default where the owner chooses it. Keep the existing numeric value and range. | Medium qualitative impact, medium confidence, S. **Validate first.** | Ask partners to configure one fee-free DEX and one at 0.050%, then explain the expected partner fee for each. Count correct explanations and unintended fee changes. |

## Recommended future-state journeys

| Task | Current sequence | Proposed sequence and recovery |
| --- | --- | --- |
| Resume setup | Workspace entry → both drafts reset → pick a product. Account change → Perps resets. | Open chooser → select product → resume its reachable step for this owner. Explicit replacement confirms which draft will be cleared. Restore A when A reconnects and revalidate owner-bound evidence. |
| Register after funding | Base deposit confirmed → **Create workspace** → “Signing…” during network switch. | Confirmed on Base → **Create workspace** → explain and request switch if needed → display DEX ID and fee during signature → submit → acknowledge delivery. A rejected switch or signature returns to the funded workspace. |
| Check Spot readiness | Approved list entry → Pending header → five retry cards. | Approved list entry → **Approved · trading configuration pending** → one order-history availability panel. A newly discovered adapter enables metrics. A failed refresh of existing metrics retains the figures and identifies their last successful read. |

## Implementation roadmap

| When | Work and dependencies | Acceptance check |
| --- | --- | --- |
| **Now** | Settle the Spot fee contract. Fix chooser resets (UX-01, S). Select the migration/ownership rule for existing Perps drafts and implement wallet-scoped restoration (UX-03, M). Surface switch and signing phases from the existing registration action (UX-02, M). | Replay the signed-out **Start one** scenario and the A → B → A sequence. Exercise Base and Arbitrum registration, including cancellation with a confirmed deposit. |
| **Next** | Share the Spot approval mapping (UX-04). Distinguish an empty catalog from read failures (UX-06). Surface the last successful analytics read (UX-05). Add persistent payment retry guidance (UX-07). Restore admin directory state (UX-08). | Run the status, retry and queue scenarios above with scoped fixtures. Include phone-sized layouts and keyboard focus on return. |
| **Later** | Enlarge the home link hit area (UX-09, S). Test the two copy opportunities once the funding policy is settled. | Measure the home link and have first-time partners explain the funding and fee decisions in their own words. |

## Verification and limitations

- **Environment.** Existing Next.js development server at `http://127.0.0.1:3000`, Chrome 158.0.8127.108, Playwright CLI, isolated browser profile. The checkout was on `main` with uncommitted and untracked work before the review. The working tree also received concurrent edits during the review, so the commit hash alone cannot recreate the exact screens. The deliverables are this report and the two linked screenshots.
- **Responsive and accessibility checks.** Desktop at 1440 × 900 and phone-sized at 390 × 844, with width checks at 320 and 768 CSS px. Checked light and dark appearances, full-address wrapping, header target bounds, validation focus, Escape and focus return, accessible dialog names, and reduced-motion behavior of the pending badge. The measured Spot fee screen fit all four widths. Physical devices, screen readers and a full contrast or WCAG audit remain untested.
- **Data boundaries.** The draft-loss reproduction on signed-out Spot used the running UI. Later paths used a browser-only simulated wallet, a previously funded response, synthetic records, and intercepted service success/error responses. The admin fixture exercised the client UI. No real signature, transfer, staff login, database update, team message or deployment was performed. Partner telemetry was intercepted for the walkthrough.
- **Evidence quality.** Independent source passes covered funding, handoff, workspace and admin behavior. A separate reviewer challenged the material findings against the current changelog. Runtime checks supplied the quoted labels, account-switch result, analytics value and retry counts. Production funnel data, partner interviews and real wallet-app switching were unavailable. The review establishes the observed behaviors and leaves their frequency and conversion impact open.
