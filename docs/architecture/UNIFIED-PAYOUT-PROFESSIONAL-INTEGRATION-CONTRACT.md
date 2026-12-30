# Unified payout integration contract — Professional source

Date: 2026-12-25
Status: design/implementation gate; not executable migration.

## Decision

Professional provider payouts must use the existing `payout_requests` aggregate and `payout_earnings_allocations`. Do not merge the separate Professional payout tables into production behavior, do not copy balances, and do not create a second wallet/state machine. Preserve the existing Talent and Affiliate source paths.

## Verified Production facts

Read-only inspection of project `sbqvltqzzcsqzijgumld` on 2026-12-25:

| Relation | Exact rows |
|---|---:|
| public.bookings | 3 |
| public.payments | 2 |
| public.talent_earnings | 2 |
| public.talent_affiliate_earnings | 0 |
| public.payout_requests | 0 |
| public.payout_earnings_allocations | 0 |
| public.professional_provider_earnings | 0 |
| public.professional_provider_payout_requests | 0 |
| public.professional_provider_payout_allocations | 0 |

The two Talent earnings rows are real data and must remain untouched.

Current shared allocation table has nullable `talent_earning_id` and `affiliate_earning_id`, and an existing `payout_earnings_allocations_exactly_one_source` CHECK requiring exactly one of those two references. It also has a Talent-only unique constraint on `(payout_request_id, talent_earning_id)`; affiliate-source uniqueness is not represented by that constraint. There is no Professional source column. Shared payout requests are Talent-shaped (`talent_id NOT NULL`) and have no provider beneficiary discriminator. The shared allocation and payout-status triggers only lock/update Talent and Affiliate ledgers. The Professional request RPC instead writes Professional request/allocation tables and reads the separate Professional earnings ledger. The new migration must replace/extend the existing two-source CHECK (not add a conflicting second CHECK), preserve its historical guarantee, and add source-specific uniqueness for the Professional path.

## Required additive schema design

1. Add nullable `professional_earning_id` referencing `professional_provider_earnings(id)` with `ON DELETE RESTRICT`.
2. Replace the existing two-source `payout_earnings_allocations_exactly_one_source` CHECK with a three-source exactly-one CHECK across Talent, Affiliate, and Professional IDs. Do this transactionally after checking all existing rows; preserve all existing source assignments. Never silently repair financial rows.
3. Add a partial unique index for `(payout_request_id, professional_earning_id)` when the Professional ID is not null. Assess and add the equivalent Affiliate partial unique index only if duplicate Affiliate allocations are not intentionally supported; do not change existing Talent uniqueness semantics.
3. Generalize `payout_requests` beneficiary identity without changing historical Talent semantics: add a beneficiary-kind discriminator and nullable Professional provider user ID; retain Talent ID for existing Talent requests. Relax Talent ID NOT NULL only in the same migration that adds and validates an exactly-one-beneficiary check. Existing rows must remain Talent beneficiaries.
4. Do not put bank account values in new logs or audit payloads. Reuse the already Finance-verified Professional payout destination. The request must snapshot destination ID and only the minimum immutable display/reference fields required by Finance; the account holder name must still match verified KTP legal name.
5. Keep Affiliate earnings associated with the existing Talent beneficiary rules; do not let Professional requests allocate Affiliate rewards or vice versa.
6. Retire the separate Professional payout request/allocation workflow only after the unified path has been deployed, regression-tested, and all readers/writers switched. Keep legacy tables read-only for an agreed compatibility period; no destructive drop in this release.

## Required function/trigger changes

All changes must be in one reviewed migration sequence, with functions recreated from their current production definitions (not guessed from stale repository copies):

