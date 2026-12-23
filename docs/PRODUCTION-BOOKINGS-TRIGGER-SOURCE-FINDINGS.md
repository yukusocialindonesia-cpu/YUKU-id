# Production booking trigger source-level findings

Audit date: 2026-12-23
Project: `sbqvltqzzcsqzijgumld`
Scope: read-only review of stored trigger function definitions attached to `public.bookings`. No Production writes.

## Confirmed hard-coded activity/Talent assumptions

| Trigger function | Source-level behavior | Professional booking impact |
|---|---|---|
| `assign_booking_service_snapshot` | Resolves `service_id` only from `public.talent_services`, matched by `talent_id` and `activity_category_id`; writes activity title/description snapshots. | Cannot resolve `professional_talent_services`; requires a separate professional snapshot branch. |
| `assign_booking_talent_snapshot` | Reads display name from `talent_profiles` using `NEW.talent_id`. | Professional provider identity must be resolved from provider profile/user ID, never cast into Talent ID. |
| `calculate_booking_financials` | Calls stale-reservation expiry; reads Talent service/profile hourly rates; calculates amount from `duration_hours`; hardcodes 20% platform / 80% Talent. | Must branch by booking kind and pricing unit; professional amounts must be server-calculated from immutable approved service terms and write provider subledger, not Talent share. |
| `enforce_activity_category_booking_mode` | Requires active `activity_categories` row and its online/offline flags. | Activity-only guard; professional delivery mode must be validated against professional listing terms. |
| `enforce_approved_talent_service_for_booking` | Requires active approved `talent_services` row joined to activity category. | Does not validate professional listing/provider approval. |
| `enforce_booking_talent_service_mode` | Reads `talent_profiles.service_mode` and checks legacy booking_mode enum. | Professional service delivery mode requires distinct typed validation. |
| `enforce_talent_booking_accepting_flag` | Locks `talent_profiles` and checks `is_accepting_bookings`. | Needs professional provider accepting/availability control. |
| `enforce_talent_booking_availability` | Uses Talent city timezone and `talent_availability` weekly/specific-date slots; rejects sessions crossing local midnight. | Needs provider-specific availability and explicit timezone/day semantics. |
| `enforce_talent_minimum_booking_hours` | Reads Talent minimum hours and compares `duration_hours`. | Does not model session/day/project units. |
| `guard_booking_talent_availability` (private) | Requires approved, accepting Talent profile for `NEW.talent_id`. | Must use professional provider identity for professional-kind rows. |
| `prevent_booking_service_identity_change` | Protects legacy service ID/title/description snapshots. | Professional provider/listing/terms snapshots also need immutable protection. |
| `validate_booking_update` | Protects legacy hourly rate, amount, platform fee, Talent share, customer/Talent/category IDs and paid schedule/location. | Add immutability rules for booking kind, provider user ID, professional listing ID, price unit, rate/fee/version, timezone and scope snapshots. |
| `enforce_booking_session_start_window` | Uses legacy `start_time` and `end_time` for in-progress transition. | Professional per-session/day needs validated schedule semantics; project work must not use generic activity session transitions. |
| `enforce_talent_booking_acceptance_window` | Checks legacy Talent acceptance against `start_time`. | Must authorize professional provider and enforce provider-specific acceptance deadline. |
| `close_qris_submissions_on_booking_inactive` | Deletes pending QRIS submissions on legacy cancellation/refund/expiry statuses. | Verify both payment proof types and professional lifecycle statuses before reusing. |
| `handle_booking_refund_financials` | Directly locks and updates `talent_earnings`; writes reversal rows tied to `talent_id`; changes referral rewards. | Requires kind-aware professional subledger reversal; must not create Talent earnings for professional provider. |
| `notify_on_booking_status_change` | Sends provider notifications to `NEW.talent_id` and uses Talent dashboard route; describes Talent 80% share. | Must notify professional provider user ID and show correct provider dashboard and approved earning semantics. |
| `validate_booking_report_and_hold` | Validates participants by comparing reported/reporter IDs with `customer_id` and `talent_id`. | Must resolve professional provider user ID. |
| `set_booking_completion_timestamps` | Sets completion timestamp and escrow release schedule when generic status becomes `completed`. | Professional completion must be customer-confirmed; project acceptance/revisions/disputes require separate state machine. |
| `guard_booking_status_actor` | Enforces existing legacy status actor transitions and escrow/refund authorization. | Needs provider-kind-aware actor checks without weakening Finance/Support guards. |
| `guard_booking_insert_status` | Restricts new bookings to `pending_payment`. | Potentially reusable, but only after all other required snapshots and kind-aware guards exist. |
| `log_booking_status_change` | Records generic status history and actor type. | Can likely be retained if professional lifecycle events are additionally audited with their own typed event stream. |
| `notify_admin_on_new_booking` | Sends generic Admin booking notification. | Likely reusable, but Admin detail route/read model must distinguish booking kind. |
| `guard_active_account_write` | Generic active-account guard. | No professional-specific change identified from inspected body. |

## Immediate implementation consequences

1. Do not simply disable existing triggers: they protect the live activity booking path.
2. Do not route professional provider IDs through `talent_id`; identity types are not interchangeable.
3. Add kind-aware branches only after the booking-kind column and required immutable snapshots are present and validated.
4. Preserve activity behavior as the default/legacy path; add regression contracts for every changed trigger.
5. Keep professional booking creation, completion, and payout fail-closed until the shared lifecycle is implemented end to end.

## Remaining source inspection

Some trigger functions were only partially returned by the read-only query due to output limits. Before authoring replacement migrations, retrieve the complete definitions for `guard_booking_status_actor`, `handle_booking_refund_financials`, `notify_on_booking_status_change`, and `validate_booking_update` individually, then diff them against the repository migration history. This audit is not approval to modify Production.
