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
- `per_day`: whole calendar days only for first release; each booked day covers 09:00–17:00 local time at the service location. The booking stores an IANA timezone derived from the service location and snapshots the start/end dates; no partial-day rounding. The end boundary is 17:00 on the final booked date.
- `per_project`: excluded from first-release checkout.

## Approved per-day working-hours rule

- One `per_day` quantity means one calendar date of service from 09:00 to 17:00 local time.
- Multiple days cover 09:00–17:00 on each consecutive booked calendar date; the final day ends at 17:00 local time.
- The authoritative timezone is the IANA timezone of the service location, not the customer's device timezone. Online services must snapshot the provider's declared service timezone.
- The booking must snapshot the timezone and local dates and derive UTC instants server-side. A timezone or date change after payment requires the audited reschedule/amendment flow; never rewrite the original contract.
- The provider's published availability must cover the full 09:00–17:00 window for every booked date. The server must reject a booking when any date is unavailable or overlaps a conflicting reservation.

## Availability implementation contract

The detailed provider schedule and reservation rules are recorded in `docs/PROFESSIONAL-PROVIDER-AVAILABILITY-CONTRACT.md`. Availability is configured per service listing, uses explicit IANA timezone, supports weekly windows and date overrides, and defaults to unavailable when no schedule exists. Booking-time overlap checks must be atomic and server-enforced.

## Still unresolved — must block checkout until approved

1. Exact evidence requirements for provider completion by service category.
2. Whether a customer may create a second pending professional booking while another booking is awaiting payment; preserve the existing global pending-payment guard until a separate decision and regression test.
3. Payment rail availability and production route authorization; never infer that a global checkout flag enables professional services.

The per-day schedule contract is approved above: 09:00–17:00 on each booked calendar date, using the IANA timezone of the service location (or provider-declared timezone for online service).

## Release gates

- Additive schema and dedicated idempotent professional booking RPC.
- Booking-kind-aware triggers for validation, financial calculation, completion, refunds and status history.
- Booking-kind-aware reads for customer history, provider dashboard, chat, Admin, finance, proof review, support, reports, notifications and reviews.
- RLS and RPC authorization tests for anonymous, customer, provider, authorized Admin, Super Admin and service-role actors.
- Staging end-to-end tests for price tampering, integer fee arithmetic, retries/idempotency, concurrent booking, payment expiry, proof mismatch, webhook replay, completion evidence, 24-hour timeout, dispute hold, refund reversal and payout reconciliation.
- Existing activity-booking regression suite passes unchanged.
- Mobile UI and Admin operational review complete.

**This decision record does not itself enable booking, payment, checkout, or modify Production.**


## Dashboard completion is a launch requirement

The Professional Services provider dashboard and Admin dashboard must be completed before Professional Services booking is opened. A catalog/profile page alone is not a complete service.

### Provider dashboard — required sections

- **Overview:** profile/review status, active service count, booking summary, action items and alerts. Counts must come from real records.
- **Professional profile:** edit display name, headline, bio, city and profile photo; show completeness and Admin review state.
- **Service management:** create/submit eligible services, view approval/revision notes, edit permitted fields, manage price/unit/delivery modes, and activate/deactivate approved listings. Any material change that requires re-review must be versioned/reviewed and must not silently alter existing paid booking snapshots.
- **Bookings:** upcoming, in-progress, awaiting customer confirmation, completed, cancelled and disputed bookings, with detail and status history.
- **Schedule & availability:** manage available days/time windows and exceptions; prevent conflicting confirmed bookings.
- **Completion evidence:** submit deliverables/evidence, see customer confirmation deadline and any reported issue.
- **Income & payout:** gross booking amount, YUKU fee, provider share, held escrow, withdrawable balance, payout requests/history and reconciliation status. These must read the existing finance ledger; never calculate a spendable balance only in the client.
- **Portfolio & reviews:** upload/manage approved portfolio items and show only verified reviews from completed professional bookings.
- **Support & safety:** booking-specific report/help, dispute status and clear guidance; do not expose private customer/provider contact details.

### Admin dashboard — required operations

- Review provider identity/profile and service submissions, including supporting documents and revision history.
- Approve, request revision, reject, suspend/reactivate with actor, timestamp and reason audit trail.
- Inspect all professional bookings and immutable price/scope snapshots.
- Review completion evidence, customer reports, no-show claims, cancellation/refund decisions and escrow holds.
- Inspect payment proof/status, commission, provider earnings and payout reconciliation through existing finance records.
- Search/filter by provider, customer, service, booking code, status and date; paginate large queues.
- Enforce role-based access and preserve an auditable history for every privileged action.

### Dashboard acceptance criteria

- No placeholder earnings, fake booking counts, fabricated reviews or sample portfolio presented as real.
- Empty, loading, error, retry and permission-denied states are designed and usable on Android.
- All money/status changes are server-authorized and idempotent; dashboard controls cannot write financial state directly.
- Provider and Admin views are tested against real RLS policies and role permissions.
- Dashboard operational review is a mandatory release gate alongside booking, payment, escrow, refund and payout tests.