- `validate_payout_request_before_insert`: validate beneficiary kind/identity, eligibility, minimum, verified payout destination, KTP-name match, available balance, and lock rows in deterministic order. Existing Talent validation remains behaviorally identical.
- `allocate_payout_earnings_after_insert`: allocate only from the beneficiary's eligible source rows; include Professional only for Professional beneficiary; ensure sum of reserved allocations equals requested amount.
- `guard_payout_completion_during_dispute`: lock and reject settlement if any reserved source row is on dispute hold, including Professional.
- `handle_payout_status_update`: release reservations on rejected/failed and settle on provider-confirmed completion for all three source kinds; update the corresponding ledger's allocated/paid-out/status fields atomically.
- `request_talent_payout`: preserve signature and existing Talent behavior.
- Add a dedicated `request_professional_payout` RPC that creates a row in shared `payout_requests`, accepts only the verified Finance destination reference (not arbitrary bank details), enforces provider/KTP eligibility, uses idempotency, and reserves Professional earnings in the shared allocation table.
- `admin_process_payout`: retain Finance-only authorization and process either beneficiary kind without exposing raw bank details.
- Update queue/list/detail/report/dashboard readers to consume the shared payout aggregate with a source discriminator. Do not show Professional requests in Talent-only views.

## Financial invariants

- A Professional earning is eligible only after authoritative completion, customer acceptance or the approved timeout/review outcome, escrow release, and no open dispute/refund hold.
- Server-side booking snapshots remain the source of truth for gross, 20% platform fee and 80% provider net; no client-provided amount is trusted.
- Sum(reserved allocations) + sum(settled allocations) must never exceed the earning's net amount.
- A payout request's reserved allocations must sum exactly to its amount.
- Idempotent retries return the same request only when actor, amount, beneficiary and destination all match.
- Rejected/failed requests release reservations exactly once; paid requests settle exactly once.
- Professional cannot access or reserve Talent/Affiliate earnings. Talent/Affiliate behavior and historical rows remain unchanged.
- Dispute, refund, escrow hold, disabled provider, unverified destination, and KTP-name mismatch all block a new payout or settlement as appropriate.

## Required tests before enabling

1. Clean migration replay from the repository's complete history in disposable Supabase.
2. Upgrade test from current Production schema snapshot.
3. Existing Talent request, allocation, rejection, completion, retry and dispute regression fixtures.
4. Affiliate allocation through existing Talent beneficiary; no Professional cross-allocation.
5. Professional verified owner, invalid owner, KTP mismatch, unverified destination, inactive provider and unauthorized Finance actor.
6. Concurrent requests against the same Professional earnings; lock ordering and no over-allocation.
7. Idempotent duplicate and conflicting retries.
8. Rejection/failure release, provider-confirmed settlement, dispute-before-settlement race, refund reversal and escrow hold.
9. Verify audit logs, RPC results, Admin queue and provider UI never expose full bank-account values.
10. Run Activity booking/payment/escrow/refund and Talent/Affiliate payout regression suites unchanged.

## Explicit release gate

This document does not authorize production DDL, data migration, payout activation, or enabling Professional checkout. The separate Professional payout RPC and tables remain fail-closed until the unified implementation passes all tests and is reviewed. No Production rows or schema were changed while preparing this contract.


## Additional live-schema findings (2026-12-25)

- `payout_earnings_allocations` already has the two-source exactly-one CHECK named `payout_earnings_allocations_exactly_one_source`; the migration must replace that constraint with a three-source version, not leave the old CHECK in place.
- Existing allocation foreign keys point to `talent_earnings` and `talent_affiliate_earnings`. The payout request FK `payout_requests_talent_id_fkey` points to `talent_profiles(id)`.
- `payout_requests` has required legacy bank snapshot columns (`bank_name`, `bank_account_number`, `bank_account_holder_name`) and a unique `idempotency_key`; the Professional request path must populate compatible safe snapshots or deliberately redesign nullability under explicit constraints. It must not bypass existing validation or notification triggers.
- The live trigger chain includes validation, allocation, dispute guard, status settlement, forced-manual-provider, active-account guards, and notification triggers. Replacing trigger functions must preserve the existing invariants and notification behavior.
- The Professional ledger uses text status values (including `held_in_escrow` and dispute state), whereas Talent/Affiliate ledgers use `talent_earning_status_type`. The unified implementation must explicitly map/validate statuses; it must not cast Professional status text blindly to the Talent enum.
- Professional earnings store `provider_user_id`, gross, platform fee, net, allocated, paid-out, availability, and dispute snapshot fields. The separate Professional payout request table already stores `payout_destination_id`, but also duplicates raw bank values. The unified RPC should resolve the verified destination server-side and avoid copying full account numbers into new payout rows/logs.

