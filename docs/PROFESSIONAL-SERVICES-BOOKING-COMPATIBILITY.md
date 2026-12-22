# YUKU Professional Services — booking compatibility design

## Decision

Do not route professional-service listings through the current activity booking RPC as-is. Keep professional services discoverable and reviewable, but do not expose a booking or payment CTA until a dedicated compatibility migration is designed, tested, and reviewed.

## Why the current booking path is not compatible

The production schema and current `public.create_booking` function were inspected read-only. The legacy path is built around:
- A mandatory `bookings.activity_category_id` foreign key to `activity_categories`.
- A mandatory hourly duration model (`duration_hours`) with a maximum five-hour booking window.
- Rates resolved from `talent_services.custom_rate_override`, `talent_profiles.hourly_rate`, and `online_chat_rate`.
- A booking-mode rule derived from the legacy activity category.
- Existing availability slots interpreted as daily time windows.
- Payment, settlement, escrow, commissions, earnings, cancellation/refund, disputes, chat, and review workflows that all reference `public.bookings`.

Professional services use a separate taxonomy and can be priced per hour, session, day, or project. Inserting a synthetic legacy activity category or mapping a day/project price to an hourly amount would corrupt product semantics and could cause incorrect billing.

## Recommended direction

Extend the existing booking aggregate additively rather than creating a disconnected second payment system:
1. Add an explicit booking kind (legacy activity vs professional service) and a nullable `professional_talent_service_id` reference.
2. Make the legacy category relationship nullable only after adding a database check that requires exactly one valid service reference for each booking kind. Existing rows remain legacy activity bookings.
3. Add immutable pricing snapshots for professional service title, pricing unit, unit rate, quantity, and selected service mode. Do not reinterpret or overwrite legacy hourly snapshots.
4. Add a dedicated `create_professional_service_booking` RPC. It must lock and validate the approved/active listing, active Talent account and approved profile, active category/subcategory, selected delivery mode, price snapshot, customer eligibility/KTP/age checks, schedule rules, and duplicate pending-payment guard.
5. Branch financial calculation and validation triggers by booking kind. Keep the same gross, platform fee, Talent share, payment, escrow, and ledger invariants.
6. Audit every booking-dependent workflow before enabling the new kind: payment-route claim, QRIS and bank-transfer proof submission/review, settlement, payment expiry, booking status transitions, cancellation/refunds, disputes, earnings/commission ledgers, notifications, chat, reviews, customer history, Talent dashboard, and admin finance/support views.
7. Add regression tests proving all existing activity booking flows and financial snapshots remain unchanged.

## Pricing and scheduling rules to settle before implementation

- `per_hour`: quantity is hours; retain a maximum session length and schedule-slot validation.
- `per_session`: one agreed session; define duration and rescheduling/cancellation rules explicitly.
- `per_day`: quantity is days; define start/end dates and multi-day availability.
- `per_project`: quantity is one project or a milestone-based amount; define scope, acceptance, revision, cancellation, and dispute evidence.

A service's taxonomy delivery modes must constrain the booking mode. A provider cannot change a listing's price after a booking is created; the booking snapshot is authoritative.

## Rollout gates

- Migrations validated in a disposable Supabase project.
- RLS and RPC authorization tests for customer, Talent, admin, and anonymous actors.
- Financial invariants tested for every pricing unit and payment route.
- Cancellation, refund, dispute, escrow, and payout regressions pass.
- Mobile booking UX and admin operations are reviewed.
- Only then should professional-service booking and payment CTAs be enabled.

No schema or production data was changed as part of this compatibility audit.


## Proposed migration sequence — design only (2026-11-26)

This sequence is intentionally **not executable SQL**. It is the review contract for the future migration PR. No migration is authorized or applied by this document.

