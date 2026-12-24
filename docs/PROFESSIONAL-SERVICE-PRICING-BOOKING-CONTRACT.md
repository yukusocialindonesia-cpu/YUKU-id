# YUKU Professional Service — Pricing & Booking Contract

Status: product and financial contract. A partial implementation exists on PR #1602 (`feat/professional-provider-earnings-ledger`), including project quote acceptance, manual QRIS proof review, deliverable/revision workflow, Finance escrow review, dispute/refund handling, and a separate Professional provider earnings/payout ledger. The branch is still Draft and is not released to Production. CI migration replay and SQL contract tests pass, but full end-to-end operational testing remains a release gate. This document does not authorize Production migration or deployment.

## Product decision

Professional services must use the existing YUKU booking, payment, escrow, commission, refund, dispute, payout, notification, and support lifecycle. Do not create a parallel wallet, payment ledger, commission table, or settlement path.

Keep the existing activity booking path behaviorally unchanged. Professional services are a second booking kind with their own validated pricing and immutable snapshots.

## Pricing units (MVP contract)

| Unit | Customer quantity | Required scheduling/scope data | Amount |
|---|---|---|---|
| `per_hour` | Whole hours only; minimum 1; maximum 12 per booking in the initial professional flow | Start/end, timezone, selected delivery mode, provider availability; end derived from quantity | unit rate × hours |
| `per_session` | Exactly 1 session | Agreed start and end (or an explicit duration in minutes), timezone, delivery mode | fixed session rate |
| `per_day` | Whole calendar days only in MVP; minimum 1; maximum 30 | Start date, end date, timezone, delivery mode; define day boundary in provider/customer locale before launch | daily rate × days |
| `per_project` | Exactly 1 fixed-scope project in MVP | Scope, deliverables, included revisions, due date, acceptance criteria, delivery mode | fixed project price |

Do not silently round partial hours/days or represent sessions/projects as fake hours. If partial-day or milestone billing is later required, add a separately reviewed contract version rather than changing the meaning of existing bookings.

## Snapshot contract

At booking creation, the server must copy and freeze:
- booking kind and professional listing ID;
- provider and customer IDs;
- category and subcategory IDs plus their display labels;
- service title and description/scope shown at checkout;
- pricing unit, unit rate, quantity, currency, and gross amount;
- platform fee, provider share, and fee-policy version;
- delivery mode, service location/meeting details where applicable;
- start/end or due date, timezone, and agreed duration;
- cancellation, reschedule, completion/acceptance policy versions;
- project deliverables, included revisions, and acceptance criteria for projects.

Historical booking display and financial reporting must use these snapshots, never current listing text, current category labels, or current provider rates.

## Server-side booking validation

A dedicated professional booking RPC must:
1. Require authenticated, eligible customer and approved/active provider, consistent with current YUKU trust requirements.
2. Lock the selected listing and relevant availability rows while validating.
3. Confirm listing approval/active state, active subcategory and parent category, selected delivery mode, and required verification state.
4. Validate pricing unit and quantity exactly as defined above; compute every amount server-side using integer rupiah values.
5. Check availability overlap using the actual time interval for hourly/session bookings and date interval for daily bookings. Project bookings require an agreed due date and must use a provider-defined capacity rule; MVP should permit only one active project reservation per provider/listing unless capacity is explicitly modelled.
6. Enforce the existing pending-payment reservation policy without accidentally blocking unrelated booking kinds unless that is the documented global rule.
7. Create a booking with an idempotency key and immutable snapshots. Repeated requests with the same key must return the same booking, not duplicate it.
8. Never accept client-supplied gross, fee, provider share, approval state, or payment status as authoritative.

## Financial invariants