These findings are implementation blockers, not approval to apply DDL. No Production schema or data was changed.


## RPC and notification compatibility findings (2026-12-25)

- The live `request_professional_provider_payout` accepts optional bank fields for retry comparison, but resolves the latest Finance-verified destination, checks provider ownership, KTP legal-name equality, approved/active provider status, and idempotency under an advisory transaction lock. The unified RPC should preserve these checks while changing the input contract to destination ID (or no client destination input if only one verified destination can exist).
- The existing Professional payout admin RPC transitions `requested` → `processing` → `paid` or `rejected`; the shared enum instead uses `completed_provider_confirmed` and `rejected`/`failed`. The unified admin action must map status semantics explicitly and must not reuse the old `paid` literal.
- The shared `notify_admin_payout_requested` message says every request is from Talent. `notify_on_payout_status_change` and `notify_talent_payout_processing` unconditionally notify `NEW.talent_id` and route to `/dashboard-talent`. These must become beneficiary-aware, with Professional notifications routed to the Professional provider dashboard. Keep the admin notification generic and do not include account data.
- The existing Professional admin list RPC returns raw bank details to Finance, while its audit payload redacts those fields. The unified Admin view should resolve the verified destination through a Finance-only query/RPC and mask account numbers in ordinary queue/list results; reveal full details only where Finance operationally requires them.
- The Professional payout destination snapshot trigger currently requires the request's copied bank fields to exactly match the verified destination. For the unified aggregate, prefer a `professional_payout_destination_id` FK and a Professional-specific validation branch that locks and validates the destination. Because legacy shared bank columns are NOT NULL and Talent requests depend on them, any nullability change must be paired with a strict beneficiary-kind CHECK and reviewed for every consumer; alternatively retain a controlled immutable snapshot while redacting it from all logs and routine API responses.

These findings expand the migration/test scope. They do not authorize Production deployment. No Production schema or payout data was changed.


## Additional payout consumers found in Production (2026-12-25)

- `get_admin_dashboard_overview` and `get_super_admin_dashboard_metrics` currently count/sum only `public.payout_requests`; once Professional requests move into the shared aggregate, pending counts and amounts will include them automatically, but any Talent-specific labels/metrics must remain explicitly filtered by beneficiary kind.
- `get_admin_talent_labels(p_talent_ids)` is intentionally Talent-only and joins `payout_requests.talent_id`; retain this behavior for Talent labels rather than broadening it to Professional providers.
- `get_my_professional_provider_finance_summary()` currently reads `professional_provider_payout_requests` for pending totals and payout history. It must switch to the shared payout aggregate filtered by Professional beneficiary and continue returning only the provider's own requests. The current Professional status vocabulary (`paid`) must map to the shared completed status.
- `purge_customer_talent_account` checks Talent payout requests and reserved Talent/Affiliate allocations. It is scoped to Customer/Talent accounts; do not broaden it to Professional accounts as part of this payout migration. Add separate lifecycle handling only if Professional account deletion is independently designed.
- The live function catalog scan found these database consumers of payout request tables: `admin_list_professional_provider_payouts`, `admin_process_payout`, `admin_process_professional_provider_payout`, `get_admin_dashboard_overview`, `get_admin_talent_labels`, `get_my_professional_provider_finance_summary`, `get_super_admin_dashboard_metrics`, `purge_customer_talent_account`, `request_professional_provider_payout`, and `request_talent_payout`. The legacy Professional admin list/process and request functions must be retired or made safely read-only only after callers are switched; they must not remain alternate writers to the separate ledger.

