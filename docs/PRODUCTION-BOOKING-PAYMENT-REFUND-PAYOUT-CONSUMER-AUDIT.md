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


## Additional payout/Admin compatibility findings (Production + main source inspection)

The read-only Production catalog and current `main` frontend/type definitions reveal more consumers that must be migrated before a professional beneficiary can enter the shared payout queue:

- `payout_requests.talent_id` is currently NOT NULL and FK-bound to `talent_profiles(id)`. This is a hard schema blocker for provider-only accounts.
- `get_admin_talent_labels(p_talent_ids)` returns labels only by joining `talent_profiles` and filtering payout requests by `talent_id`. A provider-only payout cannot be labelled through this RPC.
- Current `src/pages/AdminPage.tsx` loads all payout rows, builds `payoutTalentIds` from `p.talent_id`, calls `get_admin_talent_labels`, and displays `talent_name` / `talent_city`. Its `AdminPayoutItem` contract requires `talent_id`; it has no beneficiary-kind/provider label contract. Do not simply make the SQL column nullable without updating this Finance UI and its RPC.
- Current `src/types/database.ts` allocation type exposes only `talent_earning_id` and `affiliate_earning_id`; it does not model `professional_provider_earning_id`. The Admin/Finance types and any exports/reconciliation consumers must be updated together with the database contract.
- Production `allocate_payout_earnings_after_insert()` allocates only Talent and affiliate earnings. `handle_payout_status_update()` likewise settles/releases only those two source types. The current rejection/failure and dispute-guard paths also join legacy Talent earnings. A third FK/check column alone is not an allocator.
- `get_admin_talent_labels`, `get_admin_dashboard_overview`, `get_super_admin_dashboard_metrics`, and payout notification functions have Talent-specific assumptions; the Finance queue must resolve the beneficiary from kind + user ID and show the correct provider identity without leaking bank details.
- Production `purge_customer_talent_account()` checks outstanding payouts, Talent earnings, affiliate earnings and allocations, but does not know about `professional_provider_earnings`. Before professional provider account deletion/cleanup exists, add explicit protection for unsettled provider ledger balances, reservations, and audit history; do not allow account deletion to orphan financial records.

### Required release-gate checklist additions

1. Make `talent_id` nullable only after every SQL/UI/RPC consumer is beneficiary-aware; add conditional constraints enforcing Talent ↔ `talent_id = beneficiary_user_id` and professional provider ↔ `talent_id IS NULL` + approved provider profile.
2. Replace Talent-only label RPC with a Finance-only beneficiary label RPC returning a discriminated result (`beneficiary_kind`, `beneficiary_user_id`, display label, city where appropriate). Keep bank destination data out of general labels.
3. Update Admin Finance UI and TypeScript allocation/payout contracts before the schema is enabled.
4. Implement third-source reservation, release-on-rejection/failure, settle-on-confirmation, and dispute hold/restore in the same transaction, with row locks and idempotency.
5. Extend account cleanup safeguards to professional earnings and payout allocations; retain audit history.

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


## Security advisor verification (read-only, 2026-12-23)

Supabase Security Advisor was rerun with severity `info`. The current findings include two anonymous-callable SECURITY DEFINER helpers, 94 authenticated-callable SECURITY DEFINER functions, leaked-password protection disabled, and ten RLS-enabled tables without policies.

### Anonymous-callable helpers

- `public.is_talent_publicly_visible(uuid)` returns only whether a Talent meets public eligibility conditions (active account, age/KTP verification, approved Talent profile, and at least one approved active Talent service). It is referenced by anonymous SELECT policies for Talent availability, Talent media and Talent services.
- `public.can_read_talent_media_object(text)` checks that a requested Storage object path matches a `talent_media.storage_path`, that its first path segment equals the owning Talent UUID, and that it is approved/public or accessible to its owner/Admin. It is used by the `talent-media` Storage SELECT policy.
- Both functions are SECURITY DEFINER with an empty search_path and are callable by `anon` through the public RPC schema. Their current behavior is a boolean eligibility/path decision, not a row-returning data API. This still creates an exposed RPC surface and must remain on the security backlog.
- **Do not simply revoke anon EXECUTE or change them to SECURITY INVOKER:** the current anonymous RLS/Storage policies invoke these functions, so that change can break public Talent search/media. A safe remediation must replace the policy helper path and test anonymous catalog, availability and approved-media access before changing grants.

### Authenticated SECURITY DEFINER review sample

The following high-impact functions were inspected with `pg_get_functiondef`:

- `admin_set_payment_checkout_enabled` checks non-null `auth.uid()` and `is_admin()`, validates active QRIS configuration before enabling checkout, locks the feature flag, and writes an Admin audit log.
- `admin_process_payout` checks `auth.uid()` and Finance permission, locks the payout row, restricts status transitions and writes an Admin audit log.
- `admin_process_refund_with_method` checks `auth.uid()` and Finance permission before setting a permitted refund method and delegating to the refund processor.
- `admin_review_professional_provider_profile` checks Admin Talent permission, validates the decision/note, locks the provider profile and verifies account/age/KTP eligibility before approval.
- `accept_professional_quote_offer` requires a signed-in caller, locks the quote, enforces customer ownership, checks expiry and active/approved provider/listing state, and only accepts the quote; it explicitly returns `booking_lifecycle_pending` and creates no booking/payment.

These samples have in-function authorization checks. They do not prove that all 94 functions are safe; each remaining function needs caller/role and authorization review. Do not mass-revoke authenticated EXECUTE because legitimate RPC flows may depend on it.

### RLS enabled without policies

The ten Advisor findings include private admin/rate-limit/location tables and public booking-confirmation, push-token/delivery and OTA-release tables. A direct grants query for the six listed public tables found no `anon` or `authenticated` table privileges. Their no-policy RLS state is therefore currently fail-closed for those client roles; do not add broad policies just to silence the Advisor.

### Remaining security action

- Enable leaked-password protection in Supabase Auth settings and verify the setting afterward. The available database connection does not expose that Auth dashboard setting, so it was not changed here.
- Continue per-function review of the remaining SECURITY DEFINER functions; preserve explicit authorization checks and narrow EXECUTE grants.
- No Production grants, policies, functions, Auth settings, or application behavior were changed during this read-only audit.

## Professional catalogue RLS policy verification (read-only, 2026-12-23)

The three SELECT policies on `public.professional_talent_services` were inspected individually in Production. They are not duplicate predicates; they intentionally cover different audiences and must not be collapsed by deleting one:

- `professional_talent_services_admin_read`: authenticated Admin/Super Admin with Talent permission.
- `professional_talent_services_owner_read`: authenticated provider can read their own listings, including listings not yet publicly approved.
- `professional_talent_services_public_read`: anon and authenticated users can read only approved + active listings, with a publicly visible provider/profile and active category/subcategory whose delivery modes contain the listing modes.

Postgres combines permissive policies with OR semantics. Removing the owner policy would hide pending/rejected listings from their provider; removing the Admin policy would impair moderation; removing the public policy would break catalogue discovery. The Advisor multiple-permissive-policy warning is therefore not, by itself, proof of an authorization defect. Keep all three until an equivalent consolidated policy is migration-tested against each audience.

The table has RLS enabled and SELECT table privileges for anon/authenticated; the row policies are the effective boundary. The public policy calls `private.professional_provider_has_public_listing(uuid)`, which is SECURITY DEFINER, has an empty search_path and row_security=off, and returns a boolean based on provider visibility plus approved active listings. Production currently grants USAGE on schema `private` and EXECUTE on this helper (and its visibility helper) to anon/authenticated. This deserves a separate exposed-schema/RPC review: verify whether `private` is included in the PostgREST exposed schemas before treating direct RPC invocation as reachable. Do not revoke schema/function privileges until the public RLS catalogue query is regression-tested; the policy depends on this helper path.

No policy, schema grant, function grant, or function body was changed.

## Additional SECURITY DEFINER surface inventory (read-only, 2026-12-23)

A second catalog pass found seven SECURITY DEFINER functions in schema `private` with EXECUTE granted to `anon` (and authenticated), in addition to the two public-schema helpers already reported. The exact private functions are:

- `has_merchant_business_access(uuid,text[])`: checks `auth.uid()`, active account, and active membership for the requested business/roles.
- `has_merchant_business_invitation(uuid)`: checks `auth.uid()` and a pending invitation for that user/business.
- `is_active_approved_professional_provider(uuid)`: boolean eligibility lookup for an active user with an approved Talent profile; does not check caller identity.
- `is_merchant_admin()`: checks `auth.uid()` and `public.is_admin()`.
- `is_professional_talent_publicly_visible(uuid)`: boolean public eligibility check for an active, age/KTP-verified user with a complete, approved professional provider profile.
- `is_talent_profile_publicly_visible(uuid)`: boolean public eligibility check for an active, age/KTP-verified Talent with an approved profile.
- `professional_provider_has_public_listing(uuid)`: boolean check for a publicly eligible provider with an approved active listing and active category/subcategory.