- The existing financial ledger remains the single source of truth.
- The booking row's frozen gross, platform fee, and provider share must reconcile exactly to the payment amount and ledger entries.
- **Approved fee policy (2026-12-24):** YUKU receives 20% and the Professional provider receives 80% of the frozen gross amount for every Professional service category and pricing unit. This split is internal only and must never be shown to customers. Snapshot the policy version and exact integer-rupiah allocations when the booking is created; later listing or policy changes must not alter existing bookings.
- Settlement remains server-only and idempotent.
- Refund, cancellation, dispute, chargeback, and payout holds must operate on the same booking aggregate and reverse/hold the correct frozen allocations.
- Provider listing edits after booking creation must not change any existing booking amount or scope.
- Any post-payment scope, price, or deadline change requires an auditable amendment accepted by both parties; do not update the original snapshots in place.

## Completion and acceptance

- Hourly/session/day bookings need a clear service-completed signal and customer confirmation or the existing YUKU fallback/auto-completion policy.
- Project bookings need deliverable submission evidence, an acceptance window, a revision path limited to the agreed included revisions, and a dispute path.
- Do not auto-release project escrow solely because a due date elapsed. Define a reviewed acceptance/timeout policy first.
- Keep evidence and identity documents in private storage; never place them in public buckets.

## Frontend contract

Use a discriminated booking view model: `activity` or `professional_service`.

- Activity rows continue to use legacy activity category, hourly rate, duration, and existing UI behavior.
- Professional rows use snapshot title, unit, quantity, scope, and delivery dates.
- Category enrichment for activity rows only; professional history must not query legacy `activity_categories` for a null category.
- Update customer, provider, chat, booking history, admin, finance/export, payment, cancellation, review, dispute, and notification surfaces together.
- The provider's current profile/listing is not the source for historical booking labels or prices.

## Implementation gates (in order)

1. Inventory all constraints, triggers, RLS policies, views, RPCs, Edge Functions, generated types, and frontend consumers of `bookings`.
2. Implement additive schema and backfill existing rows as `activity`; do not make legacy `activity_category_id` nullable until every dependent object is migrated and tested.
3. Add database tests for the four units, invalid quantities, price tampering, concurrent slot booking, idempotency, and listing suspension during checkout.
4. Refactor financial snapshot calculation to branch by booking kind while preserving byte-for-byte equivalent legacy activity calculations where practical.
5. Implement a dedicated professional booking RPC with row locks and server-side calculations.
6. Update payment, proof review, settlement, escrow, completion, cancellation, refund, dispute, commission, referral, payout, chat, notification, review, admin, finance, and history consumers.
7. Test legacy activity bookings and every payment route against historical fixtures.
8. Run full end-to-end and reconciliation tests in disposable/staging Supabase before any production rollout.

## Explicit non-goals for the first release

- No partial-day billing.
- No multi-milestone project payments.
- `per_project` remains quote-only through the existing offer/acceptance flow. Quote acceptance does not create a booking or payment; project checkout stays disabled until deliverable handoff, revision limits, acceptance window, timeout, dispute hold, cancellation, and partial-work refund paths are implemented and tested.
- No split payments or deposits.
- No off-platform payment.
- No professional-service booking/payment CTA until all release gates pass.


## Current onboarding and display audit (2026-11-26)

- The application schema already accepts exactly the four pricing units above and stores the provider-entered rate as an integer rupiah amount. The application form validates a minimum displayed tariff of Rp10,000; server-side booking validation must still validate the amount and compute totals independently.
- The application form now explains the meaning of each unit. Applicants are prompted to include session duration, daily working hours/inclusions, or project deliverables/revisions/deadline in the service description.
- Provider profile displays the price with its unit (for example, `Rp150.000 / jam` or `Rp500.000 / proyek`). The professional directory does not expose the price on browse cards, matching the YUKU product decision that price is shown after opening the provider profile.
- Admin review cards use the same formatted price/unit representation.
- The current application data model does **not** store session duration, daily start/end hours, project deliverables, revision count, deadline, or acceptance criteria as structured fields. At present those details are descriptive text only. Do not enable booking or calculate a final checkout total from this free text.
- The existing listing and application schema support the four units, but the legacy activity booking schema is hourly and must remain isolated. A professional-service booking requires the separate booking-kind and immutable snapshot design described above.
- No automatic per-service unit restrictions are imposed at onboarding because a service can legitimately be offered per session, hour, day, or project depending on its scope. Admin review must reject misleading or ambiguous unit/rate combinations.