Any migration that changes the shared aggregate must include these consumers in its regression matrix. No Production schema or payout data was changed.


## Exact write-path blockers confirmed from live function bodies (2026-12-25)

- Shared `request_talent_payout` inserts `payout_requests`; the BEFORE INSERT validator overwrites status/admin/provider fields and validates only Talent + Affiliate available balances. The AFTER INSERT allocator allocates Talent earnings first, then Affiliate earnings, and requires the full amount to be covered. A Professional request cannot pass this path until both functions branch on beneficiary kind and the validator enforces the Professional provider's active/approved/KTP/bank-destination checks.
- The existing Talent RPC relies on the unique `idempotency_key` and conflict re-read; Professional RPC additionally serializes the key with `pg_advisory_xact_lock`. The unified Professional RPC should retain advisory locking (or prove an equivalent serializable unique-conflict flow) and verify the existing request's beneficiary, amount, and verified destination before returning it.
- Shared status trigger `handle_payout_status_update` currently releases/settles only Talent and Affiliate earning rows. The dispute guard `guard_payout_completion_during_dispute` locks Activity bookings and Talent/Affiliate ledgers; Professional completion must instead lock the associated Professional booking/earning rows and re-check disputed/held states before settlement. Keep both branches in the same trigger transaction.
- `admin_process_payout` currently accepts only the shared enum transitions and audits the entire payout row via `to_jsonb`; this is unsafe for a Professional beneficiary if raw bank snapshots are stored in shared columns. Redact account data in both old/new audit JSON and retain the Finance-only verified-destination workflow. Its current `completed_provider_confirmed` transition is the shared equivalent of Professional `paid`, but only after the Professional allocations are verified to sum exactly to the request amount.
- The existing Professional admin processor contains important financial logic: checks reserved allocation sum, locks earning allocations, releases reserved amounts once on rejection, and increments paid-out once on payment. Port these invariants to the shared branch rather than simply switching the request table and status field.

## Minimum acceptance tests before any production migration

1. Existing Talent request creation still reserves Talent earnings only; existing Affiliate request creation still reserves Affiliate earnings only.
2. Professional request creation reserves only eligible Professional earnings; never consumes Talent or Affiliate balances.
3. Concurrent duplicate idempotency keys return one request and reserve earnings once; same key with different actor/amount/destination fails.
4. A request amount above available balance rolls back request and every allocation.
5. Rejection releases all reserved amounts exactly once; repeating rejection or status update cannot release twice.
6. Completion requires `processing`, a provider transfer reference, and exact reserved-allocation sum; it settles exactly once.
7. Disputed, escrow-held, incomplete, or unapproved Professional earnings cannot be requested or completed.
8. Professional bank destination must remain Finance-verified and account-holder name must match verified KTP; changing/revoking the destination after request follows a documented snapshot/hold policy.
9. Admin list and provider summary include the correct beneficiary; Professional rows never appear under Talent labels or Talent dashboard routes.
10. Audit logs, notifications, and routine queue responses do not expose full bank account numbers; Finance reveal remains permission-gated.
11. Existing Talent payout rows and the two existing Talent earnings rows remain unchanged by migration/replay.
12. Clean database replay and in-place Production upgrade both pass with all historical allocations preserved and all source constraints validated.

The above is the implementation contract. No migration has been applied to Production.


## Migration inventory checkpoint (2026-12-25)

