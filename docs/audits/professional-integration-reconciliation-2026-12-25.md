# YUKU Professional integration reconciliation — 2026-12-25

## Status

This is a review record only. No production database, payment configuration, booking guard, or payout state was changed.

A clean reconciliation branch was created from current `main`:
`reconcile/professional-integration-main-20261225`.

PR #1602 (`feat/professional-provider-earnings-ledger`) is not safe to merge as a unit. The branch was diverged from current `main` (284 commits ahead, 59 behind at the time of inspection), so its passing checks do not validate integration with current production code.

## Verified blockers in the inspected PR changes

1. **Separate project transaction aggregate.** The proposed migrations create `professional_project_orders` and `professional_project_order_payments` outside `public.bookings` / `public.payments`. This conflicts with the approved product architecture: one shared booking aggregate, with project orders remaining quote-only until the shared lifecycle is fully compatible.
2. **Separate Professional earnings ledger.** The PR migrations introduce `professional_provider_earnings` and project-order-specific earnings. The approved payout contract requires one shared payout aggregate and `payout_earnings_allocations`, with an explicit Professional source discriminator. Do not introduce a second wallet, ledger, or payout state machine.
3. **Project payment/escrow activation.** The proposed manual-QRIS, delivery, dispute, refund, and project payout migrations form an isolated transaction path. They have not been proven compatible with the current shared booking, payment, escrow, refund, and payout invariants. Keep project payment disabled.
4. **Admin project payment queue depends on new RPCs/tables.** `AdminProfessionalProjectPaymentQueue.tsx` calls project payment, completion, and dispute RPCs. It must not be wired into Production Admin until the shared lifecycle and Finance permissions are independently verified.
5. **Provider payout queue is a distinct payout path.** `AdminProfessionalPayoutQueue.tsx` calls `admin_list_professional_provider_payouts` and `admin_process_professional_provider_payout`. This is not a substitute for integrating Professional earnings into the existing shared payout engine.
6. **Booking history component is only a reader.** `ProfessionalBookingHistory.tsx` queries `public.bookings` by `booking_kind`; it does not implement safe Professional booking creation or prove payment/refund/chat/review/payout lifecycle compatibility.

## Additional Production verification — 2026-12-25

Live read-only SQL inspection of project `sbqvltqzzcsqzijgumld` confirms the payout split is already present in Production:

- `payout_requests.talent_id` is NOT NULL and references `talent_profiles(id)`; it cannot currently represent a Professional provider.
- `payout_earnings_allocations` has only `talent_earning_id` and `affiliate_earning_id`, with an exact-one-of-two check and foreign keys to the Talent/Affiliate ledgers. There is no Professional source column or FK.
- The shared `allocate_payout_earnings_after_insert()` trigger allocates only from `talent_earnings` and `talent_affiliate_earnings`.
- `handle_payout_status_update()` settles/releases only those same two source types.
- `guard_payout_completion_during_dispute()` checks booking disputes through Talent and Affiliate allocation joins only.
- Separate live tables exist: `professional_provider_earnings`, `professional_provider_payout_requests`, and `professional_provider_payout_allocations`. The latter two form a second payout request/allocation path.
- `request_professional_provider_payout()` checks the verified payout destination and KTP name match, then reserves funds directly in the separate Professional ledger and allocation table.
- The shared payout request path remains `request_talent_payout()`; it inserts into `payout_requests` and relies on the shared allocation trigger.

These are structural facts from Production, not hypothetical PR-only concerns. A read-only count also returned zero rows in each of these six tables at inspection time: Professional bookings, Professional earnings, Professional payout requests, Professional payout allocations, shared payout requests, and shared payout allocations. This means there is no current financial history in these queried tables to migrate, but it does not remove the need for a safe schema, trigger, RPC, RLS, UI, and regression cutover. No rows were modified and no migration was applied during this inspection. The current separate Professional payout path must remain disabled until it is safely reconciled; do not attempt to merge tables by copying balances or changing foreign keys in place.

## Safe work retained on current main

- Existing Professional quote workflow and provider profile/dashboard work remain separate from Activity booking.
- Existing Professional booking-kind and immutable snapshot foundation remains fail-closed.
- Production contract checks previously recorded for booking discriminator, completion guards, and payout destination verification remain the relevant baseline; this review does not rerun or extend those tests.
- Activity booking and Talent/Affiliate payout paths must remain unchanged.
- Finance verification of Professional payout destination must continue to require proof of account ownership and an account-holder name matching the verified KTP legal name.

## Required integration sequence

1. Reconcile source files against current `main`; do not merge the 284-commit divergent branch.
2. Inventory every consumer, trigger, RPC, RLS policy, grant, Admin queue, notification, and report that reads or writes shared payout requests/allocations and Professional payout tables.
3. Design a forward-only migration to extend the shared payout aggregate: one mutually exclusive source discriminator/ref per allocation (Talent, Affiliate, Professional), a Professional beneficiary identity on the shared request without weakening Talent ownership constraints, and atomic reservation/release/settlement across all sources.
4. Update shared validation, allocation, status settlement, dispute guard, Admin Finance processing, notifications, reporting, and owner RPCs together. Keep Professional bank destination data private and retain Finance-only verification.
5. Reconcile historical Professional payout requests/allocations before any cutover. Prove there are no active/reserved or paid rows that would be duplicated, lost, or made untraceable. Do not delete or silently migrate financial history.
6. Keep project orders quote-only until project delivery, Customer acceptance, 24-hour Admin review, disputes, cancellation/refunds, escrow release, and shared payout allocation are implemented and tested together.
7. Run disposable-database migration replay, SQL security/authorization contracts, Activity and Talent/Affiliate regression tests, Professional concurrent/idempotent payout tests, frontend typecheck/build, and Admin Finance persona tests before any Production rollout.

## Release decision

**NO-GO for merging PR #1602 or enabling Professional checkout, project payment, refund, escrow release, or payout from its isolated path.**

The live Production schema confirms the shared payout engine does not yet support Professional as a source. This is not a claim that all Professional work is complete. The branch is an auditable staging point for selective, reviewed integration only.