### Required before professional-service checkout

1. Add structured scheduling/scope fields: session duration in minutes; daily service hours and date boundaries; project deliverables, included revisions, due date, and acceptance criteria.
2. Add server-side constraints and a dedicated idempotent booking RPC that validates quantity against the selected unit and computes totals in integer rupiah.
3. Snapshot the exact rate, unit, quantity, agreed scope, delivery mode, fee policy, and cancellation/acceptance policy at booking creation.
4. Verify that payment, escrow, refund, dispute, settlement, and payout consumers handle the new booking kind without changing existing activity-booking calculations.
5. Run migration, RLS, concurrency, idempotency, and end-to-end financial tests in a disposable/staging Supabase project.

Until those gates pass, professional-service profiles are discovery and pricing information only; the booking/payment CTA stays disabled.


## Structured listing scope fields — implementation slice (2026-12-24)

The feature branch now adds structured fields to both `professional_service_applications` and `professional_talent_services`:
- `per_session`: fixed session duration in minutes (15–1,440).
- `per_day`: provider working-window start and end times; the actual booking timezone and calendar-day boundaries must still be snapshotted by the future booking RPC.
- `per_project`: deliverables (up to 20), included revisions (0–20), and acceptance criteria.
- `per_hour`: retains whole-hour quantity and interval selection at booking time; no extra listing field is required.

The provider application form validates and stores these fields. The Admin Talent review queue displays them before approval. The existing publication upsert copies the latest matching application scope into the approved listing through a narrowly scoped database trigger.

This is additive listing/application metadata only. It does not create bookings, set payment state, settle QRIS, release escrow, process refunds, or enable Professional checkout. Existing fail-closed booking and payment guards must remain active. The migration has not been applied to Production; CI replay/build validation is pending for the branch head.


## Isolated project-order QRIS slice — implementation boundary (2026-12-24)

The branch now adds a dedicated manual-QRIS proof/review path for accepted per_project orders. It deliberately does not write to public.bookings or public.payments, because their current triggers and NOT NULL contract are Activity-specific.

- Customer can request a QRIS payment intent only for their own accepted project order and only while the Admin-managed QRIS setting is active.
- Proof submission is scoped to the authenticated customer's private-storage path and enters Finance review.
- Finance approval verifies the immutable order/payment amount and creates a 20/80 held row in the existing `professional_provider_earnings` ledger. The existing provider finance summary and payout allocation engine therefore see the same balance; held earnings remain ineligible for payout until a separate release decision.
- Finance rejection leaves the order unpaid and permits a corrected proof submission.
- Client roles have no direct table access; the RPCs enforce customer ownership and Finance permission.
- Existing shared Activity booking/payment guards and Activity ledger triggers remain unchanged.

This is an integration slice, not permission to launch checkout. Project-order earnings now share the existing Professional payout ledger, but they are not eligible for payout while held. The project-order lifecycle is not yet connected to deliverable/revision acceptance, dispute resolution, or actual refund execution. The existing booking-based completion and deliverable RPCs cannot be called with a project_order_id and remain separate. Do not enable customer-facing checkout or claim production readiness until those paths and the private storage bucket/policies are implemented and end-to-end tested. The migration is branch-only pending CI and staging verification.


## Project-order delivery and Finance escrow decision (2026-12-24)

- Quote acceptance snapshots the approved listing's project deliverables, included revision count, and acceptance criteria into the order.
- After QRIS is approved, the provider can submit a versioned project result with private evidence. Only the order's provider can submit.
- Customer can accept or request a revision within 24 hours. Acceptance changes the order to Finance review only; it does not make the balance withdrawable. Revision requests return the order to work-in-progress and are bounded by the snapshotted revision allowance.
- If Customer does not respond within 24 hours, the scheduled router moves the order to Admin/Support review. The funds remain held.
- Only Finance can release the held Professional ledger entry to available_for_payout, or place it on dispute hold. The existing provider payout engine can then process an available balance using its normal idempotent allocation flow.
- The deliverable evidence bucket is private. Provider uploads are owner-folder scoped; the Customer, provider, and Finance can read evidence for the relevant order.
- This project-order path remains isolated from Activity bookings and payments.