- GitHub recursive tree inspection of branch `design/unified-professional-payout-contract-20261225` returns 324 entries under `supabase/migrations/`, of which 323 are SQL migration files and one is `README.md`.
- Supabase `list_migrations` returns 359 applied version/name records. A separate read-only query confirms all 359 remote records have non-empty `statements` arrays, with 354 distinct names.
- The inventory is therefore not a one-to-one filename reconciliation: Production has 36 more applied version records than local SQL files, and duplicate remote names exist. Name matching alone cannot establish equivalence, order, or whether a local migration was split/combined.
- `list_migrations` exposes version/name metadata only; the actual SQL payloads must be exported from `supabase_migrations.schema_migrations.statements` in bounded batches and compared by normalized statement content against the 323 repository files. Do not mark, delete, reorder, or replay any version based on counts or names.
- The current Supabase branch `main` remains reported as `MIGRATIONS_FAILED`; no verified failing migration/version or branch deployment error has yet been retrieved. The unrelated SQL/log probe errors previously observed are not evidence of the branch failure cause.
- This checkpoint is documentation only. No Production DDL, data, migration history, or payout state was modified.


## Exact applied Professional payout migration records (2026-12-25)

A read-only query against `supabase_migrations.schema_migrations` filtered to Professional payout migration names returned these six applied records. Each contains exactly one SQL statement; statement payload sizes below are byte counts from the stored `text[]`:

| Applied Production version | Stored migration name | SQL bytes |
|---|---|---:|
| `20261223193809` | `professional_provider_admin_payout_queue_20261224` | 1,495 |
| `20261223195506` | `professional_provider_payout_allocation_exact_match_20261224` | 6,072 |
| `20261224174412` | `20261225001000_professional_provider_earnings_payout_ledger_baseline` | 6,451 |
| `20261224191241` | `fix_professional_payout_idempotent_retry` | 6,465 |
| `20261224191916` | `track_professional_provider_payout_rpcs` | 13,599 |
| `20261224193229` | `professional_payout_destination_verification` | 22,703 |

Important reconciliation detail: the Production version for the Professional ledger baseline is `20261224174412`, while the repository filename embeds `20261225001000`. The stored name embeds the repository timestamp/name, but the applied version is different. Therefore, migration identity must be reconciled using the stored SQL statement content, not the filename timestamp. The same content comparison is required for the other five records before any history repair.

These records confirm that the separate Professional payout workflow and destination verification migrations have already been applied in Production. They do not mean the shared payout integration is implemented: the live aggregate remains Talent-shaped and the Professional workflow still has separate request/allocation tables. Do not reapply these six migrations or use `migration repair` to rename versions without a complete statement-level equivalence check.

This query was read-only. No Production schema, data, balances, payout requests, or migration records were modified.


## Migration-history recovery (2026-12-25)

A content recovery pass read the six Professional payout SQL payloads from the Production migration ledger. The repository branch now contains all six applied versions under filenames whose 14-digit prefixes match the actual Production versions:

| Production version | Repository migration file | Recovery |
|---|---|---|
| `20261223193809` | `20261223193809_professional_provider_admin_payout_queue_20261224.sql` | Recovered from the stored Production SQL payload; was absent from the branch |
| `20261223195506` | `20261223195506_professional_provider_payout_allocation_exact_match_20261224.sql` | Recovered from the stored Production SQL payload; was absent from the branch |
| `20261224174412` | `20261224174412_professional_provider_earnings_payout_ledger_baseline.sql` | Existing file renamed to the applied Production version |
| `20261224191241` | `20261224191241_fix_professional_payout_idempotent_retry.sql` | Existing file renamed to the applied Production version |
| `20261224191916` | `20261224191916_track_professional_provider_payout_rpcs.sql` | Existing file renamed to the applied Production version |
| `20261224193229` | `20261224193229_professional_payout_destination_verification.sql` | Existing file renamed to the applied Production version |

The four renamed files retain their original SQL content; only their filenames were aligned to the applied version IDs. The two missing files were recreated from the SQL statements stored in `supabase_migrations.schema_migrations`. This is source-control recovery only: none of these files was executed against Production, and no migration was repaired, replayed, or reapplied.

This recovery does **not** resolve the broader 359-record migration-history reconciliation and does not implement unified payout. The two recovered historical migrations also preserve the original Production behavior as-is, including legacy raw bank-detail handling; they are not a security-hardening change. The unified payout migration remains blocked on full function/trigger replacement, beneficiary-aware reads/notifications, and regression tests described above.


