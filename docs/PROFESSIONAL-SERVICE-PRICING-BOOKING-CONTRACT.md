# YUKU Professional Service — Pricing & Booking Contract

Status: design specification only. No booking CTA, schema migration, RPC, payment path, or production data change is authorized by this document.

## Product decision

Professional services must use the existing YUKU booking, payment, escrow, commission, refund, dispute, payout, notification, and support lifecycle. Do not create a parallel wallet, payment ledger, commission table, or settlement path.

Keep the existing activity booking path behaviorally unchanged. Professional services are a second booking kind with their own validated pricing and immutable snapshots.

## Simple customer-facing rule (approved product direction, 2026-12-23)

The customer must see only two booking actions across YUKU:

1. **Pesan Sekarang** — for any service whose total price can be calculated and shown before checkout. This includes professional `per_hour`, `per_session`, and `per_day` listings with a clear rate and quantity, as well as activity bookings. The UI may label the price as a rate or package, but must not introduce separate customer booking flows.
2. **Minta Penawaran** — only for `per_project` services whose final price depends on the customer's scope. The customer submits the project brief; the provider returns one priced quote; the customer accepts or rejects it. Do not create a paid booking or collect payment until the quote and the project acceptance/revision/dispute lifecycle are fully implemented and tested.

Do not expose separate customer concepts for "harga langsung" versus "harga tetap". Both are simply **Pesan Sekarang** when the final amount is known. Keep the existing activity booking behavior unchanged. This is a product-facing simplification; it does not bypass the technical release gates below.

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
- Approved first-release professional fee policy: 20% YUKU / 80% provider for direct hourly/session/day bookings and accepted fixed-price project quotes. Calculate server-side in integer rupiah and freeze the policy identifier/version and allocations. This does not change activity calculations.
- Settlement remains server-only and idempotent.
- Refund, cancellation, dispute, chargeback, and payout holds must operate on the same booking aggregate and reverse/hold the correct frozen allocations.
- Provider listing edits after booking creation must not change any existing booking amount or scope.
- Any post-payment scope, price, or deadline change requires an auditable amendment accepted by both parties; do not update the original snapshots in place.

## Completion and acceptance

- Direct hourly/session/day bookings: provider submits a completion request; only the authenticated booking-owning customer may explicitly confirm completion through a server-side transition. No timer, provider-only action, or customer silence may complete the booking or release escrow. Disputes, refunds and financial holds block release. Activity completion remains unchanged.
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
- No provider-entered custom quote negotiation.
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

## Approved professional fee policy (Product decision, 2026-12-23)

YUKU Product has approved one default professional-service split for the first release:
- Platform fee: **20% of the booking gross**.
- Provider share: **80% of the booking gross**.
- Calculate in integer rupiah on the server. Freeze gross, platform fee, provider share, fee-policy identifier/version and currency on the booking at creation.
- Reconcile: `gross_amount = platform_fee_amount + talent_gross_share`; do not accept client-supplied values.
- The same 20/80 split applies to direct professional bookings and accepted fixed-price project quotes. Do not silently apply the activity referral reward to professional bookings; referral eligibility/rate remains a separate finance-policy decision.
- Refunds, cancellations, disputes and payouts must reverse/hold these frozen allocations proportionally and through the existing ledger only. Checkout remains disabled until those paths are implemented and reconciled.

### Approved cancellation policy for direct professional bookings (2026-12-23)

For fixed-price direct services (`per_hour`, `per_session`, `per_day`), use the existing YUKU customer-facing cancellation windows while keeping activity behavior unchanged:
- More than 24 hours before start: 100% refund request.
- 6–24 hours before start: 50% refund request; remaining 50% held for Admin review.
- Less than 6 hours or after service starts: no automatic refund; Admin/Support review with evidence.
- Provider cancellation or verified provider failure: full-refund review path.

Freeze the policy version, timezone, and cutoff timestamps at booking creation. Finance must process refunds through existing payment/refund controls. Do not apply this schedule to `per_project`; project cancellation and partial-work refunds require a separate scope-aware contract before project checkout.

### Project request/quote lifecycle

For `per_project`, do not present an immediate-pay checkout. Use:
1. Customer submits a project request with required scope, deliverables, expected deadline, delivery mode and acceptance criteria.
2. Provider reviews and sends a priced quote with frozen scope, amount, deliverables, included revisions and expiry.
3. Customer accepts or rejects the quote. An accepted quote becomes the immutable project booking contract.
4. Only after the project acceptance, revision, dispute, cancellation and partial-refund state machine is implemented and tested may the customer pay through the existing YUKU payment route.
5. Provider submits deliverables; customer accepts, requests an included revision, or opens a dispute. Funds remain held during revisions/disputes. Due date alone never releases escrow.

Until project lifecycle gates pass, project request/quote may be collected as a non-payment lead only if customer/provider permissions and audit trail are implemented; do not create a paid booking or imply escrow protection.
