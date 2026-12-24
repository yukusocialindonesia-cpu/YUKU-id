# Professional booking mainline integration

Status: active code integration branch based on current `main`. The implemented UI reads existing Professional booking snapshots only; no Production schema, payment, escrow, refund, or payout behavior is changed.

## Why the two existing feature branches cannot be merged directly

- PR #1602 and PR #1575 are both divergent from `main` and modify overlapping files.
- Confirmed shared paths include:
  - `.github/workflows/supabase-local-migration-validation.yml`
  - `docs/PROFESSIONAL-SERVICE-PRICING-BOOKING-CONTRACT.md`
  - `docs/PROFESSIONAL-SERVICES-BOOKING-COMPATIBILITY.md`
  - `src/pages/AdminProfessionalServicesPage.tsx`
  - `src/pages/BookingHistoryPage.tsx`
  - `src/pages/ProfessionalProviderDashboardPage.tsx`
- Fresh inspection of current `main` confirms that `BookingHistoryPage.tsx` already contains customer quote loading/acceptance/withdrawal, and `ProfessionalProviderDashboardPage.tsx` already contains provider quote negotiation. Do not re-import those baseline features from PR #1575; retain and regression-test them.
- PR #1602 adds the newer project-order/history/chat and finance/completion/deliverable/payout surfaces. Integrate only what is genuinely missing from current `main`, preserving its existing quote behavior and its existing Activity history/payment/refund UI. The Customer quote acceptance handler was hardened on this integration branch: RPC failures and stale/expired responses now use a guarded error path, and `quoteActionId` is always cleared in `finally`.
- In `AdminProfessionalServicesPage.tsx`, both branches extend structured pricing/scope fields; reconcile selected columns and UI fields against the exact migrations.
- Both branches extend the same migration-validation workflow with different SQL contracts. Preserve all valid tests and run them against a clean local Supabase replay.

## Mainline baseline verified 2026-12-24

- `src/pages/BookingHistoryPage.tsx` on current `main` already has `CustomerQuoteRequest`, quote state, quote acceptance and withdrawal handlers. The acceptance handler still needs defensive `try/catch/finally` hardening so loading state is always released after an exception.
- `src/pages/ProfessionalProviderDashboardPage.tsx` on current `main` already loads quote requests and supports quote offers/declines. This portion of PR #1575 is therefore not missing from main.
- `src/lib/professionalServicePricing.ts` on current `main` already defines all four pricing units: per hour, session, day and project.
- Consequently, the integration is narrower than the two old PRs suggest: preserve the existing quote and pricing foundation, then reconcile the additive project-order and provider finance lifecycle from PR #1602 against current main and Production.

## Required integration order

1. Rebase the integration work on current `main`; never force-update `main`.
2. Reconcile schema/migration history against Production before selecting migrations. Do not apply either branch's migration batch directly to Production.
3. Integrate shared UI files by behavior, preserving quote flows and the newer project/finance flows without hiding legacy Activity history.
4. Keep Professional checkout, payment capture, escrow release and payout fail-closed until every server-side consumer is provider-kind aware.
5. Make payout identity independent of legacy `talent_id`; verify immutable provider identity snapshots, allocation ownership and every Admin/Finance/notification/cleanup consumer.
6. Replay all migrations from zero in disposable Supabase; run SQL/RLS/idempotency/concurrency contracts.
7. Run web TypeScript/build, Android build, Activity booking/payment/refund/escrow/payout regressions, then staging E2E for direct bookings and project handoff/dispute/refund.
8. Release incrementally only after all checks pass and Production schema is reconciled.

## Product invariants

- Customer actions: **Pesan Sekarang** for known prices; **Minta Penawaran** for custom/project prices.
- Professional fee allocation is internal only: 20% YUKU / 80% provider, calculated server-side and frozen at booking.
- Provider requests completion; Customer confirms. After 24 hours without response, funds remain held and the case routes to Admin/Support. No automatic completion or payout.
- Project work stays quote-only until deliverable, included revisions, acceptance, timeout, dispute and refund lifecycle is complete and tested.
- Existing Activity booking and financial behavior must remain unchanged.

## Current Production blockers verified 2026-12-24

- Professional project-order tables are absent.
- Payout beneficiary columns for Professional providers are absent.
- `payout_requests.talent_id` remains NOT NULL.
- Existing project-order overdue router is absent.
- The separate completion-overdue router is present.

This branch now includes the narrow read-only booking-history integration above. It does not claim that the full Professional transaction lifecycle, staging tests or release are complete.
