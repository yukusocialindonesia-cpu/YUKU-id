# Production booking trigger compatibility matrix

Audit date: 2026-12-23
Target: Supabase Production project `sbqvltqzzcsqzijgumld`
Method: read-only catalog inspection of non-internal triggers on `public.bookings`.
No Production changes were made.

## Release-blocking observation

Production currently has 23 non-internal triggers attached to `public.bookings`. They are not a neutral shared-booking pipeline: multiple triggers assume a Talent profile, activity category, hourly duration, activity booking mode, or legacy Talent earnings. A new professional provider is identified by `professional_provider_profiles.user_id`, not `talent_profiles.id`.

Do not insert a professional provider auth UUID into `bookings.talent_id`, fabricate a Talent profile, weaken existing NOT NULL constraints, or disable legacy triggers as a shortcut.

## Verified trigger inventory

| Trigger | Function | Event | Compatibility concern |
|---|---|---|---|
| `trg_assign_booking_service_snapshot` | `assign_booking_service_snapshot` | BEFORE INSERT | Must not infer an activity service snapshot for a professional listing. |
| `trg_assign_booking_talent_snapshot` | `assign_booking_talent_snapshot` | BEFORE INSERT | Talent identity assumptions must be isolated by booking kind. |
| `trg_calculate_booking_financials` | `calculate_booking_financials` | BEFORE INSERT | Current calculation reads legacy Talent service/profile and hourly fields; professional price/fee must be server-derived from professional snapshots. |
| `trg_close_qris_submissions_on_booking_inactive` | `close_qris_submissions_on_booking_inactive` | AFTER UPDATE OF status | Preserve existing QRIS submission lifecycle for both kinds. |
| `trg_enforce_activity_category_booking_mode` | `enforce_activity_category_booking_mode` | BEFORE INSERT/UPDATE | Activity category/mode checks must remain activity-only. |
| `trg_enforce_approved_talent_service_for_booking` | `enforce_approved_talent_service_for_booking` | BEFORE INSERT/UPDATE | Must not require a professional provider to own a Talent service. |
| `trg_enforce_booking_session_start_window` | `enforce_booking_session_start_window` | BEFORE UPDATE OF status | Validate professional time-unit transitions without altering activity rules. |
| `trg_enforce_talent_booking_acceptance_window` | `enforce_talent_booking_acceptance_window` | BEFORE UPDATE OF status | Talent acceptance rules cannot be blindly applied to professional providers. |
| `trg_enforce_talent_booking_accepting_flag` | `enforce_talent_booking_accepting_flag` | BEFORE INSERT | Must use professional provider eligibility/availability for professional kind. |
| `trg_enforce_talent_booking_availability` | `enforce_talent_booking_availability` | BEFORE INSERT | Existing Talent availability is not a professional availability model. |
| `trg_enforce_talent_minimum_booking_hours` | `enforce_talent_minimum_booking_hours` | BEFORE INSERT/UPDATE | Hourly minimum checks must not apply to session/day/project units. |
| `trg_guard_active_account_write` | `private.guard_active_account_write` | BEFORE INSERT/UPDATE/DELETE | Retain active-account protection for all booking kinds. |
| `trg_guard_booking_insert_status` | `guard_booking_insert_status` | BEFORE INSERT | Retain server-authorized initial-state rules for both kinds. |
| `trg_guard_booking_status_actor` | `guard_booking_status_actor` | BEFORE UPDATE | Extend actor authorization explicitly; do not bypass status actor checks. |
| `trg_guard_booking_talent_availability` | `private.guard_booking_talent_availability` | BEFORE INSERT | Must not treat professional provider IDs as Talent IDs. |
| `trg_handle_booking_refund_financials` | `handle_booking_refund_financials` | AFTER UPDATE | Refund reversals must reconcile the correct provider ledger and preserve activity behavior. |
| `trg_log_booking_status_change` | `log_booking_status_change` | AFTER INSERT/UPDATE OF status | Keep complete, auditable history for both kinds. |
| `trg_notify_admin_on_new_booking` | `notify_admin_on_new_booking` | AFTER INSERT | Admin notification must identify the correct provider and service kind. |
| `trg_notify_booking_status_change` | `notify_on_booking_status_change` | AFTER INSERT/UPDATE OF status | Customer/provider notifications need professional-specific recipient resolution. |
| `trg_prevent_booking_service_identity_change` | `prevent_booking_service_identity_change` | BEFORE UPDATE | Extend immutable identity snapshots to professional listing/provider identity. |
| `trg_set_booking_completion_timestamps` | `set_booking_completion_timestamps` | BEFORE UPDATE | Completion timestamp must not itself authorize escrow release; require customer confirmation. |
| `trg_validate_booking_update` | `validate_booking_update` | BEFORE UPDATE | Add explicit professional transition matrix while retaining legacy state validation. |
| `trg_z_enforce_booking_talent_service_mode` | `enforce_booking_talent_service_mode` | BEFORE INSERT/UPDATE | Existing Talent service mode checks must not reject or misclassify professional modes. |

## Required implementation sequence

1. Introduce a booking-kind-aware row contract while keeping every existing activity NOT NULL invariant and legacy value valid.
2. Update BEFORE INSERT snapshots and financial calculation with explicit activity/professional branches.
3. Update eligibility, availability, minimum-duration, and booking-mode guards with explicit branches; do not make professional IDs flow through Talent foreign keys.
4. Update status actor, transition validation, completion timestamps, refund reversals, notifications, and QRIS submission handling.
5. Add the professional booking RPC only after all trigger branches exist. It must lock and revalidate the listing, provider, customer, price, unit, timezone, and availability; it must be idempotent.
6. Update payment settlement, customer history, provider dashboard, chat, Admin, Finance, refund/dispute, review, export, and payout consumers.
7. Run the full migration replay, all RLS/role contracts, manual payment route tests, duplicate webhook/idempotency tests, refund/payout reconciliation, and activity regression tests.

## Non-negotiable release gates

- Existing activity booking and payout behavior remains unchanged.
- Professional provider identity never enters `bookings.talent_id`.
- No professional checkout until the shared booking and money lifecycle is complete.
- Customer confirmation is required before completion can release escrow.
- Project services remain quote-only until deliverable, revision, acceptance, timeout, dispute, and refund transitions are implemented.
- No Production DDL, feature-flag change, or deployment as part of this audit.

This matrix is a verified implementation inventory, not an assertion that the shared lifecycle is complete.
