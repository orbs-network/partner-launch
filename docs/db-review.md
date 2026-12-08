# Database structure review

Reviewed 2026-12-08 using the repository migrations through `030` and the server and client code. The deployed schema and production records were outside the scope of this review.

## Tables in use

| Table | Purpose | Key constraints |
|---|---|---|
| `workspaces` | Spot and Perps workspaces. Most fields live in `details jsonb` | `id` primary key; `(product, lower(partner_id))` unique; `lower(affiliate_id)` unique for Perps; approval fields must match `status` |
| `spot_deposits` | Spot deployment fee | `partner_id` unique; `(chain_id, tx_hash, log_index)` unique; `request_id` references `workspaces` |
| `perps_deposits` | Verified Perps deposits per wallet and network | unique per `(chain_id, transaction_hash)`; one legacy balance-only record per `(chain_id, owner_wallet)` |
| `dex_changes` | Spot DEX changes feed | title/description length checks |

Dropped by `018_requests_only.sql`: `portal_sessions`, `portal_used_proofs`, `portal_perps_affiliate_proofs`. Dropped by `010`: `portal_request_owners`.

## Findings

Ordered from most to least serious.

### 1. Cancellation can block a wallet from reusing its registered Perps DEX ID

When the registry returns a wallet-owned DEX ID on the selected network, onboarding reuses it. Cancelling the workspace leaves its row in `workspaces`. The unique index in `011_perps_affiliate_id.sql` still covers that row, so a new request with that ID fails with `affiliate_id_taken`. Retrying with the same ID gives the same result. Choosing a different ID also fails when the registry reports the wallet’s existing code.

Registration can still be pending when a workspace is cancelled. If the registry has no code for the wallet, a fresh setup can generate a new ID. The cancelled row reserves its original ID. See `server/referral-registry.ts` and `src/features/onboarding/hooks/useSetupSubmission.ts`.

Decide whether a verified owner should be able to create another workspace with the same registered ID after cancellation. If so, scope local ID uniqueness to active rows and align the local check in `server/affiliate-availability.ts`. Preserve the registry ownership check and the restriction on concurrent active workspaces.

### 2. The legacy deposit index does not cover new submissions

Migration `014` enforces uniqueness on `details->>'depositTxHash'`. New submissions with a hash store it in `details.reportedDepositTxHash`. Submissions without a hash check funding history by wallet and network. The current flow therefore treats prior funding as sufficient when the wallet is otherwise eligible to submit again. See `server/perps-submit.ts` and `server/perps-verified-funding.ts`.

Decide whether funding is a prerequisite for the wallet on that network or a one-time claim per workspace. If funding is wallet-scoped, document that contract and retain the index’s protection for legacy rows.

If each workspace needs its own deposit, claim a specific verified receipt in the workspace submission transaction. For submissions without a hash, select an eligible receipt for the same wallet and network. Assign it only while unclaimed, allow an exact retry by the same request, and reject an existing claim by a different request. A unique request reference can also enforce one receipt per workspace. Keep claims after cancellation.

Before retiring `014`, reconcile historical claims from both hash fields against verified receipts. Resolve ambiguous matches and define how to handle hashless requests and legacy balance-only records. Verify that concurrent attempts cannot claim the same receipt and that a failed submission rolls back its claim.

### 3. A fresh database can't be built from `migrations/`

- Files `005` and `006` don't exist. `007` requires a `partner_id` column that only `scripts/migrate-partner-ids.mjs` creates.
- `009` creates `portal_partner_payments`, `012` drops it and `020` creates it again. Migration `026` moves Spot payments into their dedicated table.
- `016` changes `portal_sessions`, which `018` then drops.
- `011` aborts if any Perps rows exist, and `010` aborts unless certain data checks pass.
- Nothing records which migrations have been applied. The order is described only in README prose.

**Suggestion:** add a `schema.sql` that matches production today, so new environments start from it. Add a small `portal_schema_migrations` table and a runner that applies new numbered files once, in order.

### 4. Normalize owner wallets and preserve the original Spot Partner ID

Writers lowercase `owner_wallet`, but the database has no check for that convention. Setup queries compare `lower(owner_wallet)` using expression indexes. Payments and verified deposits use direct comparisons.

Check for wallet keys that would collide after lowercasing, resolve any conflicts, then backfill only `owner_wallet` and add `CHECK (owner_wallet = lower(owner_wallet))`. Coordinate any switch to plain-column lookups with matching indexes.

