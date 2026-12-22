# YUKU Professional Services — Approved Product Decisions

Status: approved product contract, implementation and release still gated.

Date: 2026-12-23

## Approved

- Booking kind is distinct: `professional_service`; do not route through legacy `create_booking()`.
- First booking release supports `per_hour`, `per_session`, and `per_day` only.
- `per_project` remains visible/discoverable if already listed, but booking and payment stay disabled until a separate deliverable, revision, acceptance, timeout, cancellation, and dispute workflow is built.
- Platform fee: 20% YUKU; provider share: 80%. Calculate on the server in integer rupiah and snapshot the fee policy on the booking. Never trust client-supplied totals.
- Provider submits completion with evidence. Customer gets 24 hours from the provider's completion submission to confirm or report a problem.
- If the customer reports a problem within the window, keep the funds in escrow and block release until authorized Admin resolution.
- If the customer does not respond for 24 hours, allow automatic completion only when required completion evidence exists and there is no open/investigating dispute or report.
- A booking's agreed service, unit, quantity, delivery mode, rate, fee, provider share, and scope are immutable snapshots. Changes after payment require a separate auditable amendment/payment flow.
- Reuse the existing booking/payment/commission/earning/refund/dispute/payout aggregate. Do not create a second wallet or ledger.
- Existing activity booking behavior must remain unchanged.

## Approved cancellation and no-show policy

This policy applies to the first-release professional services units (`per_hour`, `per_session`, and `per_day`). It does not authorize project bookings.

- Customer cancellation more than 24 hours before the scheduled start: 100% refund.
- Customer cancellation from 6 hours through 24 hours before the scheduled start: 50% refund.
- Customer cancellation less than 6 hours before the scheduled start: no automatic refund.
- If the provider cancels, or the provider is verified as a no-show, the customer receives a 100% refund.
- A no-show or provider-fault claim must be recorded with evidence and reviewed through the existing authorized Admin/dispute process; do not let either participant self-award a refund.
- Any disputed, ambiguous, or late-arrival case is held for Admin review. Do not automatically release escrow while a related report is open or investigating.
- Refund amounts must be calculated server-side from the immutable paid booking amount, with integer-rupiah arithmetic and idempotent ledger/payment reversal.
- Cancellation timing is measured against the snapshotted scheduled start in the booking's stored timezone. Rescheduling must be an auditable amendment and must not rewrite the original paid snapshot.

## Explicit first-release boundaries

- No Xendit/payment-route bypass. Existing payment route locks and feature flags remain authoritative.
- No production checkout or payment CTA until all booking consumers and financial paths are migrated and tested.
- No direct client writes to payment status, completion, escrow timestamps, commission, earnings, refunds, or payout balances.
- No booking via fake activity category, fake hourly duration, or converted per-session/per-day prices.

## Scheduling contract

- `per_hour`: integer hours; start/end and timezone required; initial maximum 12 hours.
- `per_session`: exactly one session per booking; start/end (or structured duration), timezone and delivery mode required.
- `per_day`: whole calendar days only for first release; start/end dates and timezone required. No partial-day rounding.
- `per_project`: excluded from first-release checkout.

## Still unresolved — must block checkout until approved

1. Per-day daily working-hours expectation and local timezone boundary; calendar-day quantity alone does not define service hours.
2. Exact evidence requirements for provider completion by service category.
3. Whether a customer may create a second pending professional booking while another booking is awaiting payment; preserve the existing global pending-payment guard until a separate decision and regression test.
4. Payment rail availability and production route authorization; never infer that a global checkout flag enables professional services.

## Release gates

- Additive schema and dedicated idempotent professional booking RPC.
- Booking-kind-aware triggers for validation, financial calculation, completion, refunds and status history.
- Booking-kind-aware reads for customer history, provider dashboard, chat, Admin, finance, proof review, support, reports, notifications and reviews.
- RLS and RPC authorization tests for anonymous, customer, provider, authorized Admin, Super Admin and service-role actors.
- Staging end-to-end tests for price tampering, integer fee arithmetic, retries/idempotency, concurrent booking, payment expiry, proof mismatch, webhook replay, completion evidence, 24-hour timeout, dispute hold, refund reversal and payout reconciliation.
- Existing activity-booking regression suite passes unchanged.
- Mobile UI and Admin operational review complete.

**This decision record does not itself enable booking, payment, checkout, or modify Production.**
