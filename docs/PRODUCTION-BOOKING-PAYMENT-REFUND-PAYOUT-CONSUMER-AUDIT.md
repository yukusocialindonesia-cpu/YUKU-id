# Production booking consumer compatibility audit

Audit date: 2026-12-23
Project: `sbqvltqzzcsqzijgumld`
Method: read-only catalog inspection of stored functions whose source references bookings, Talent earnings, or payout requests. No Production writes were made.

## Release conclusion

The current Production money and booking functions are Talent/activity-specific. A professional booking cannot safely be enabled by adding a new insert RPC alone: payment settlement, ledger generation, refund, dispute, cancellation, completion, review, Admin reporting, and payout all consume legacy Talent identity and/or legacy booking fields.

The following catalog functions were confirmed by name and signature in Production. The compatibility notes below reflect source inspection of the most relevant function bodies.

## Booking creation and provider lifecycle

| Function | Current dependency | Required professional branch |
|---|---|---|
| `create_booking(p_talent_id, p_activity_category_id, p_booking_mode, p_start_time, p_duration_hours, ...)` | Activity category, Talent UUID, hourly duration and Talent service rules. | Keep unchanged for activities; introduce a distinct validated professional path until the shared contract is proven. |
| `create_booking_for_service(p_service_id, p_booking_mode, p_start_time, p_duration_hours, ...)` | Legacy Talent service catalogue and hourly booking contract. | Do not reinterpret professional listing IDs as Talent service IDs. |
| `talent_confirm_booking(p_booking_id)` | Authenticated Talent role and `bookings.talent_id`. | Add provider-identity-aware authorization without treating professional user IDs as Talent profile IDs. |
| `talent_start_booking(p_booking_id)` | Talent identity and activity start/end window. | Professional provider start action needs its own policy and unit/time contract. |
| `request_talent_cancellation(p_booking_id,p_reason)` | Talent identity, activity start time, legacy status and full-refund request. | Provider cancellation must resolve professional provider ownership and the agreed cancellation policy. |
| `confirm_booking_completion(p_booking_id)` | Legacy completion path. | Professional escrow release must require explicit customer confirmation, be idempotent, and stop on dispute/refund hold. |

## Payment and settlement

| Function | Current dependency | Required professional branch |
|---|---|---|
| `claim_booking_payment_route(p_booking_id,p_route)` | Shared booking owner/status and supported manual payment route. | Can be reused only after professional booking row and amount snapshots are valid and route is locked once. |
| `submit_qris_payment_proof(...)` | Customer-owned booking, gross amount, QRIS settings, private proof object. | Validate professional amount snapshot and prevent proof reuse/duplicate pending submissions. |
| `submit_bank_transfer_payment_proof(...)` | Customer-owned booking, gross amount, saved transfer instructions and proof object. | Same shared invariants; do not let the client set settlement status. |
| `admin_review_qris_payment(...)` | Booking/payment row and activity-era status assumptions. | Finance approval must settle the exact professional booking and preserve provider ledger attribution. |
| `admin_review_bank_transfer_payment(...)` | Booking/payment row and activity-era status assumptions. | Same; approval must be atomic and idempotent. |
| `settle_booking_payment(...)` | Server-only settlement; current payment providers are manual QRIS/bank transfer. | Preserve server-only settlement, idempotency and amount matching; generate correct provider-kind ledger. |
| `auto_generate_booking_financial_ledgers()` | Reads `bookings.talent_id`, Talent referral relationship and Talent share; writes legacy commission/earnings records. | Explicit professional branch to provider subledger; referral eligibility must not be assumed. |

## Refund, dispute and escrow

| Function | Current dependency | Required professional branch |
|---|---|---|
| `request_customer_cancellation(...)` | Activity start-time and cancellation assumptions. | Freeze professional policy version, timezone and cutoff at booking creation; project contracts need separate rules. |
| `admin_process_refund(...)` | Booking/payment/refund reconciliation and legacy amounts. | Reconcile professional provider subledger reversals atomically and prevent double refund. |
| `admin_resolve_customer_cancellation_case_legacy(...)` | Direct `talent_earnings` row operations. | Keep legacy function activity-only or replace with kind-aware ledger allocator. |
| `admin_resolve_report(...)` | Dispute status restore and `talent_earnings` hold/release. | Hold professional subledger as well; restore prior state only when no open dispute remains. |
| `handle_booking_refund_financials()` | Legacy financial reversal triggers. | Reverse professional provider earning and platform commission with idempotent journal entries. |
| `process_escrow_release()` | Existing Talent earnings release semantics. | Must not release professional funds on provider-only completion or elapsed time. |
| `validate_booking_report_and_hold()` | Participant validation compares reporter/reported user with `talent_id`. | Resolve professional provider participant from the professional provider identity snapshot. |

## Payout