The private schema also has USAGE granted to anon/authenticated. However, SQL cannot establish whether `private` is included in the project's PostgREST **Exposed schemas** setting: `current_setting('pgrst.db_schemas', true)` is unset in this database session and does not report the Dashboard configuration. Supabase's current documentation says custom schemas are reachable through the Data API only when explicitly added to Data API **Exposed schemas**. Therefore the seven private functions are confirmed as SQL-callable by anon at the database privilege layer, but direct `/rpc` exposure is **not confirmed**. Do not report them as externally reachable until the Dashboard setting is checked.

The two public-schema functions remain confirmed as callable through public RPC by anon according to the Supabase Advisor. Their boolean/Storage-path checks are still a public API surface and should be minimized or replaced only with policy-tested alternatives. Do not revoke the seven private helper grants blindly: some are called from RLS policies and membership checks. First inventory every policy/function dependency and confirm the actual exposed-schema configuration, then apply a narrow forward migration and test anonymous Talent/catalog/media and merchant membership flows.

The current Security Advisor still reports: 2 anon-callable public SECURITY DEFINER functions, 94 authenticated-callable public SECURITY DEFINER functions, and 10 RLS-enabled tables without policies. The 94 count is a lint category, not proof that all 94 functions are vulnerable; each callable function requires caller/authorization review. Leaked Password Protection remains intentionally deferred per owner instruction.

No Production grants, schema settings, policies, or function bodies were changed.

## SECURITY DEFINER dependency map and authorization review (read-only, 2026-12-23)

The policy dependency query confirms that the private helpers are not unused:

- `private.has_merchant_business_access` is called by merchant business/location/offer/membership/history RLS policies and by multiple owner/manager/merchant RPCs. Its body requires non-null `auth.uid()`, an active account, and a matching active membership with an allowed role. Calling it as anon returns false; do not revoke without testing merchant RLS and RPC flows.
- `private.has_merchant_business_invitation` is used by the public/member read policy on merchant businesses. It requires non-null `auth.uid()` and a matching pending invitation; anon returns false.
- `private.is_merchant_admin` is used in merchant read policies and requires `auth.uid()` plus `public.is_admin()`; anon returns false.
- `private.professional_provider_has_public_listing` is directly used by anon/authenticated SELECT policies for professional provider profiles and services. It composes the professional visibility helper and approved/active listing/category checks. Preserve its behavior for public catalogue reads.
- `private.is_professional_talent_publicly_visible` is called by the listing helper and checks provider eligibility, not caller identity. It returns a boolean about the supplied provider ID; assess whether the boolean lookup itself is an acceptable public disclosure before any privilege change.
- `private.is_talent_profile_publicly_visible` is used by anon and authenticated Talent profile SELECT policies. It checks whether the supplied Talent profile meets public visibility conditions; it is intentionally part of public profile discovery.
- `public.is_talent_publicly_visible` is used by anon/authenticated policies for Talent services, media and availability. `public.can_read_talent_media_object` is used by the Storage bucket SELECT policy and additionally checks object path ownership, moderation, owner and Admin access.
- `private.is_active_approved_professional_provider` currently has anon EXECUTE and checks only whether the supplied user is active and has an approved Talent profile. No direct policy dependency was found in the dependency map. This helper is a candidate for a narrow privilege review, but before revoking anon EXECUTE inspect all SQL callers, frontend RPC use, and whether the private schema is exposed.
- `private.has_merchant_business_access`, `private.has_merchant_business_invitation`, `private.is_merchant_admin`, `private.is_professional_talent_publicly_visible`, `private.is_talent_profile_publicly_visible`, and `private.professional_provider_has_public_listing` all have policy or function dependencies shown above. Their anon EXECUTE grants are not independently proof of a vulnerability because the first three return false without an authenticated identity, while the public-visibility helpers intentionally support anon SELECT policies.

The dependency query found no direct policy dependency for `private.is_active_approved_professional_provider`; it did find callers of several merchant helpers inside SECURITY DEFINER RPCs. This is a prioritized review lead, not permission to revoke grants. A safe grant change requires a forward migration created by Supabase CLI, inspection of all callers, and regression tests for anonymous Talent/profile/media/catalog access, authenticated provider self-access, merchant membership/owner flows, and Admin moderation.

No Production grants, policies, functions, or Data API settings were changed.
