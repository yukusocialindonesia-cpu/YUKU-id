# Professional Provider Payout — Shared Ledger Contract

Status: implementation contract / review gate. This document does not enable professional checkout or payout and does not change Production.

## Production facts verified 2026-12-23

The live schema and function definitions were inspected read-only.

- `payout_requests.talent_id` is NOT NULL and is the payout owner identity.
- The column references the legacy Talent identity model. The payout request and dashboard are Talent-oriented.
- `payout_earnings_allocations` can reference exactly one of `talent_earning_id` or `affiliate_earning_id`; it has no professional-provider earning reference.
- `talent_earnings` is keyed to `talent_id` and `booking_id`.
- `validate_payout_request_before_insert()` locks Talent profile and Talent/Affiliate earnings, then calculates only those two available balances.
- `allocate_payout_earnings_after_insert()` allocates only Talent and Affiliate earnings.
- `handle_payout_status_update()` releases or settles only Talent and Affiliate allocations.
- `guard_payout_completion_during_dispute()` checks booking disputes through those two allocation sources.
- `request_talent_payout()` derives identity from `auth.uid()`, checks active/verified/approved Talent eligibility, and snapshots bank destination details.
- `admin_process_payout()` is Finance-permission scoped, row-locks the request, requires a transfer reference before completion, and writes an audit event.
- Production currently has no bank-destination or payout-verification fields on `professional_provider_profiles`.
- Direct authenticated INSERT on `payout_requests` is currently blocked: the only listed owner/admin policy is SELECT, and authenticated column privileges are SELECT-only. Keep the secure RPC-only request path intact.

## Non-negotiable compatibility rules

1. Existing Talent and Affiliate payout rows, IDs, allocations, statuses, and history remain valid without backfill or reinterpretation.
2. Do not make `payout_requests.talent_id` nullable until every legacy consumer, constraint, trigger, RLS policy, and report has a tested replacement.
3. Do not insert a professional provider into `talent_profiles` as a fake Talent.
4. Do not route professional earnings into `talent_earnings` with synthetic Talent IDs.
5. Do not create a second wallet or a separate payout request state machine.
6. Preserve the current Finance-only Admin transition, provider reference uniqueness, idempotency, minimum payout policy unless Product/Finance explicitly changes it, and dispute fail-closed behavior.
7. Do not expose bank account data through public provider profile reads or broad Support/Admin roles.

## Required shared model

The final design should keep one payout request aggregate and one Admin processing state machine, while making the beneficiary and earning source explicit.

### Payout request beneficiary

Introduce an explicit beneficiary discriminator (for example `beneficiary_kind`) and a beneficiary identity that is validated against the corresponding profile. Legacy rows must be represented as Talent without changing their existing `talent_id`.

The migration must define and enforce exactly one beneficiary identity for each new payout request. Do not choose column nullability or drop the existing FK until all dependent code and policies have been migrated.

### Provider payout destination

Create a private payout-destination record for professional providers, separate from the public provider profile. It must include:
- provider user identity, unique ownership and timestamps;
- bank name, account number and account-holder name snapshots/fields;
- verification state, reviewer, review timestamp and audit trail;
- owner read/update policy that cannot approve its own destination;
- Finance-only review and narrowly scoped access;
- no public SELECT, no inclusion in public profile JSON, and no logging of raw account details.

Product/Finance must confirm the exact KYC/beneficiary verification evidence and approval policy before the destination can be considered payable. A syntactically valid bank account is not proof of ownership.

### Professional earnings source

Create a professional earning ledger keyed to the professional provider user identity and the canonical booking ID. It must contain immutable integer-rupiah gross/fee/net snapshots, escrow/availability/dispute state, and allocated/paid-out counters. It must not reuse `talent_earnings` or the affiliate ledger.

The earning is created only from a settled shared booking and server-calculated financial snapshots. It becomes available only after the professional service's authoritative completion/acceptance event and escrow release. Project deliverable acceptance must not be inferred from due date or upload alone.

### Allocation source

Extend `payout_earnings_allocations` with a nullable professional earning reference. Add a constraint requiring exactly one of:
- `talent_earning_id`
- `affiliate_earning_id`
- professional earning reference

Preserve existing rows and the existing two-source allocation semantics. Every allocation must be owned by the same beneficiary as its payout request; enforce this in a database trigger/function, not the client.

## Atomic lifecycle requirements

All steps below must run transactionally and be idempotent.

