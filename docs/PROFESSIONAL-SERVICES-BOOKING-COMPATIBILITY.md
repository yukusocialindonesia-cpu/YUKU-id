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
- Historical status at the time of the initial architecture plan: no live Professional booking/payment route was enabled. The additive Professional provider earnings/completion foundation was subsequently implemented in the PR migration; see the Production foundation status below. No live Professional booking or payment route is enabled.
- The existing legacy `create_booking` RPC still gates on `system_feature_flags.payment_checkout`; professional listings remain discovery-only.
- Existing immediate escrow release policy is a specific blocker for project services until acceptance semantics are implemented.


## Production schema reconciliation — verified 2026-12-24

This section supersedes any earlier statement in this document that the booking-kind or professional snapshot columns do not yet exist. A read-only query against Production confirmed that `public.bookings` already contains:

- `booking_kind` (text, NOT NULL, default `activity`)
- `professional_talent_service_id` (uuid, nullable)
- `professional_service_title_snapshot` (text, nullable)
- `professional_pricing_unit_snapshot` (text, nullable)
- `professional_quantity_snapshot` (numeric, nullable)
- `professional_unit_rate_snapshot` (bigint, nullable)
- `professional_delivery_mode_snapshot` (text, nullable)
- `professional_provider_user_id_snapshot` (uuid, nullable)

Important limitation: the same Production table still declares `activity_category_id`, `booking_mode`, `start_time`, `end_time`, `duration_hours`, `meeting_location_name`, and `hourly_rate_snapshot` as NOT NULL. Therefore the existing columns do not yet prove that a genuine professional booking can be inserted without synthetic activity values. Do not add duplicate booking-kind/snapshot columns. The next schema change must be a reviewed, forward-only migration that relaxes or replaces legacy constraints only after all activity consumers, triggers, RPCs, and RLS policies are compatible.

The Production inventory also confirmed that professional booking creation and completion guards remain fail-closed; quote acceptance does not create a booking/payment; financial calculation, earnings allocation, and escrow release still use the legacy Talent path. No production writes were made during this verification.

Approved product rules (2026-12-24): provider requests completion and Customer confirms; after 24 hours without Customer response funds remain held and the case goes to Admin/Support, with no automatic completion/release. Per-day means whole calendar days in the timezone selected and snapshotted at booking. Project remains quote-only until deliverable acceptance, revision, timeout, dispute, and refund handling is implemented. Professional fee is 20% YUKU / 80% provider and is internal-only. Existing activity behavior must remain unchanged.

## Authoritative product decisions and implementation gate (2026-12-24)

This section is the current decision record and supersedes conflicting open questions or provisional policy statements in earlier sections of this design document.

### Approved rules
- Professional provider earnings use an internal-only 20% YUKU / 80% provider split. Do not expose this split in customer-facing UI.
- For hourly, session, and day services, the provider submits a completion request and the Customer confirms it. If the Customer does not respond within 24 hours, funds remain held and the case is routed to Admin/Support for review. Silence must never trigger automatic completion or release.
- A per-day quantity is measured in whole calendar days in the timezone selected for the booking; that timezone must be snapshotted and used consistently for date boundaries.
- Per-project services remain quote-only until the complete deliverable handoff, included-revision, acceptance, timeout, dispute, cancellation/refund, and Finance-review paths are implemented and tested. Acceptance alone does not release funds.
- Customer-facing booking choices remain simple: “Pesan Sekarang” for a published fixed price and “Minta Penawaran” for custom/project pricing. This does not authorize enabling a CTA before its server-side transaction lifecycle is ready.
- Existing Activity booking, payment, refund, escrow, referral, and payout behavior must remain unchanged.

### Current release gate
The additive Professional earnings ledger and its contract checks are groundwork only. They do not constitute a live Professional transaction lifecycle. Professional booking creation, QRIS/payment settlement, escrow release, refunds/reversals, disputes, and payouts must remain fail-closed until they are implemented as one coherent, type-aware path and verified with transactional tests plus Activity regression tests. Do not reuse Activity-only booking/payment/ledger RPCs as a shortcut.

Production scheduler verification (2026-12-24): the active Production job `professional-completion-overdue-router` is confirmed in `cron.job`, runs every five minutes (`*/5 * * * *`) against database `postgres`, and invokes `SELECT public.route_overdue_professional_completions_to_admin();`. This verifies that the overdue-completion router is scheduled in Production. It does not enable Professional booking/payment, and it does not prove the complete payment, escrow, refund, or dispute lifecycle.