### Phase A — additive identification (no behavior change)
- Add `booking_kind` with values `activity` and `professional_service`, default `activity`, and NOT NULL. Backfill/verify all existing rows as `activity` before any later schema relaxation.
- Add nullable `professional_talent_service_id` FK to `professional_talent_services(id)`.
- Add a check constraint requiring exactly one service reference by kind: activity rows require the existing activity category and no professional listing; professional rows require a professional listing and no activity category. **Do not make `activity_category_id` nullable in this phase.**
- Add nullable professional snapshot columns (service title, category/subcategory labels and IDs, pricing unit, unit rate, quantity, currency, service mode, timezone, schedule/scope JSON with typed fields, fee-policy version, cancellation/acceptance policy version). Add checks that reject invalid unit/quantity combinations and non-positive rupiah values.
- Snapshot columns are write-once after insert for customer/Talent roles. Admin correction, if ever required, must use a separately audited amendment path; never silently rewrite a paid booking.

### Phase B — safe RPC and isolation
- Add a dedicated `create_professional_service_booking` RPC. Do not add a branch to the existing `create_booking` RPC until the old activity regression suite demonstrates no behavior change.
- RPC locks the professional listing row, verifies current provider eligibility and active taxonomy, validates mode and structured schedule/scope, calculates gross/fee/provider share server-side, and inserts a pending booking with an idempotency key.
- Preserve the existing activity RPC and its current global pending-payment guard for the first release. Do not quietly narrow that guard to per-kind; changing it is a separate product decision.
- Enforce one active project reservation per provider/listing until provider capacity is explicitly modelled. For timed units, reject overlapping intervals using a database-safe locking/constraint strategy, not only a client-side availability check.
- Reuse the existing financial columns as the canonical gross/fee/provider-share values, but ensure the professional RPC populates them consistently with the immutable professional snapshots.

### Phase C — consumer compatibility before any production data
- Update generated database types and all booking consumers to branch on `booking_kind`: customer history, Talent dashboard, Talent detail, chat, admin booking queue, payment proof panels, finance exports, notifications, reports, reviews, cancellation, dispute, refund, and payout views.
- Keep category enrichment conditional: only activity rows may query `activity_categories`; professional rows render their frozen professional category/service snapshots.
- Payment panels continue to submit booking IDs only as identifiers; server-side proof/checkout functions read the authoritative booking gross. Client amounts remain display-only claims.
- Payment route claims remain subject to the existing route-lock feature gate. No frontend change may bypass the server gate.

### Phase D — escrow and project acceptance (separate release gate)
- Existing completion trigger schedules escrow release immediately at completion, and the scheduled worker releases held earnings when there is no open/investigating report. This is acceptable only if the existing completion signal is authoritative for the service type.
- For `per_project`, do not transition to the existing `completed` state merely because the Talent uploads a deliverable or the due date passes. Add a reviewed deliverable-submission/acceptance state machine, a bounded included-revision counter, explicit customer acceptance, timeout rules, and dispute hold before connecting project completion to the existing release worker.
- Do not change the global escrow worker to infer project acceptance from a generic status or nullable timestamp. Any project-specific hold must be explicit, server-enforced, idempotent, and covered by payout/reversal tests.
- For hourly/session/day services, define the completion authority and auto-completion fallback before reusing the existing immediate-release policy.

### Phase E — validation and rollout
- Build a disposable Supabase project from the repository's full migration history; validate the migration chain from a clean database before considering production.
- Test RLS/RPC with anon, customer, Talent, authorized admin, super admin, and service role. Verify direct table writes cannot forge booking kind, financial snapshots, payment status, completion, or acceptance.
- Add tests for integer arithmetic, fee rounding, price tampering, listing price changes after booking, idempotent retries, duplicate pending payment, schedule overlap under concurrency, timezone/day boundaries, project capacity, expired payment, proof amount mismatch, duplicate webhook, refund reversal, payout allocation, active dispute, and escrow release.
- Run an activity regression fixture suite against representative legacy rows before and after every migration. Assert activity booking gross, fee, Talent share, status transitions, payment behavior, and UI labels remain unchanged.
- Only after all tests and visual review pass may a separate release decision enable professional booking. Checkout/payment route activation remains a separate decision from listing publication.

### Unresolved product decisions (must not be guessed in code)
1. Whether customer must confirm all professional service completions, and the timeout/auto-completion period for hourly/session/day.
2. Project acceptance window, number and timing of included revisions, evidence requirements, and what happens when the customer is unresponsive.
3. Whether per-day means calendar day or fixed working-hours block, and how multi-day schedules/timezones are interpreted.
4. Cancellation fee/refund schedule by unit and how provider/customer no-show is evidenced.
5. Commission policy by service class; the legacy 20%/80% split must not be assumed without explicit approval.
6. Project capacity and whether one provider can accept parallel projects.

