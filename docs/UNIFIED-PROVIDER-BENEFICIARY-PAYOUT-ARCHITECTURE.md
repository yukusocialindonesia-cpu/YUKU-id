# Unified Provider Beneficiary and Payout Architecture Decision

Date: 2026-12-23
Status: Proposed implementation contract; not deployed.
Scope: Professional-service earnings and payout while preserving the existing Talent payout lifecycle.

## Decision

Use a **professional earnings subledger with shared payout orchestration** (the audited option B), not a second wallet and not a fabricated Talent profile.

- Keep `talent_earnings` and `talent_affiliate_earnings` as the legacy Talent sources.
- Add a professional-provider earnings source keyed by `professional_provider_profiles.user_id` and `bookings.id`.
- Keep one `payout_requests` workflow, one manual bank-transfer Admin process, one allocation table, and one reconciliation/reporting surface.
- Every payout request has an explicit beneficiary kind and beneficiary user ID. The legacy `talent_id` remains populated for existing Talent requests only; it must not be populated with a professional provider auth UUID.
- A payout request snapshots the selected, verified bank destination. Later edits to a provider's bank destination must not alter an existing request.
- Existing Talent and affiliate allocation order and behavior remain unchanged.


## Required immutable booking beneficiary identity (implementation invariant)

The unified booking row must carry `professional_provider_user_id_snapshot UUID` referencing `professional_provider_profiles(user_id)`. It is not enough to store `professional_talent_service_id` and later look up the listing owner: listing ownership or approval can change after the booking was created.

The trusted professional booking RPC must lock the exact listing row, revalidate that the listing is active/approved and its provider account/profile is eligible, copy `provider_id` into this snapshot, and calculate the price/20-80 split server-side. A database invariant must ensure the snapshot corresponds to the selected listing at booking creation. The snapshot must be immutable to clients and included in the booking snapshot contract tests. The professional earning row's provider FK must be checked against this frozen booking snapshot, not against the listing's current owner.

This column and its FK/guard/test are currently missing from the inspected PR foundation and current main discriminator migration. Do not connect settlement or payout until they exist and are verified.

## Required data contract

### Professional earning source

One row per eligible professional booking, created idempotently when the existing payment aggregate reaches the audited held/settled state and the professional service is eligible for release.

Required fields:
- immutable booking FK and provider user FK;
- gross provider share in integer IDR;
- allocated payout amount and paid-out amount;
- status and availability timestamp;
- created/updated timestamps and audit metadata.

Constraints:
- unique booking ID;
- non-negative amounts;
- allocated + paid out cannot exceed the earning amount;
- provider identity must match the booking's frozen provider identity;
- no referral reward is generated for professional bookings until Finance explicitly approves a separate policy.

### Payout beneficiary

Use an explicit enum/check domain with exactly:
- `talent`
- `professional_provider`

Store `beneficiary_user_id` as the authenticated account identity. For Talent requests, preserve and cross-check the legacy Talent profile ID. For professional requests, resolve the account through `professional_provider_profiles.user_id`.

### Verified payout destination

Use a provider-owned payout destination record, not fields on the public professional profile. It must include:
- owner user ID and beneficiary kind;
- bank name and account number protected by the project's approved sensitive-data controls;
- account holder name;
- verification status, verification actor/time and evidence/reference;
- active/disabled timestamps.

Only verified active destinations may be selected. Snapshot destination values on payout request creation. Do not expose full account numbers to public profile, other providers, or general Admin roles. Finance-only access and audited reveal/update operations are required.

### Payout allocation source

Extend allocation to support exactly one of:
- `talent_earning_id`
- `affiliate_earning_id`
- `professional_provider_earning_id`

Add the corresponding FK and a strict exactly-one-source check. Retain positive allocated amount and unique allocation constraints appropriate to each source. Reservation, release, and settlement must update the source ledger in the same database transaction.

## RPC and trigger behavior

1. Separate authenticated request entry points may be used for Talent and professional providers, but both call one private beneficiary-aware allocator.
2. Professional request authorization requires active account, eligible/approved provider profile, any required identity/age checks, a verified active payout destination owned by the caller, minimum amount policy, and a non-null idempotency key.
3. Lock the beneficiary and eligible earning rows in a deterministic order before calculating available balance.
4. Allocate oldest available earnings first. Fail atomically if the full requested amount cannot be reserved.
5. Existing payout status transitions remain Finance-only and audited. Rejection/failure releases all reservations; confirmed bank transfer settles all allocations; disputed/held earnings cannot be reserved or settled.
6. Notifications and RLS resolve ownership by beneficiary kind + beneficiary user ID. Finance retains audited cross-beneficiary access.
7. The payout provider remains `manual`; no Xendit payout path is introduced.
8. Reconciliation must report payout request, beneficiary, destination snapshot, each earning allocation, transfer reference, settlement, and any released reservation.

## Booking/settlement integration

