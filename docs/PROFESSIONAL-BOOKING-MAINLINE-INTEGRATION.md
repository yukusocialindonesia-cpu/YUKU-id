# Professional booking mainline integration

Status: integration workspace only. This branch is intentionally based on current `main`; no production behavior is changed by this document.

## Why the two existing feature branches cannot be merged directly

- PR #1602 and PR #1575 are both divergent from `main` and modify overlapping files.
- Confirmed shared paths include:
  - `.github/workflows/supabase-local-migration-validation.yml`
  - `docs/PROFESSIONAL-SERVICE-PRICING-BOOKING-CONTRACT.md`
  - `docs/PROFESSIONAL-SERVICES-BOOKING-COMPATIBILITY.md`
  - `src/pages/AdminProfessionalServicesPage.tsx`
  - `src/pages/BookingHistoryPage.tsx`
  - `src/pages/ProfessionalProviderDashboardPage.tsx`
- In `BookingHistoryPage.tsx`, PR #1575 adds quote loading/acceptance while PR #1602 adds robust acceptance handling and the project-order/history UI. These behaviors must be combined, not choose-one.
- In `ProfessionalProviderDashboardPage.tsx`, PR #1575 adds quote negotiation while PR #1602 adds finance, completion, deliverable, payout, project-order and chat state. The final page must preserve both sets while safely handling missing Production tables.
- In `AdminProfessionalServicesPage.tsx`, both branches extend structured pricing/scope fields; reconcile selected columns and UI fields against the exact migrations.
- Both branches extend the same migration-validation workflow with different SQL contracts. Preserve all valid tests and run them against a clean local Supabase replay.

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

This document records the safe integration path; it does not claim that code integration, staging tests or release are complete.