### Current implementation status
- This is an architecture plan only. No booking schema migration, RPC, trigger, frontend booking action, payment route, or escrow behavior has been changed for professional services.
- The existing legacy `create_booking` RPC still gates on `system_feature_flags.payment_checkout`; professional listings remain discovery-only.
- Existing immediate escrow release policy is a specific blocker for project services until acceptance semantics are implemented.


## Approved product decisions (2026-12-23)

The owner-approved product rules are recorded in [PROFESSIONAL-SERVICES-BOOKING-PRODUCT-DECISIONS.md](./PROFESSIONAL-SERVICES-BOOKING-PRODUCT-DECISIONS.md). The first release is limited to per-hour, per-session, and per-day services; project services remain checkout-disabled. The approved fee is 20% YUKU / 80% provider. Provider completion requires evidence, customer confirmation is due within 24 hours, and any open dispute blocks escrow release. Automatic completion is permitted only after the 24-hour window, with required evidence and no open/investigating report.

These approvals resolve the fee and completion-authority decisions, but do not resolve the unit-specific cancellation/no-show schedule or the exact daily working-hours contract. Those remain release blockers and must not be guessed. No checkout CTA, payment route, or production feature flag is enabled by this decision record.


## Phase A implementation status — 2026-12-23

A non-enabling additive migration has been committed on the feature branch:

`supabase/migrations/20261223090000_professional_booking_phase_a_snapshot_columns.sql`

It adds:
- `booking_kind` defaulting to `activity`;
- nullable FK `professional_talent_service_id`;
- nullable service/category/pricing/mode/timezone/scope and policy-version snapshot columns;
- guarded check constraints and lookup indexes.

Safety boundaries:
- `activity_category_id` remains NOT NULL;
- no professional booking can yet be inserted through the supported flow;
- no RPC, payment route, escrow release, refund, or payout behavior is enabled;
- no Production migration has been applied.

This migration is a schema foundation only. Before it can be applied anywhere, validate it against a clean database built from the full migration history, then test existing activity booking inserts and all relevant trigger/function dependencies. The next implementation phase must add the dedicated professional RPC and booking-kind-aware trigger/consumer logic as a coordinated change; this foundation must not be mistaken for a bookable feature.


## Provider and Admin dashboard implementation status — 2026-12-23

The provider dashboard now includes a profile edit proposal form for approved providers. It submits through `submit_professional_provider_profile_change`; it does not directly overwrite the approved public profile. A pending proposal is loaded from `professional_provider_profile_pending_changes` and surfaced as a dashboard load error if the supporting migration is not present.

The Admin Professional Services page now includes the matching pending-proposal queue, displays the submitted name/city/headline/bio and submission time, and calls `admin_review_professional_provider_profile_change` for approve/reject decisions with a required review note. The existing separate re-review/suspension workflow for profile integrity remains distinct.

Still not implemented and must not be represented as operational:
- Provider booking inbox, booking detail/status timeline, calendar/availability and overlap protection.
- Completion evidence and customer acceptance/dispute workflow.
- Provider escrow/earnings/payout dashboard.
- Provider portfolio management and verified Professional Services reviews.
- Admin operational booking, dispute, refund, escrow, commission and payout console.
- Full service listing edit/re-review workflow.

The current Production schema does not yet contain the pending profile-change proposal table/function from this feature branch. The branch changes therefore require clean migration-chain validation and staging deployment before this UI can work end-to-end. No Production schema changes were made. Do not merge or enable Professional Services checkout based only on these dashboard profile-review improvements.

The provider dashboard also reads the existing application status-history table under its owner-scoped RLS policy and displays the actual applicant/Admin/system timeline and Admin notes for each application. This is an application-review history only; it is not a booking or work-delivery history.


## Production trigger inventory — read-only verification (2026-12-23)