Keep the original `workspaces.partner_id` and its case-insensitive uniqueness index. Spot payments use a lowercase reservation key, while the dashboard looks for the stored Partner ID by exact case in the published config. Lowercasing a workspace ID such as `denisTestApp` would make a live configuration appear missing. See `server/available-spot-app-id.ts` and `src/features/pending-requests/useSpotConfigStatus.ts`.

### 5. "One active Perps workspace per wallet" is enforced only in application code

`017` is a plain index. The rule itself is kept by an advisory lock plus a lookup in `server/perps-workspace-lock.ts`. Any insert that skips that function can create a second active workspace.

**Suggestion:** replace it with a partial unique index:

```sql
CREATE UNIQUE INDEX portal_perps_active_owner_unique
  ON workspaces (lower(owner_wallet))
  WHERE product = 'perps' AND status <> 'cancelled';
```

Check for duplicate active owners before creating the index. The expression above matches the current lookup. If finding 4 has already moved lookups to a normalized column, index that column directly. Keep the lock for the friendly error message.

### 6. Perps creation and approval share a stored status, and cancellation erases approval history

On delivery, `markRequestDelivered` in `server/request-repository.ts` marks pending Perps rows `approved` and records `approved_by = 'automatic'`. The wallet summary exposes the active workspace as `created`. The status lookup and admin directory report `cancelled` after cancellation. Workspace and app-URL edits have revision counters in `details`, but the table has no `updated_at` or `cancelled_at` timestamp.

Migration `001` requires approval fields on approved rows and requires both fields to be null on cancelled rows. The cancellation writer clears both to satisfy that constraint. To retain approval history, revise `portal_approval_consistent` alongside the writer so that cancellation from pending permits two null fields and cancellation after approval preserves the timestamp and approver together. Cover both transitions and verify the wallet, public status and admin views.

If Perps creation gets its own stored `created` status, update the allowed status values, transition predicates and readers together. Preserve the existing public status contract. Add timestamps for future edits and cancellations without guessing dates for historical rows.

### 7. Too much is stored inside `details`

Fields that queries filter or join on live in JSON:

- `getPerpsAffiliateOwner` filters on `details->'chainIds' = jsonb_build_array($2)`.
- Cancellation matches `details->>'appName'` and `details->>'unsignedSubmission'`.
- The admin search (`server/admin-workspaces.ts`) scans the whole table with `strpos(lower(concat_ws(...)))`.

Extra owners in `details.ownerWallets` appear in summaries. But listing (`listWalletRequests`), editing (`server/workspace-edit.ts`) and cancelling only check `owner_wallet`, so extra owners can't see or manage the workspace. Migration `010` retained these addresses in JSON and removed the separately indexed owner links.

**Suggestion:** promote `app_name` and `chain_id` to columns. Decide whether extra owners should have access. If they should, bring back an owners table. If not, stop presenting them as owners.

### 8. Smaller items

- `chain_id` is `integer` in `spot_deposits` but `bigint` in the Perps verified deposit table.
- A Spot payment can exist before its workspace. On claim, `server/spot-fee-claim.ts` sets its nullable `request_id` to the shared ID. The foreign key ensures the claimed request exists and prevents deletion while referenced. Keep that foreign key. If claim timing is needed, add `claimed_at` alongside it.
- `verified_funding = 'balance'` and the balance-only deposit records (`transaction_hash IS NULL`) are no longer written. Old balance records still pass the funding check and are then labelled `verified_funding = 'deposit'`.
- `008` creates `portal_partner_id_unique` without `IF NOT EXISTS`, unlike the other migrations. This is harmless because the line before it drops the index.

### 9. AGENTS.md is out of date

Its "Server sign-in" section still describes `portal_sessions`, `portal_used_proofs` and `migrations/004_wallet_sessions.sql`, which `018` removed. Admin sign-in now uses a signed HttpOnly cookie. Migration `028` drops the former Google session table.

## Proposed next steps

1. Decide whether cancellation releases a registered Perps DEX ID for its verified owner and whether funding is wallet-scoped or consumed per workspace. These decisions govern findings 1 and 2.
2. Verify the deployed schema before establishing the migration baseline. Test fresh installation and adoption by an existing database.
3. Check for wallet collisions and duplicate active Perps owners before applying findings 4 and 5. Preserve Spot Partner ID case and the Spot payment foreign key.
4. Coordinate the approval constraint, cancellation writer and status readers in finding 6. Test cancellation from pending and approved states.
5. Update the server sign-in description in AGENTS.md (finding 9).