Refund execution and dispute resolution after a hold are still not implemented. Customer, provider, and Admin Finance screens have now been added to the branch. They still require end-to-end testing before launch. Do not apply the new migrations to Production or enable this flow until the complete CI replay and security review pass.


## Customer/provider/Finance project workflow UI (2026-12-24)

- Customer booking history includes a separate Professional project-order panel for QRIS payment intent, QRIS display, private payment proof upload, Finance review status, private deliverable evidence, and Customer accept/revision actions.
- Provider dashboard includes owned project orders and versioned deliverable submission with private evidence upload.
- Admin Finance payout tab includes project QRIS payment review and project completion/escrow release-or-hold queue; disputed holds remain visible but release controls are disabled pending an approved dispute-resolution policy.
- Project RPCs and evidence Storage helpers require active accounts; suspended accounts cannot upload, decide, or read project evidence.
- New read RPCs return only caller-owned Customer/Provider orders; Admin queue RPCs require Finance permission. Client roles still have no direct table access to project payment, deliverable, or ledger tables.
- The customer/provider/Admin UI is branch-only and awaits the latest full CI replay and end-to-end regression.
- Refund execution and post-dispute resolution remain blocked until YUKU's partial-work refund/reversal policy is explicitly defined. No Production migrations or activation have been performed.


## Finance dispute resolution and manual refund range (2026-12-24)

- Admin Finance may record a case-specific Customer refund amount from 0% through 100% of the frozen project amount, with a mandatory decision note and an immutable resolution/audit record.
- The refund percentage is derived from the exact integer-rupiah refund amount. The internal 20/80 reversal allocation is recorded for Finance only and is never displayed to Customers.
- A 0% refund outcome may release the held provider earning only through the Finance-authorized dispute-resolution RPC.
- A partial or full refund decision does **not** automatically move money. The project payment, earning, and order remain held until Finance records the actual outbound refund transfer and completes the matching ledger reconciliation. Partial refunds cannot become provider-withdrawable by this decision alone.
- Refund transfer is currently a manual Finance operation. The new RPC records the decision and required transfer reference; it is not a bank/QRIS payout integration and does not claim that a refund has been sent.
- A second decision for the same project order is rejected to prevent duplicate or conflicting adjudication.
- This is a branch implementation and contract-test change only. Do not apply the migration to Production or enable checkout until the outbound refund execution, partial provider-balance adjustment, dispute UI, and end-to-end tests are complete.


## Finance dispute queue and refund transfer confirmation (2026-12-24)

- Admin Finance has a dedicated dispute queue to enter an exact refund amount in rupiah (0 through 100% of the frozen project value) and a mandatory reason.
- A 0% refund decision is an explicit Finance release decision and makes the held provider earning available for payout; it is not automatic.
- Full refunds remain held until Finance records the actual outbound refund transfer reference. Only then are the payment, earning, and project order marked refunded.
- Partial refunds remain in dispute hold until Finance records the actual outbound transfer reference. That same transaction creates a private provider-earning adjustment and subtracts the provider's refund share from both the provider balance summary and payout allocator before marking the remaining provider balance available. The immutable original gross earning snapshot is not rewritten.
- The UI requires a transfer reference and explicitly distinguishes a decision from a completed transfer. A reference is an Admin attestation, not bank-side verification.
- This remains branch-only. Do not apply to Production or activate Professional checkout until partial-ledger adjustment, full end-to-end testing, and production finance controls are complete.

- The payout allocator subtracts applied partial-refund adjustments before reserving funds. A payout request cannot allocate the refunded provider share, and the adjustment is scoped to the exact earning and one dispute resolution.