| Function | Current dependency | Required professional branch |
|---|---|---|
| `request_talent_payout(...)` | Requires Talent role/profile/KTP approval and inserts `payout_requests.talent_id`. | New beneficiary-aware payout request must support provider auth identity and verified bank destination. |
| `validate_payout_request_before_insert()` | Locks Talent profile and sums `talent_earnings` plus affiliate earnings. | Shared reservation must allocate across the correct provider ledger without crossing provider identities. |
| `allocate_payout_earnings_after_insert()` | Allocates only `talent_earnings` and Talent affiliate earnings. | Add professional subledger allocations with concurrency-safe locks and unique allocation constraints. |
| `admin_process_payout(...)` | Updates legacy payout status. | Finance must process both beneficiary kinds and release reservations on rejection/cancellation. |
| `handle_payout_status_update()` | Legacy payout allocation status transitions. | Update professional reservations and provider notifications atomically. |
| `guard_payout_completion_during_dispute()` | Existing dispute and payout linkage. | Include professional booking holds and provider subledger rows. |

## Other consumers requiring explicit inventory before enabling checkout

The catalog also contains booking-dependent Admin/dashboard summaries, finance labels/statuses, bank-transfer status/instruction readers, booking confirmation deadline, customer/Talent messaging authorization and notifications, review validation, booking status audit, account cleanup, and export/report paths. Each must be reviewed for professional provider identity and kind-aware filtering before release.

Confirmed names include:
- Admin/reporting: `get_admin_bookings`, `get_admin_dashboard_overview`, `get_admin_finance_booking_labels`, `get_admin_finance_booking_statuses`, `get_admin_report_booking_summaries`, `get_admin_talent_labels`, `get_super_admin_dashboard_metrics`.
- Payment status/instructions: `get_bank_transfer_booking_statuses`, `get_bank_transfer_instructions`, `get_booking_confirmation_deadline`.
- Messaging/notifications: `guard_booking_message_update`, `notify_on_booking_message_insert`, `notify_admin_bank_transfer_pending`, `notify_admin_qris_submitted`, `notify_admin_refund_requested`, `notify_bank_transfer_proof_rejected`, `notify_refund_processed`.
- Other: `validate_review_insert`, `hold_booking_when_reported`, `purge_customer_talent_account`, `expire_stale_booking_reservations`.

## Safe implementation order

1. Define a formal booking-kind row contract and immutable provider/service/price snapshots; preserve current activity constraints and behavior.
2. Implement kind-aware BEFORE triggers and financial snapshot calculation.
3. Implement provider availability and booking state transitions by provider identity and pricing unit.
4. Implement settlement and ledger creation for both kinds, with idempotent journal records.
5. Implement cancellation/refund/dispute/escrow release for each kind; project jobs remain quote-only until their own delivery/acceptance lifecycle exists.
6. Implement shared beneficiary payout reservations, bank destination verification, Admin processing and reconciliation.
7. Update every UI/RPC/report/message/review/export consumer and verify RLS.
8. Run staging end-to-end tests including concurrency, duplicate payment callbacks, refund reversals, payout rejection/retry, and unchanged activity regression.

## Production safety

This is an audit artifact only. No Production migration, DML, feature flag change, or deployment was performed. The professional booking and payout fail-closed guards must remain in place until the sequence above is complete and verified.

## Exact Production trigger-function source findings (read-only)

The four trigger functions below were fetched from Production with `pg_get_functiondef` on 2026-12-23. These findings are source-level, not inferred from function names.

### `guard_booking_status_actor()`
- Resolves the customer from `bookings.customer_id` and the service provider from `bookings.talent_id`.
- Customer cancellation requires a matching `customer_cancellation_cases` row; Talent cancellation requires a full-refund request linked to the same Talent-era booking.
- Talent confirmation/start transitions authorize against `OLD.talent_id`.
- Finance status transitions depend on the existing `payments` and `refunds` rows and exact `gross_amount`.
- Support dispute transitions use `reports_complaints` and `status_before_dispute`.
- **Do not pass a professional provider auth UUID as `talent_id`.** That would authorize against the wrong identity domain.

### `handle_booking_refund_financials()`
- Reverses `talent_earnings` by `booking_id`, writes `financial_adjustments_reversals` with `NEW.talent_id`, and changes `referral_rewards`.
- Refuses reversal after payout allocation or payment; cancellation cases pending Admin review hold earnings and referral rewards.
- It has no professional provider subledger branch.
- **Do not attach professional earnings to this legacy reversal path** until an idempotent professional-ledger reversal and reconciliation path exists.

### `notify_on_booking_status_change()`
- Sends booking/payment/completion/cancellation/dispute notifications to `NEW.talent_id` and `NEW.customer_id`.
- Talent-facing routes target the Talent dashboard; there is no provider-identity-aware professional notification recipient.
- **Do not use `talent_id` as a substitute for a professional provider user ID** to make notifications appear to work.

### `validate_booking_update()`
- Protects activity financial values and customer/Talent/category relations from client edits.
- Locks activity start/end/duration/location after payment.
- Allows status transitions according to the existing activity lifecycle, with Finance and Support exceptions.
- Does not validate professional service IDs, provider identity, pricing-unit quantities, or professional snapshots; those are separately protected by the new PR snapshot guard.
- **Do not treat this legacy validator as a professional booking contract.**

### Resulting release decision

The Production trigger consumers confirm that enabling professional booking rows now would risk incorrect actor authorization, missed provider notifications, and incomplete refund/earning reversals. The PR therefore keeps professional booking creation, completion, and payout fail-closed. The four legacy Production functions were not modified. Existing activity booking behavior is intentionally preserved. Reopen this decision only after a staging implementation has provider-aware actor, notification, refund, escrow, and payout paths and passes the full activity regression suite.
