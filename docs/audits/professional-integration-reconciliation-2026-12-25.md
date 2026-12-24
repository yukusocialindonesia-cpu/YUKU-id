# YUKU Professional integration reconciliation — 2026-12-25

## Status

This is a review record only. No production database, payment configuration, booking guard, or payout state was changed.

A clean reconciliation branch was created from current `main`:
`reconcile/professional-integration-main-20261225`.

PR #1602 (`feat/professional-provider-earnings-ledger`) is not safe to merge as a unit. The branch is diverged from current `main` (284 commits ahead, 59 behind at the time of inspection), so its passing checks do not validate integration with current production code.

## Verified blockers in the inspected PR changes

1. **Separate project transaction aggregate.** The proposed migrations create `professional_project_orders` and `professional_project_order_payments` outside `public.bookings` / `public.payments`. This conflicts with the approved product architecture: one shared booking aggregate, with project orders remaining quote-only until the shared lifecycle is fully compatible.
2. **Separate Professional earnings ledger.** The PR migrations introduce `professional_provider_earnings` and project-order-specific earnings. The approved payout contract requires one shared payout aggregate and `payout_earnings_allocations`, with an explicit Professional source discriminator. Do not introduce a second wallet, ledger, or payout state machine.
3. **Project payment/escrow activation.** The proposed manual-QRIS, delivery, dispute, refund, and project payout migrations form an isolated transaction path. They have not been proven compatible with the current shared booking, payment, escrow, refund, and payout invariants. Keep project payment disabled.
4. **Admin project payment queue depends on new RPCs/tables.** `AdminProfessionalProjectPaymentQueue.tsx` calls project payment, completion, and dispute RPCs. It must not be wired into Production Admin until the shared lifecycle and Finance permissions are independently verified.
5. **Provider payout queue is a distinct payout path.** `AdminProfessionalPayoutQueue.tsx` calls `admin_list_professional_provider_payouts` and `admin_process_professional_provider_payout`. This is not a substitute for integrating Professional earnings into the existing shared payout engine.
6. **Booking history component is only a reader.** `ProfessionalBookingHistory.tsx` queries `public.bookings` by `booking_kind`; it does not implement safe Professional booking creation or prove payment/refund/chat/review/payout lifecycle compatibility.

## Safe work retained on current main

- Existing Professional quote workflow and provider profile/dashboard work remain separate from Activity booking.
- Existing Professional booking-kind and immutable snapshot foundation remains fail-closed.
- Production contract checks previously recorded for booking discriminator, completion guards, and payout destination verification remain the relevant baseline; this review does not rerun or extend those tests.
- Activity booking and Talent/Affiliate payout paths must remain unchanged.

## Required integration sequence

1. Reconcile source files against current `main`; do not merge the 284-commit divergent branch.
2. Complete the repository-wide consumer/trigger/RPC/RLS inventory for the existing shared booking and payout aggregates.
3. Design one reviewed forward-only migration that extends the shared booking/payout contracts without weakening legacy Activity constraints.
4. Integrate Professional earnings as a mutually exclusive source in the existing `payout_earnings_allocations` flow; preserve Talent and Affiliate behavior and Finance-only processing.
5. Keep project orders quote-only until project delivery, Customer acceptance, 24-hour Admin review, disputes, cancellation/refunds, escrow release, and shared payout allocation are implemented and tested together.
6. Run disposable-database migration replay, SQL security/authorization contracts, Activity and Talent/Affiliate regression tests, frontend typecheck/build, and Admin Finance persona tests before proposing any Production rollout.

## Release decision

**NO-GO for merging PR #1602 or enabling Professional checkout, project payment, refund, escrow release, or payout from this PR.**

This is not a claim that all Professional work is complete. The branch is an auditable staging point for selective, reviewed integration only.