The Production database was inspected again after Phase A was committed. This confirms that adding snapshot columns alone is not enough. The existing `public.bookings` table still has a NOT NULL `activity_category_id`, NOT NULL `duration_hours`, NOT NULL `hourly_rate_snapshot`, and NOT NULL legacy gross/fee/provider-share columns. The current booking insert path is therefore still structurally activity-shaped.

The following active Production triggers must be explicitly reviewed and either safely branched by `booking_kind` or proven not to affect professional rows before a professional booking RPC can be enabled:

- **Before INSERT on bookings:** `assign_booking_service_snapshot`, `assign_booking_talent_snapshot`, `calculate_booking_financials`, `enforce_activity_category_booking_mode`, `enforce_approved_talent_service_for_booking`, `enforce_talent_booking_accepting_flag`, `enforce_talent_booking_availability`, `enforce_talent_minimum_booking_hours`, `guard_booking_insert_status`, and private booking-availability guard.
- **Before UPDATE on bookings:** `guard_booking_status_actor`, `set_booking_completion_timestamps`, `validate_booking_update`, plus status-window and service-mode validators.
- **After INSERT/UPDATE on bookings:** status history, refund financial reversal, QRIS-submission closure, admin/customer/Talent notifications.
- **After INSERT/UPDATE on payments:** `auto_generate_booking_financial_ledgers` creates commission, Talent earnings, and referral records from the booking's legacy `talent_id`, `gross_amount`, `platform_fee_amount`, and `talent_gross_share` fields.
- **Related finance/report triggers:** payout allocation, refund notifications, and complaint-triggered booking hold must continue to protect the shared finance aggregate.

The Production `auto_generate_booking_financial_ledgers` trigger is especially important: it currently inserts `talent_earnings` and `commission_records` using the legacy Talent and financial columns and can reserve referral rewards. A professional booking must not accidentally create activity Talent earnings, referral rewards, or an incorrect payout recipient. The professional path must have an explicit, tested mapping into the existing finance aggregate and must retain the approved 20% YUKU / 80% provider split without duplicating ledger rows.

### Required next engineering gate

1. Add a trigger-by-trigger compatibility matrix with expected behavior for `activity` and `professional_service` rows.
2. Design a dedicated server-only professional settlement/ledger path or a rigorously branched shared trigger; ensure the provider identity maps to the existing payout recipient correctly.
3. Preserve the existing activity trigger behavior byte-for-byte in regression fixtures where practical.
4. Add integration tests for payment settlement idempotency, ledger creation, no referral leakage, dispute hold, refund reversal, payout allocation, and activity regression.
5. Only after all consumers and triggers are compatible may the legacy category NOT NULL requirement be relaxed in a later migration.

This inventory is read-only evidence from Production. It did not change schema, triggers, rows, payment settings, or feature flags. The feature branch remains non-production and Professional Services checkout remains disabled.


## Critical payee identity incompatibility — Production read-only verification (2026-12-23)

A further foreign-key inspection found that the current financial recipient model is Talent-specific:

- `professional_talent_services.provider_id` references `professional_provider_profiles.user_id`, which references `users.id`.
- `bookings.talent_id`, `talent_earnings.talent_id`, and `payout_requests.talent_id` reference `talent_profiles.id`.
- `talent_profiles.id` itself references `users.id`, but a Professional Services provider is not required to have a `talent_profiles` row. The current Production provider record confirms this is not merely theoretical: the professional provider exists without a matching Talent profile.

Therefore, directly writing a Professional Services provider's user ID into the legacy `bookings.talent_id`, `talent_earnings.talent_id`, or `payout_requests.talent_id` is not a valid general solution. It would either fail the foreign key or incorrectly require every professional provider to become a Social Experience Talent.

### Required architecture decision before any paid booking

Do not solve this by silently creating a Talent profile or granting Professional Services users the Talent role. That would conflate two distinct provider products and could expose unrelated Talent-only features.

Instead, design a payee abstraction that preserves the existing Talent payout path while supporting professional providers explicitly. Options to evaluate in a separate design review:
- A typed payee/recipient identity (`talent` vs `professional_provider`) referenced by earning and payout allocations; or
- A dedicated professional-provider earnings/payout sub-ledger with a shared finance reconciliation boundary and explicit payout authorization.