- Professional gross, YUKU fee (20%), provider share (80%), currency and fee-policy version are calculated server-side in integer rupiah and frozen at booking creation.
- Enforce gross = fee + provider share.
- Professional settlement creates a professional earning, never a `talent_earnings` row.
- Activity settlement continues creating Talent earnings and its existing referral reward exactly as before.
- Do not change `create_booking()` or existing activity calculation semantics without regression tests.
- Project services remain quote-first and checkout-disabled until acceptance, dispute, cancellation and partial-refund rules are fully implemented.

## Migration and rollout sequence

1. Add provider payout destination, professional earning source, beneficiary fields and allocation source in additive migrations. Do not change existing NOT NULL or legacy payout contracts in this step.
2. Add private beneficiary-aware balance, reservation, release and settlement functions with strict grants.
3. Add new professional payout RPC and update the Finance transition/notification/RLS paths to resolve beneficiary kind. Keep legacy Talent RPC as a compatibility wrapper.
4. Implement professional booking creation and booking-kind-aware payment settlement, refunds, disputes and completion. Preserve activity branches.
5. Update customer/provider/Admin/Finance consumers and exports.
6. Add disposable local tests for migration replay, historical Talent fixtures, provider ownership, bank destination ownership, role matrix, concurrent/idempotent requests, insufficient funds, exact allocation, rejection release, failure release, dispute hold, confirmed settlement, and reconciliation.
7. Run full activity regression and end-to-end professional direct-booking tests. Keep project checkout disabled until its separate lifecycle tests pass.
8. Deploy only after review and tests; enable professional checkout behind a server-side feature flag after verifying Production schema and rollback plan.

## Explicit non-goals / safety

- No Production SQL or data mutation is authorized by this document.
- No professional checkout, payment, escrow release, refund or payout is enabled by this design decision alone.
- No professional provider auth UUID is written into `bookings.talent_id`.
- No fake Talent profile, duplicate wallet, or second payment provider is introduced.
- No Android or mobile-web UI changes are part of the database foundation.
- Do not claim payout verification until a bank-account ownership verification process is implemented and tested.

## Approved professional completion gate (Product decision, 2026-12-23)

Professional provider earnings remain held until the customer explicitly confirms that the booked service was completed. A provider completion submission is only a request for customer confirmation, not an escrow-release event. No timer, scheduled end, provider-only action, or customer silence may auto-release funds. Active disputes and refund holds block release. The confirmation actor/time and completion evidence must be auditable, and the release operation must be idempotent. This rule applies to direct hourly/session/day services; project checkout remains disabled until its separate acceptance/revision/dispute lifecycle is implemented. Existing Talent/activity completion and payout behavior must remain unchanged.


## Additional cross-row beneficiary integrity gate (required before allocator work)

Independent foreign keys are not sufficient to prove that money belongs to the same person across the booking, earning, payout request, and allocation rows. The current proposed foundation has separate FKs for the earning's provider and booking, and a separate FK from allocation to the earning. Those constraints can all pass while the identities disagree.

Required database-enforced invariants:

1. **Booking → listing → provider snapshot:** the booking's immutable `professional_provider_user_id_snapshot` must equal the provider owning the selected professional listing at trusted booking creation. The trusted RPC must lock and validate the listing/profile, and a database constraint/trigger must reject mismatched snapshots. Later listing ownership changes must not rewrite historical booking identity.
2. **Booking → earning:** an earning may be inserted only when its provider equals the booking's frozen provider snapshot and the booking kind is `professional_service`. Enforce this with a composite FK backed by a matching unique key where practical, or a narrowly scoped SECURITY DEFINER creation function plus a database trigger that checks the same invariant under row lock. Keep the unique booking earning key for idempotency.
3. **Payout request → allocation → earning:** a professional allocation may reference only a `professional_provider` payout request whose `beneficiary_user_id` equals the referenced earning's `professional_provider_user_id`. Enforce at the database boundary (composite FK with explicit beneficiary columns on the allocation, or a trigger/private allocator with locked parent rows); do not rely on frontend filtering or separate FKs alone.
4. **No cross-kind allocation:** a Talent payout cannot allocate a professional earning; a professional payout cannot allocate Talent or affiliate earnings. The exactly-one-source CHECK only guarantees one source column is populated; it does not guarantee the source belongs to the payout beneficiary. Add contract tests for all cross-kind and cross-provider mismatch cases.
5. **Concurrent mutation safety:** allocation and status transitions must lock the payout request and earning rows in deterministic order, re-check beneficiary identity and dispute/refund holds inside the same transaction, and remain idempotent under retries. Account deletion must not cascade-delete provider earnings, payout allocations, payout requests, or audit evidence.

Release-blocking tests must attempt: provider A booking with provider B earning; provider A payout request allocating provider B earning; Talent payout allocating professional earning; professional payout allocating Talent/affiliate earning; and simultaneous allocation of the same earning by two payout requests. Every invalid case must fail atomically without changing any balance or reservation.

Until these invariants and tests are present, the professional earnings table and third allocation FK are only structural placeholders. They must not be connected to payment settlement, escrow release, or Finance payout.
