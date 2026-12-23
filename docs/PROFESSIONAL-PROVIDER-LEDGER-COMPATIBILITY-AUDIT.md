# Professional Provider → Unified Booking Ledger Compatibility Audit

Date: 2026-12-23
Status: Production read-only audit; release blocker. No database changes.

## Confirmed Production schema facts

1. `professional_talent_services.provider_id` references `professional_provider_profiles.user_id`.
2. `professional_provider_profiles` is a distinct provider identity/profile model. Its fields include `user_id`, `display_name`, `avatar_url`, `city`, `headline`, `bio`, `is_profile_complete`, and `review_status`.
3. Legacy `bookings.talent_id` references `talent_profiles.id`, not `professional_provider_profiles.user_id`.
4. Legacy `bookings.customer_id` references `customer_profiles.id`.
5. `talent_earnings.talent_id` is required and is part of the existing Talent payout ledger. The existing payment-settlement trigger inserts an earning using `bookings.talent_id`.
6. The existing `auto_generate_booking_financial_ledgers()` trigger reads the booking's legacy `talent_id`, creates `commission_records`, `talent_earnings`, and may create `referral_rewards` based on the Talent referral relationship.
7. Existing `calculate_booking_financials()` is activity-specific: it reads `talent_services`, `talent_profiles`, `booking_mode`, and `duration_hours`, then calculates hourly gross and 20/80 shares.
8. Existing booking rows require legacy activity columns (activity category, booking mode, start/end, duration, meeting location and hourly rate) to remain NOT NULL. Existing booking status and refund/completion guards are shared across the aggregate.

## Why a professional booking cannot safely be inserted yet

A professional provider is identified through `professional_provider_profiles.user_id`, while the booking, earning, referral and payout system expects a `talent_profiles.id`. The schema does not establish that these identifiers are interchangeable. Writing the professional provider's auth user UUID into `bookings.talent_id` would violate the foreign key or, worse, credit the wrong Talent if identifiers coincidentally overlap.

The current settlement trigger would then attempt to credit a `talent_earnings` row against that legacy Talent identity and may apply a Talent referral relationship. This is not a safe way to pay a professional provider.

The current activity financial trigger also cannot calculate professional unit pricing: it derives gross from an hourly Talent rate multiplied by activity duration. Reusing it would misprice sessions, days and projects.

## Required architecture decision before the next migration

Keep one `bookings` aggregate and one payment/escrow/refund/ledger lifecycle, but introduce an explicit provider identity abstraction. The professional booking must snapshot:
- `provider_user_id` (auth identity / professional provider owner);
- `provider_kind` (legacy talent vs professional provider);
- the exact payout beneficiary identity and payout eligibility record;
- selected professional listing and immutable service/pricing/scope snapshots;
- gross, 20% YUKU fee, 80% provider share, currency and fee-policy version.

Finance must choose one of two safe payout models and implement it consistently:
A. A unified provider-beneficiary ledger that supports both legacy Talent profiles and professional provider profiles, with explicit foreign keys/identity type and payout-account ownership checks; or
B. A dedicated professional earning subledger linked to the same booking and existing payment/escrow aggregate, with shared payout orchestration and no duplicate balance/wallet.

Do not fabricate a `talent_profiles` row for a professional provider merely to satisfy the current foreign key. Do not write an auth user ID into `talent_id`. Do not change the legacy Talent foreign key or its payout semantics until all downstream consumers have been migrated and tested.

## Fee policy approved by Product

- Professional direct bookings and accepted fixed-price project quotes: 20% YUKU / 80% provider.
- Calculate amounts server-side in integer rupiah and freeze gross, fee, provider share and fee-policy version.
- Enforce `gross = platform_fee + provider_share`.
- Activity referral reward is not implicitly applied to professional providers; Finance must explicitly define eligibility before any professional referral reward can be generated.
- Refunds, disputes and payout holds must reverse/hold the frozen allocation through auditable ledger entries.

## Project service gate

Project services use request → provider quote → customer acceptance → payment → delivery → customer acceptance/revision/dispute. No instant checkout. Do not create a paid project booking until deliverable evidence, included revisions, acceptance timeout, dispute hold, cancellation and partial-refund rules prevent premature escrow release.

## Release gate

Before enabling professional checkout:
1. Implement provider identity and payout beneficiary model.
2. Update booking financial calculation, settlement ledger generation, referral logic, refunds, disputes, escrow release, earnings, payout allocation, finance exports and admin views to branch safely by provider kind.
3. Preserve the existing activity calculation and test historical fixtures.
4. Implement professional unit-specific availability and idempotent booking RPC.
5. Update every booking consumer and role/RLS policy.
6. Run disposable Supabase migration replay, security/role matrix, concurrency/idempotency, payment, refund, dispute, payout and end-to-end reconciliation tests.
7. Only then stage and deploy the additive migration and enable a feature flag.

No Production migration, payment, payout, or frontend change was performed in this audit.


## Further payout RPC audit (Production, read-only)

The payout path is also Talent-only, not merely the earning table:
- `payout_requests.talent_id` is NOT NULL and the request stores the Talent's bank details.
- `request_talent_payout()` checks `users.role = talent`, `talent_profiles`, Talent approval and Talent KTP verification. It rejects professional provider accounts.
- `allocate_payout_earnings_after_insert()` allocates only from `talent_earnings` and `talent_affiliate_earnings` for `NEW.talent_id`.
- `validate_payout_request_before_insert()` locks a `talent_profiles` row and calculates only those two Talent balance tables.
- `handle_payout_status_update()` settles or releases allocations only against those same Talent ledgers.
- payout notifications target `NEW.talent_id` and the legacy Talent dashboard route.
- `admin_process_payout()` is a Finance-only audited transition, but it does not introduce a professional-provider beneficiary model.

Therefore adding a professional booking row or a professional earning table alone would still strand the provider's funds. A safe shared payout path needs an explicit beneficiary type + beneficiary user identity on payout requests and allocations, provider-owned verified bank destination snapshots, and allocator/validator/settlement/notification functions that support both beneficiary types without changing existing Talent allocations. The professional balance must never be merged into an unrelated Talent's balance merely because both use the same booking table.

## Confirmed scope boundary

The current Production payout route is manual bank transfer (with payout provider forced to `manual`). The payout RPC is not a generic provider payout API. The 20/80 fee decision does not itself authorize referral rewards, professional bank payout eligibility, or project escrow release.