Whichever option is chosen must support ownership/RLS, admin finance permissions, idempotent allocation, partial payouts, refund/reversal, disputes, and audit history. Existing payout requests and Talent earnings must remain unchanged for activity bookings.

This is a **blocking architecture gap** for Professional Services payments and provider withdrawals. No Production records or schema were modified by this inspection.


## Shared payout implementation audit — Production read-only verification (2026-12-23)

The payout model is more tightly Talent-specific than the first FK scan alone showed. The following live functions and policies are part of the payout contract and must be migrated together before a professional-provider withdrawal is offered.

### Functions requiring a recipient-type branch

| Function | Current Talent-specific behavior | Required professional-provider behavior |
|---|---|---|
| `request_talent_payout` | Requires `users.role = talent`, approved `talent_profiles`, verified KTP, and creates a request with `talent_id`. | Add a separately named, provider-authorized RPC. Verify active approved professional profile and required payout identity/bank checks; never weaken the Talent RPC. |
| `validate_payout_request_before_insert` | Locks Talent profile and Talent/affiliate earnings, computes available balance from those sources. | Validate professional provider ownership and sum only professional earnings. Prevent mixing recipient balances. |
| `allocate_payout_earnings_after_insert` | Allocates from Talent earnings and affiliate rewards. | Allocate only professional-provider earnings for a professional recipient; do not include affiliate rewards unless a separate explicit policy is approved. |
| `handle_payout_status_update` | Updates Talent earning or affiliate ledger balances when a payout fails or completes. | Update the corresponding professional earning allocation idempotently; preserve reversal and partial-payout arithmetic. |
| `guard_payout_completion_during_dispute` | Locks bookings represented by Talent and affiliate earning allocations, then blocks payout for disputed bookings/earnings. | Include professional earnings and professional booking disputes in the same lock/check discipline. |
| `notify_on_payout_status_change`, `notify_talent_payout_processing`, `notify_admin_payout_requested` | Sends Talent-specific copy and routes to `/dashboard-talent`. | Notify the professional provider and route to the Professional Provider dashboard; label recipient correctly for Admin. |

### RLS policies that currently exclude professional providers

- `talent_earnings_select_talent_or_admin`: owner test is `auth.uid() = talent_id`.
- `payout_requests_select_talent_or_admin`: owner test is `auth.uid() = talent_id`.
- `payout_earnings_alloc_talent_or_admin`: follows `payout_requests.talent_id`.
- `account_status_active_guard` also applies to these finance tables and must remain in force.

Professional providers need owner-scoped SELECT access to their own earning and payout records and associated allocations. They must not gain write access to ledger rows, payout status, allocated/paid-out amounts, or Admin finance decisions. Admin finance access remains governed by `has_admin_permission('finance')`.

### Recommended implementation boundary

Keep the existing Talent RPCs, triggers, and owner policies intact for activity bookings. Add explicit recipient identity to the shared payout aggregate (recipient kind plus one typed owner reference), then add a professional-only payout request RPC and professional-aware allocation/status/notification branches. The earnings record must have exactly one owner identity. A payout request must never aggregate Talent and professional-provider balances together. The existing allocation table can remain the common audit bridge if every allocation references one earning row and the payout owner matches that earning owner.

This must be implemented as one coordinated migration set with:
1. additive recipient columns and validated exactly-one-owner constraints;
2. backfill of all existing records as Talent without changing any amounts/statuses;
3. professional earning creation from the authoritative professional booking payment event, with unique booking/earning idempotency;
4. separate professional payout request authorization and balance locking;
5. recipient-aware allocation, reversal, dispute guard, notification and RLS changes;
6. tests for partial payout, repeated request key, concurrent withdrawals, payout failure/reversal, duplicate payment event, refund after earning creation, dispute racing payout completion, and unchanged Talent/affiliate payout regressions.

No production migration was run. This is an implementation contract, not an executable migration. Until every item above is implemented and tested, neither professional-provider earnings nor withdrawals should be shown as withdrawable.


## Professional provider finance schema — Phase A (feature branch only)

Added `supabase/migrations/20261223110000_professional_provider_finance_phase_a.sql` as an isolated additive foundation:

- `professional_provider_earnings`: provider-owned earning rows linked to the source booking, immutable event-key uniqueness, IDR integer amounts, 20% platform fee check, provider share and held/available/allocated/paid buckets.
- `professional_provider_payout_requests`: separate provider payout request with bank-account snapshot, idempotency key and Admin processing status.
- `professional_provider_payout_allocations`: auditable links from one payout request to one or more earning rows, with reserved/paid/released/reversed states.
- RLS SELECT is owner-scoped and Finance-Admin scoped. Allocation reads require the payout request and earning to belong to the same provider.
- No client INSERT/UPDATE/DELETE policy is created. The existing Talent payout tables, RPCs and policies are not modified.

This is schema Phase A only. It does not create earnings from payment events, expose withdrawable balance, accept payout requests, allocate funds, or process bank transfers. Those actions require trusted server-side RPCs and concurrency-safe tests. The migration has not been applied to Production or staging; full migration-chain validation is still required.


## Professional Provider payout RPCs — Phase B (feature branch only)

Added `supabase/migrations/20261223120000_professional_provider_payout_rpcs.sql` after the Phase A finance tables.

### Provider request RPC

`request_professional_provider_payout`:
- Requires a signed-in provider, approved and complete Professional Provider profile, active account and 18+ verification.
- Requires bank account holder name to match the verified legal name on the user's identity record.
- Requires a positive integer-rupiah amount and bounded bank field lengths.
- Locks the provider profile to serialize payout requests for that provider.
- Checks only that provider's available Professional Provider earnings; it never reads Talent or affiliate balances.
- Uses provider-scoped idempotency and allocates earning rows oldest-first under row locks.
- Moves amounts from available to allocated and records a status-history entry in the same transaction.

### Finance Admin processing RPC

`admin_process_professional_provider_payout`:
- Requires `has_admin_permission('finance')`.
- Enforces requested → processing → completed, or requested/processing → rejected/failed transitions.
- Requires an external transfer reference before marking completed and a meaningful Admin note for rejection/failure.
- Before completion, locks source bookings first, blocks disputed bookings, requires every source booking to be completed, verifies the payout allocation total, then moves allocated earnings to paid.
- On rejection/failure, releases reserved allocations back to provider-available earnings.
- Records Admin status history and transfer reference. It does not initiate a bank transfer or payment-provider call.

### Security and remaining release gates

- Functions are `SECURITY DEFINER` with an empty search path; execute is revoked from PUBLIC/anon and granted to authenticated. The Admin RPC performs a Finance permission check internally.
- Finance tables have authenticated SELECT grants plus owner/Finance-Admin RLS; there are no client write policies.
- These RPCs are not connected to any Professional Services booking settlement trigger yet. No earning row is created automatically from a payment, and no frontend payout action is enabled.
- Before staging validation: review SQL against the complete migration chain; add automated tests for idempotency races, concurrent payout requests, partial allocations, repeated Admin decisions, payout failure release, dispute-vs-completion locking, RLS owner isolation, and Finance Admin authorization.
- Verify the actual application identity data flow, approved-profile state transitions, booking status transitions and dispute triggers in staging. No minimum withdrawal threshold was invented; product policy still needs explicit approval if one is desired.
- Neither finance migration has been applied to Production or staging. Production remains read-only; Professional Services checkout and withdrawals remain disabled.


## Final blocking integration evidence — payment settlement and reports

A fresh read-only inspection of Production's active trigger/function definitions confirms why a Professional Services earning-release trigger cannot safely be added as a small patch:

1. `payments.trg_auto_generate_booking_financial_ledgers` invokes `public.auto_generate_booking_financial_ledgers()` for every payment insert/update. The function, on `settled_held`, unconditionally writes a `commission_records` row using legacy booking fields and then inserts `talent_earnings` using `bookings.talent_id` and `bookings.talent_gross_share`. It has no booking-kind branch. A professional booking with no legacy Talent identity therefore cannot safely pass through this trigger; the current function is not compatible with the proposed professional booking contract.
2. `reports_complaints.trg_validate_booking_report_and_hold` calls `validate_booking_report_and_hold()`, which only recognizes the two participants as `bookings.customer_id` and `bookings.talent_id`. It does not resolve a Professional Provider through `professional_talent_services.provider_id`.
3. `reports_complaints.trg_hold_booking_when_reported` moves eligible bookings to `disputed_hold`. The Admin report resolver restores the booking and updates legacy `talent_earnings` and referral rewards; it has no Professional Provider earnings branch.
4. The existing Talent payout dispute guard locks the booking and Talent earning rows. A new provider payout RPC therefore has to reproduce the booking-first lock order and independently verify that the source booking is professional, belongs to the same provider, is completed, and has no open/investigating report.

The Professional Provider payout RPC now performs that source-booking ownership check, locks bookings before earnings, blocks `disputed_hold` and open/investigating `reports_complaints`, and requires completed bookings before Admin can mark the manual transfer complete. This protects the new payout path, but it does not repair the earlier payment-settlement/report lifecycle incompatibility.

### Required next migration group before any booking/payment activation

- Introduce a dedicated provider-aware participant resolver for reports, chat, notifications, status history, Admin review and dispute resolution.
- Add a booking-kind branch to payment-ledger creation: activity bookings keep their exact Talent/affiliate behavior; professional bookings create commission and a held Professional Provider earning without writing to `talent_earnings`.
- Add booking-kind-aware escrow release, completion-evidence and customer-acceptance handling. Move held Professional Provider earnings to available only after confirmed/eligible auto-completion and after checking all open/investigating reports.
- Update cancellation/refund and dispute resolution so a Professional Provider earning can be held, restored, reversed or voided idempotently with the existing payment/refund aggregate.
- Add end-to-end tests for customer/provider report permissions, active report holds, Admin dispute resolution, payment webhook replay, duplicate settlement, refund-before-release, report-vs-release concurrency, and existing Talent/affiliate regressions.

Until these consumer and trigger migrations exist, Professional Services checkout, settlement and withdrawals must remain disabled. No Production objects were modified during this inspection.


## Temporary checkout release gate

Added `supabase/migrations/20261223130000_professional_booking_release_gate.sql`. Its first-order `BEFORE INSERT OR UPDATE` trigger rejects any row whose `booking_kind` is `professional_service` with a clear "not yet opened" error. The trigger function is not directly executable through the Data API.

This is deliberate defense-in-depth: while the payment-ledger trigger and report/dispute participants still assume legacy Talent identity, a direct database insert must not create a Professional Services booking that cannot be paid, reported, refunded or settled safely. Remove this gate only in the same release as the fully integrated provider-aware booking and finance consumers. The gate is feature-branch-only and has not been applied to Production.


## Provider-aware report participant and earnings hold foundation

Added a follow-on migration that:
- Snapshots `professional_provider_id_snapshot` on each future professional booking (the trusted booking RPC must populate it); the provider snapshot is required by a NOT VALID check for all future professional rows.
- Keeps activity-booking report participant validation unchanged, while Professional Services report validation uses the immutable customer/provider participant snapshot.
- Moves any Professional Provider earnings already marked available into a tracked disputed hold when a report is opened or moved to investigating. Allocated payout funds remain allocated but the Admin payout completion RPC blocks transfer while an active report exists.
- Restores only the amount moved from available to held when Admin resolves the last active report without retaining a hold; it does not create, release, or pay any new earnings.
- Preserves the existing Talent earnings/referral restoration branch for activity bookings.

The payout completion check now also requires the booking's immutable provider snapshot to match both the payout provider and the provider recorded on the earnings/service listing. This migration remains branch-only, and the global Professional Services booking release gate remains active.


The provider dispute hold stores the exact pre-dispute earnings status and the amount moved from available to held. On resolution of the last active report, it restores that exact prior status and only the amount moved by the dispute. Paid-only earnings are not falsely marked as held; any still-allocated payout remains blocked by the active-report check until Admin resolves the case.


The same migration also installs a database guard that freezes a Professional Services booking's customer/provider identity, service listing, schedule, delivery mode, pricing, and scope/policy snapshots after creation. Any future reschedule or contract change must use a separately audited workflow; it cannot rewrite the original paid agreement.