## Executable contract gate added (2026-12-25)

Added `supabase/tests/unified_professional_payout_shared_ledger_contract.sql`. It is a read-only post-migration assertion suite for the three-source allocation discriminator, exclusive payout beneficiary, Professional earning FK/uniqueness, shared request/settlement/dispute functions, Professional finance summary, masked Finance queue, and beneficiary-aware notifications.

The test is intentionally expected to fail against the current Production schema because the unified implementation is not deployed. It has **not** been run against Production. Run it only after applying the implementation to a disposable/staging database and then run the existing Talent/Affiliate/Activity regression suites. The test file does not create rows, balances, or schema objects.


## Clean-replay blocker recovered from Production history (2026-12-25)

- The first clean local replay on PR #1660 failed at migration `20261223195506_professional_provider_payout_allocation_exact_match_20261224.sql`: PostgreSQL reported `relation public.professional_provider_payout_requests does not exist` while compiling `admin_process_professional_provider_payout`.
- Read-only search of the Production migration ledger found the missing prerequisite migration `20261223190524_professional_provider_earnings_ledger_20261224`. Its stored SQL creates the Professional earnings, payout-request, and payout-allocation tables and defines the existing Professional payout RPCs. This is the dependency needed before the two recovered queue/allocation migrations.
- Restored the exact 39,078-character SQL payload from Production as `supabase/migrations/20261223190524_professional_provider_earnings_ledger_20261224.sql` on the PR branch. The GitHub read-back was byte-for-byte equal to the extracted Production payload.
- This is source-control recovery only. No Production SQL was executed, no migration repair was run, and no payout rows/balances were changed.
- The prior failed replay stopped before migration replay completion and skipped all subsequent SQL contract tests. A fresh workflow result for the new commit is still required; do not claim clean replay success until that run completes.


## Full shared-schema and policy verification (2026-12-25)

A second read-only production inspection confirmed the exact shared objects and their current behavior:

- payout_requests.talent_id is NOT NULL and references talent_profiles(id). bank_name, bank_account_number, and bank_account_holder_name are also NOT NULL. amount has a minimum Rp100,000 check; idempotency_key, payout_number, and payout_provider_ref are unique.
- payout_earnings_allocations currently has nullable talent_earning_id and affiliate_earning_id, one two-source XOR CHECK, FKs to the two legacy ledgers, unique (payout_request_id, talent_earning_id), and a partial unique Affiliate index. The migration must preserve both existing uniqueness rules and add Professional uniqueness.
- The shared enum is exactly requested, processing, completed_provider_confirmed, rejected, failed. Professional's legacy text status paid must map to completed_provider_confirmed; do not add a competing paid enum label.
- RLS SELECT policies on both shared tables are Talent-or-Finance only. Allocation SELECT joins payout_requests.talent_id; payout request SELECT compares auth.uid() with talent_id. Both policies must be extended to Professional ownership without widening Finance authorization or exposing cross-beneficiary allocations.
- validate_payout_request_before_insert() currently overwrites status/admin/provider reference fields and locks/checks only Talent and Affiliate balances. It must gain a Professional branch while preserving all existing Talent/Affiliate logic.
- allocate_payout_earnings_after_insert() only allocates Talent and Affiliate ledgers. handle_payout_status_update() only releases/settles those two ledgers. guard_payout_completion_during_dispute() only locks/checks Talent/Affiliate bookings and earnings.
- notify_admin_payout_requested() hardcodes Talent. notify_on_payout_status_change() and notify_talent_payout_processing() dereference NEW.talent_id and route to /dashboard-talent. All three need a beneficiary discriminator and Professional recipient route.
- The live admin_process_payout(uuid,payout_status_type,text,text) signature is confirmed. It currently audits to_jsonb(payout_requests) without redacting bank fields. The unified version must redact bank values and keep Finance permission checks.
- The current Professional payout RPC uses an advisory lock on the idempotency key, resolves a Finance-verified destination, verifies provider ownership and KTP holder-name match, requires an approved/complete/active/18+ provider, locks eligible earnings, and reserves oldest-first. These are mandatory invariants to preserve in the new shared RPC.
- The current Professional Finance queue RPC returns full account numbers; its replacement must mask ordinary queue results. A separately permissioned reveal operation may be retained only if Finance workflow requires it.
- Existing shared RLS policies and trigger functions are not currently compatible with a Professional beneficiary. Merely adding nullable columns or a third allocation FK would leave ownership, balance reservations, settlement, disputes, notifications, and Finance processing inconsistent.