1. Provider payout RPC derives provider identity from `auth.uid()`; it accepts no beneficiary ID from the client.
2. Verify active account, approved professional provider profile, required identity/KYC verification, and Finance-approved payout destination.
3. Lock the provider beneficiary and eligible professional earning rows in deterministic order.
4. Calculate available balance from professional earnings only for a professional beneficiary. Do not mix Talent or Affiliate balances into a provider payout.
5. Insert the shared payout request with immutable bank destination snapshot and idempotency key.
6. Allocate the requested amount across eligible professional earnings; rollback the entire request if allocation does not cover it.
7. On rejection/failure, release each reserved allocation exactly once.
8. On Finance-confirmed completion, move reserved amounts to paid-out exactly once and require a unique non-empty transfer reference.
9. Before completion, lock/recheck every source booking and earning. Any active dispute, refund hold, or unreleased escrow blocks payout.
10. Audit every Finance transition and never expose bank details beyond the minimum authorized view.

## Existing functions that must be made source-aware

No function may be changed in isolation. The implementation PR must update and test all of:
- `validate_payout_request_before_insert()`
- `allocate_payout_earnings_after_insert()`
- `handle_payout_status_update()`
- `guard_payout_completion_during_dispute()`
- `request_talent_payout()` (retain its current signature/behavior for Talent) and a dedicated provider RPC
- `admin_process_payout()`
- payout RLS policies, table/column grants, owner/admin read paths
- payout notifications, Finance views/reports, provider dashboard balance/history
- booking refund/reversal and dispute propagation into the professional earning ledger

Prefer a small shared internal helper for allocation settlement/release, but keep the Talent behavior regression-tested. Do not overload the Talent RPC with a client-supplied beneficiary kind.

## Required database constraints

- One payout request belongs to exactly one beneficiary.
- One allocation references exactly one earning source.
- Allocation source owner must match payout beneficiary.
- Sum of reserved + paid allocations for an earning never exceeds its net available amount.
- Payout request amount equals the sum of its allocations.
- Idempotency key is unique and retries must match beneficiary, amount, and destination snapshot exactly.
- Provider transfer reference remains globally unique when non-null.
- A disputed or escrow-held booking cannot be paid out.
- Rejection/failure releases reservations once; completion settles them once.
- Bank destination snapshot cannot be silently changed after payout request creation.

## Required test matrix before Production

### Compatibility: existing Talent/Affiliate
- Talent payout exact retry and mismatched retry.
- Partial payout and remaining balance.
- Combined Talent + Affiliate allocation order unchanged.
- Concurrent payout requests cannot overdraw.
- Rejected/failed payout releases reservations exactly once.
- Completed payout settles reservations exactly once.
- Dispute racing with request, processing, rejection, and completion.
- Existing Finance permission and transfer-reference checks unchanged.

### Professional provider
- Customer, unapproved provider, suspended provider, unverified provider, and provider without Finance-approved destination are rejected.
- Provider cannot submit another provider's identity.
- Provider cannot allocate Talent or Affiliate earnings.
- Talent cannot allocate professional earnings.
- Cross-beneficiary allocation is rejected by database constraint/trigger.
- Partial provider payout preserves remainder.
- Concurrent requests serialize without overdraw.
- Refund, cancellation, dispute, and escrow hold block or reverse availability correctly.
- Duplicate idempotency retry returns the same request; changed payload fails.
- Duplicate transfer reference cannot complete another payout.
- Bank destination changes after request do not alter the request snapshot.
- Public and non-Finance roles cannot read bank account details.

### Migration and rollout
- Replay the full migration chain from an empty Supabase database.
- Apply to a Production-shaped staging clone with legacy payout rows.
- Assert every legacy payout request and allocation is byte-for-byte unchanged in identity/status/amount/source.
- Run RLS and GRANT tests for anon, authenticated Talent, authenticated Provider, Support Admin, Finance Admin, Super Admin, and service role.
- Reconcile payout request totals against allocations and source ledger counters.
- Keep professional checkout and payout disabled until all tests and operational review pass.

## Explicitly out of scope until approved

The following product decisions must not be invented in SQL:
- Provider KYC/beneficiary evidence and approval requirements.
- Whether provider payout minimum and transfer fee match Talent policy.
- Provider tax withholding and any statutory deductions.
- Whether provider payouts have a separate schedule or hold period.
- The exact provider completion/acceptance timeout and project dispute window.

## Release decision

This contract is not authorization to enable professional payout. The implementation must be delivered as a separate reviewed migration/code PR, tested against the complete legacy payout regression matrix, and only then considered for Production. Professional checkout remains fail-closed until booking, escrow, refund, dispute, and payout lifecycle gates all pass.
