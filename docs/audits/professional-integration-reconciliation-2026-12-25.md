# YUKU Professional integration reconciliation — 2026-12-25

## Status

Production has received additive Professional foundation changes since the earlier review. This document supersedes the earlier statement that no Production database changes were made. It is a reconciliation record, not a release approval.

Repository baseline: current `main`. This branch contains only this audit correction; it does not merge the divergent feature branch or change application behavior.

## Production changes confirmed in this reconciliation

The following changes were applied to Supabase Production project `sbqvltqzzcsqzijgumld` in the current work session:

1. `keep_professional_quote_open_until_booking_escrow_ready`: replaces `accept_professional_quote_offer(uuid)` so an offered quote remains offered and returns a fail-closed `booking_lifecycle_pending` result instead of recording acceptance prematurely.
2. `separate_activity_validations_from_professional_bookings`: adds Professional early-return handling to eight Activity-specific booking validation trigger functions.
3. `separate_activity_required_booking_fields_and_professional_pricing`: makes legacy Activity-only fields nullable for the Professional discriminator, adds discriminator-specific checks, and branches financial snapshot calculation. Project-priced bookings are explicitly rejected; non-project Professional totals use server-side quantity × unit rate and 20% platform fee.
4. `route_professional_settlements_to_professional_earnings_ledger`: adds a Professional settlement branch that records held earnings in `professional_provider_earnings` and does not create Activity referral rewards.

These are partial foundations, not proof of a complete transaction lifecycle. The separate Professional earnings table exists in Production and must be reconciled into the shared payout allocation contract before payout is enabled.

## Live Production checks performed

- `public.create_professional_service_booking(uuid,...)` does not exist.
- No Professional booking, payment, or earnings rows existed at the time of the check.
- Three fail-closed Professional guards remain active:
  - `guard_professional_booking_creation_disabled()`
  - `guard_professional_booking_payment_lifecycle_disabled()`
  - `guard_professional_booking_completion_disabled()`
- The booking table has Professional immutable snapshot columns and discriminator constraints.
- `calculate_booking_financials()` rejects `per_project` and calculates 20% fee / 80% provider share for supported non-project units.
- `guard_activity_only_booking_payment_path()` continues to block ordinary Professional payment/status transitions, with a narrow Finance-approved escrow-release exception.
- Existing Activity checkout feature flag is enabled. It is not a Professional readiness flag and must not be treated as one.

## Remaining release blockers

1. **Booking creation:** no dedicated authenticated, idempotent Professional booking RPC exists. A new RPC must validate customer eligibility, approved provider profile, active listing/taxonomy, delivery mode, supported unit, quantity, schedule/capacity, duplicate pending reservations, and immutable price snapshots.
2. **Payment and settlement:** payment route claim, QRIS/bank proof, Admin verification, gateway settlement, webhook idempotency, expiry, and escrow must all consume the same `public.bookings` / `public.payments` aggregate. No Professional payment path is enabled.
3. **Refund and cancellation:** current Activity rules cannot be assumed to cover per-hour, per-session, per-day, or project scope. Refund reversals must reconcile fee, provider share, ledger, reserved payout, and already-paid allocations.
4. **Completion and disputes:** provider submission, customer confirmation, the 24-hour no-response hold, Admin review, dispute, and Finance approval need a single tested state machine. No automatic release is permitted.
5. **Payout:** `professional_provider_earnings` is currently a separate ledger. The approved destination is the existing `payout_requests` and `payout_earnings_allocations` flow with an explicit Professional source discriminator and verified beneficiary destination. Do not enable the separate provider payout queue as a substitute.
6. **Consumers:** Customer booking history, Talent dashboard, chat, notifications, Admin booking/payment queues, Finance, refunds, reviews, reports, and exports must be booking-kind aware. Existing TypeScript booking models still require Activity fields.
7. **Project offers:** project-priced services stay quote-only. Quote acceptance must not imply payment or escrow until scope contract, deliverables, revisions, customer acceptance, partial refund, dispute, and payout are all implemented in the shared lifecycle.

## PR #1602 decision

PR #1602 (`feat/professional-provider-earnings-ledger`) must not be merged as a unit. Its branch was substantially diverged from current `main` at the prior inspection and contains parallel project-order/payment and provider-payout flows. Passing checks on that branch do not establish compatibility with the current Production schema or Activity regression behavior. Selective commits require fresh review against current main.

## Release decision

**NO-GO: Professional checkout, payment, completion, refund, escrow release, and payout remain disabled.** Do not remove the three fail-closed guards or expose a checkout CTA until every blocker above is resolved and proven by disposable-database migration replay, authorization/idempotency/concurrency tests, Activity regression tests, frontend typecheck/build, and role-based end-to-end tests.

Teman Aktivitas remains the protected baseline. No Activity booking/payment behavior is intentionally changed by this audit correction.