This inspection did not modify Production. It also confirms that a safe unified migration cannot be treated as a schema-only patch: all RLS policies, trigger functions, RPCs, Finance readers, notification routing, and audit redaction must change together.

## Applied unified payout implementation — Production checkpoint (2026-12-31)

This section supersedes the earlier **Required additive schema design**, **Required function/trigger changes**, and **Explicit release gate** above. Those sections record the pre-implementation design and historical blockers; they are not the current Production state.

Read-only verification of Production project `sbqvltqzzcsqzijgumld` confirms the unified Professional payout integration is applied:

- Migration ledger contains `20261224213846` (stored name `20261225143000_unify_professional_provider_payouts`), `20261225122226` (partial-refund ledger reconciliation), and `20261225125042` (Professional adjustment correlation fix). The timestamp in the stored migration name differs from the version ID; use the recorded version as the applied identity.
- `payout_requests` now supports exactly one beneficiary: Talent or Professional provider. Professional payout reservations use the shared `payout_earnings_allocations.professional_earning_id` source. Historical Professional payout request/allocation tables remain present for compatibility and audit, with RLS enabled and no direct client-role SELECT/INSERT access.
- The shared validator and allocator use only the matching beneficiary ledger. Professional available balance subtracts applied partial-refund adjustments. The allocator uses a qualified outer earning reference (`earning.id`) to avoid correlating an adjustment to its own row ID.
- Shared payout status handling releases reservations on rejected/failed requests and settles reserved allocations only after Finance-confirmed transfer. Professional settlement status also subtracts applied refund adjustments. The dispute guard locks/checks Professional earnings and linked bookings before settlement.
- Professional payout requests require a Finance-verified payout destination, KTP legal-name match, approved and complete provider profile, active account, 18+ verification, minimum Rp100,000, and idempotency bound to the same beneficiary, amount, and verified destination.
- Finance processing is permission-gated, checks that every reserved allocation belongs to the correct beneficiary, checks that total reserved allocations equal the request amount, and strips bank snapshot fields from audit-log payloads. The Professional queue masks bank account numbers; full details are available only through the Finance-authorized reveal RPC with audit logging.
- Provider finance summary, Admin Professional payout list/process adapters, Admin metrics, and payout notifications now use the shared request aggregate with beneficiary-aware routing. The provider summary is scoped to the authenticated provider.
- Production privilege inspection confirms anonymous execution is denied for the payout RPCs; authenticated execution is granted and each SECURITY DEFINER function enforces ownership or Finance permission internally.

Read-only Production row counts at this checkpoint: shared payout requests = 0; shared payout allocations = 0; Professional earnings = 0; legacy Professional payout requests = 0; legacy Professional payout allocations = 0. This means no existing payout rows or balances were migrated or affected, but it also means there is no real payout transaction to use as live evidence.

**Remaining release evidence:** no Production payout or project-order transaction was executed. Run the contract assertion suite and the Talent/Affiliate/Professional payout regression matrix in disposable staging, including concurrent requests, idempotent retry, adjustment/refund, dispute race, rejection release, paid settlement, and Finance audit masking. Do not test with fabricated transactions in Production. No Production rows, balances, schema, settings, or migration records were changed during this checkpoint.
