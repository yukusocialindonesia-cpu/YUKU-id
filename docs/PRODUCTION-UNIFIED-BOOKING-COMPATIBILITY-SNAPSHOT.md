# Production compatibility snapshot — unified booking

Audit date: 2026-12-23  
Target: YUKU Production Supabase project `sbqvltqzzcsqzijgumld`  
Method: read-only catalog queries; no production rows, schema, flags, or functions were changed.

## Verified current state

### Booking aggregate remains activity-first

The Production `public.bookings` table currently has these required activity fields:

- `customer_id` NOT NULL, FK to `customer_profiles(id)`.
- `activity_category_id` NOT NULL, FK to `activity_categories(id)`.
- `start_time`, `end_time`, `duration_hours`, and `hourly_rate_snapshot` are NOT NULL.
- `gross_amount`, `platform_fee_amount`, and `talent_gross_share` are NOT NULL.
- `talent_id` references `talent_profiles(id)`; it is nullable at the column level, but downstream activity triggers and ledgers still use the Talent identity.
- An exclusion constraint prevents overlapping active time ranges for the same Talent.
- The only accepted `payment_route` values in the current check constraint are `manual_qris` and `manual_bank_transfer`.

There is no `booking_kind` or professional snapshot column in Production at the time of this audit.

### Booking lifecycle is coupled to legacy Talent assumptions

Read-only catalog inspection found 23 non-internal triggers on `public.bookings`. These include the legacy financial calculation, Talent availability and acceptance, activity category/mode enforcement, status actor validation, refund financial reversal, notifications, and completion timestamp handlers.

The Production `calculate_booking_financials()` function reads `talent_services`, `talent_profiles`, `booking_mode`, and `duration_hours`. It calculates the 20% platform fee and 80% Talent share. The payment ledger trigger `auto_generate_booking_financial_ledgers()` inserts into `talent_earnings` using `bookings.talent_id`.

The existing payout request path is Talent-only: `request_talent_payout()` verifies a Talent role/profile and writes the required legacy `talent_id`. It is not a professional-provider payout path.

### Professional listings exist, but no booking transaction endpoint exists

Production contains `professional_provider_profiles`, keyed by `user_id`, and `professional_talent_services`, whose `provider_id` references `professional_provider_profiles(user_id)`, plus professional taxonomy and application/review tables.

The listing table supports `per_hour`, `per_session`, `per_day`, and `per_project`, plus `online` / `offline` delivery modes. Its `rate_amount` is currently required and positive. The profile identity is a user ID, not a `talent_profiles.id`.

Catalog inspection found no public function matching a professional booking RPC name and no professional booking columns on Production `bookings`.

### Payment checkout is currently enabled

The Production feature flag `payment_checkout` is enabled. This is a global existing checkout setting, not proof that professional checkout is supported. Do not toggle it to enable professional services.

## Release blockers — must be closed before professional checkout

1. **Booking row contract:** add a kind discriminator and immutable service/price/unit/provider snapshots without weakening the existing activity requirements prematurely.
2. **Dedicated creation RPC:** lock and revalidate the approved listing and provider, validate customer eligibility, delivery mode, unit and quantity, calculate price server-side, and create an idempotent professional booking. Never put a professional provider user ID in `bookings.talent_id`.
3. **Trigger compatibility:** branch all booking insert/update/status, financial, refund, completion, notification and overlap logic by booking kind. Existing activity RPCs and triggers must remain regression-tested.
4. **Payment/escrow:** reuse the enabled manual QRIS/bank-transfer rails only after the professional booking contract is valid; preserve exact amount, route lock, expiry, settlement idempotency and dispute holds.
5. **Provider earnings and payout:** connect professional settlement to a distinct provider-beneficiary ledger and upgrade payout allocation, validation, status, notifications, RLS and Finance reconciliation together. Do not fabricate a Talent profile.
6. **Completion/refund policy:** implement customer-confirmed completion and explicit professional cancellation/no-show/refund rules before allowing escrow release. Project services require a separate deliverable/acceptance/dispute state machine and must not use generic completion.
7. **All consumers:** update customer booking history, professional provider dashboard, chat, Admin queues, payment proof, Finance, refunds, disputes, notifications, reviews, exports and reports.
8. **Verification:** staging migration replay, RLS/role tests, payment sandbox/manual-route tests, idempotency and refund/payout reconciliation, and activity regression tests.

## Product contract to preserve

- Fixed/known-price activity or professional service: **Pesan Sekarang**.
- Custom scope with an unknown final price: **Minta Penawaran**.
- Activity bookings keep their existing direct-booking behavior.
- Do not show customers internal commission splits.
- Do not enable project checkout until the project acceptance and escrow-release rules are implemented.

## Decision boundary

This snapshot is evidence for implementation planning only. It does not authorize Production DDL, checkout activation, payment-flag changes, or payout changes. The foundation PR remains draft until the shared lifecycle and tests are complete.