## Production foundation status — verified 2026-12-24 (supersedes older no-write statements)

The additive migration `20261224170000_professional_provider_earnings_ledger` was applied to the Production Supabase project with explicit authorization. Post-apply read-only verification confirmed:

- Six isolated Professional earnings, payout, completion, and deliverable tables exist with RLS enabled; anon/authenticated direct table SELECT is not granted.
- The required Professional provider payout, completion, deliverable, and Admin review RPCs exist with role-scoped execution grants.
- The active cron job `professional-completion-overdue-router` runs every five minutes and invokes the backend-only overdue-completion router.
- The Professional booking creation guard remains active and fail-closed.
- The existing Activity payment-ledger trigger remains enabled and unchanged.

This is a foundation-only Production deployment. It does not create Professional bookings, settle QRIS/payments, release escrow, process Professional refunds/reversals, or enable Professional booking/payment CTAs. Those paths remain blocked pending a separate type-aware implementation and full transactional plus Activity regression tests. Do not interpret this foundation migration as authorization to relax the booking guard or reuse Activity financial RPCs.


## Production trigger inventory — verified 2026-12-24

A read-only Production inventory confirms that public.bookings still has the following Activity-oriented BEFORE INSERT paths enabled:

- trg_assign_booking_service_snapshot → assign_booking_service_snapshot()
- trg_assign_booking_talent_snapshot → assign_booking_talent_snapshot()
- trg_calculate_booking_financials → calculate_booking_financials()
- trg_enforce_activity_category_booking_mode → enforce_activity_category_booking_mode()
- trg_enforce_approved_talent_service_for_booking → enforce_approved_talent_service_for_booking()
- trg_enforce_talent_booking_accepting_flag → enforce_talent_booking_accepting_flag()
- trg_enforce_talent_booking_availability → enforce_talent_booking_availability()
- trg_enforce_talent_minimum_booking_hours → enforce_talent_minimum_booking_hours()
- trg_z_enforce_booking_talent_service_mode → enforce_booking_talent_service_mode()

The table also has Activity/shared status, refund, history, notification, QRIS, and availability triggers. On public.payments, trg_auto_generate_booking_financial_ledgers still calls auto_generate_booking_financial_ledgers() after payment INSERT/UPDATE. That function currently feeds the legacy Activity ledger path.

The Professional fail-closed triggers are present and enabled:

- trg_guard_professional_booking_creation_disabled
- trg_guard_professional_booking_completion_disabled

**Implementation consequence:** do not simply drop the guard, relax the NOT NULL activity columns, or change only the payment trigger. Before enabling Professional booking, implement and test a booking-kind-aware branch for every affected BEFORE INSERT validator/snapshot/financial trigger, payment settlement and ledger generation, refund reversal, completion/escrow worker, status history, QRIS review, and all RPC/UI consumers. The Activity branch must preserve its current semantics and pass existing Activity regression fixtures. This inventory is a release blocker map, not authorization to change Production transaction behavior.


## Implementation progress — Phase A snapshot foundation (2026-12-24)

Branch-only migration `20261224280000_professional_booking_immutable_snapshot_contract.sql` adds the next safe, additive layer:
- Frozen professional category/subcategory IDs and labels, service description, pricing unit, quantity, unit rate, currency, delivery mode, schedule, timezone, project due date/scope, and policy-version fields.
- A customer-scoped idempotency key with a partial unique index.
- Typed, staged checks for whole-hour (1–12), one session (15–1440 minutes), whole calendar days (1–30 in the snapshotted timezone), and one fixed-scope project.
- An immutability trigger for Professional booking snapshots.
- A SQL contract test proving the new fields and guard exist.

This migration deliberately leaves `activity_category_id` NOT NULL, does not change any Activity trigger/RPC/payment behavior, and does not enable Professional booking. The existing fail-closed Professional booking and payment guards remain in force. This phase is a schema foundation, not a release authorization. It has not been applied to Production.

### Remaining implementation sequence
1. Complete inventory and type-aware refactor of every booking trigger, payment/settlement/refund consumer, RPC, Edge Function, view, generated type, and frontend consumer.
2. Implement and test a dedicated booking RPC with listing/availability locks, eligibility, price calculation, idempotency, and interval/date overlap protection.
3. Implement type-aware booking/payment/escrow/refund/completion flows without routing Professional entries through Activity-only commission or talent earnings triggers.
4. Integrate all customer/provider/Admin/Finance/chat/notification/review/support consumers.
5. Run the full Activity regression and Professional end-to-end test matrix in disposable/staging before considering Production.
