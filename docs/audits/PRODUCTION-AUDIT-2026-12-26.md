# YUKU Production Audit — 26 December 2026

## Scope and safety boundary

Read-only audit of GitHub main, Supabase Production project `yukuproduction` (`sbqvltqzzcsqzijgumld`), Supabase Advisor, database catalog, cron execution history, current transaction rows, Storage policies/buckets, and deployed Edge Functions.

No booking, payment, refund, payout, customer account, Talent account, or financial ledger data was changed during the audit. Security hardening below was deployed only after CI passed and the corresponding PR was merged.

## Executive result

- Supabase project status: `ACTIVE_HEALTHY`, PostgreSQL 17.12.
- Supabase critical Security/Performance/Health Advisor findings: 0.
- Public base tables: 90; all 90 have RLS enabled.
- Public policies: 163.
- Non-internal triggers in public/private: 157.
- Functions in public/private: 278; SECURITY DEFINER: 255. These require function-by-function review; do not bulk revoke.
- Views in public/private: 0.
- Open GitHub PRs before the hardening work: 0. PR #1748 was subsequently created, passed its code/security/validation checks, merged, and deployed.
- GitHub Production build, TypeScript check, OTA publish, Android signed release and local migration replay passed in the latest recorded release checks.
- Supabase preview integration is disabled for this repository; its PR check reports skipped. No separate disposable staging project is provisioned.

## GitHub and release evidence

Baseline main before the hardening PR:
`29f1259b824a411a4bcd627a226ea54953dc3c98`

Security hardening PR:
https://github.com/yukusocialindonesia-cpu/YUKU-id/pull/1748

Merged commit:
`888a9132ab474cbd95dbc376998f7cc21332f798`

Changes:
- `account-management`: CORS restricted to approved YUKU, Capacitor and local development origins; internal bearer-token validation and Super Admin checks retained.
- `admin-management`: same origin restriction; gateway JWT verification and internal permission checks retained.
- `yuku-push`: webhook secret comparison changed from ordinary string inequality to fixed-length SHA-256 digest comparison.

Post-merge Production Edge Function verification:
| Function | Version | Status | JWT gateway |
|---|---:|---|---|
| account-management | 17 | ACTIVE | false; handler validates user token itself |
| admin-management | 6 | ACTIVE | true |
| yuku-push | 13 | ACTIVE | false; handler validates user token/webhook secret itself |

All three functions were re-fetched after deployment. CORS wildcard was absent from both management functions; restricted-origin checks were present. Constant-time digest helper was present in yuku-push.

## Database security and access

- All public base tables have RLS enabled.
- Chat Realtime policies scope access to booking participants.
- Sensitive KTP, payment evidence, payout evidence and Professional project evidence buckets are private.
- Moderation-only report fields are not directly writable by authenticated users; internal moderation notes are not included in customer-facing status notifications.
- Four anonymous-callable SECURITY DEFINER functions are known public catalog wrappers: `get_public_talent_reviews`, `is_professional_talent_publicly_visible`, `is_talent_profile_publicly_visible`, and `is_talent_publicly_visible`. They are intentional; do not revoke without reviewing dependent public discovery behavior.
- A total of 131 authenticated-callable SECURITY DEFINER functions were previously flagged. This is not proof of a vulnerability; each must be evaluated against its own authorization guard and intended RPC usage.
- Leaked Password Protection remains disabled by explicit deferral decision.

## Booking, finance and cron

Observed transaction sample:
- 3 Activity bookings: 2 cancelled by customer, 1 expired.
- 2 payments refunded; 2 refunds processed.
- Refund-adjusted Talent earnings and reversal records were consistent in the inspected sample.
- The inspected refunded transactions did not retain available-for-payout Talent earnings.
- This was a sample reconciliation, not a complete lifetime ledger audit.

Production configuration:
- `payment_checkout`: enabled.
- Manual QRIS: active.
- Affiliate: enabled, 10% of YUKU platform commission (not 10% of gross booking).
- Xendit is retired from new checkout; historical provider records remain for compatibility.

Cron execution history in the 24-hour window:
- `expire-stale-booking-reservations`: 288 succeeded.
- `professional-completion-overdue-router`: 288 succeeded.
- `professional-project-order-overdue-router`: 162 succeeded.
- `professional-stale-booking-reservations`: 85 succeeded.
- `release-escrow-completed-bookings`: 1,440 succeeded.

## Professional lifecycle — limitation

Required project-order, payment-proof, deliverable, customer acceptance, admin dispute/refund, and payout RPC/table structures exist. However, Production currently has no Professional project-order, project payment or Professional earning transaction rows. Therefore a full live Professional customer-to-provider payout E2E is **not verified**. Do not create fake financial transactions in Production.

## Remaining actions

1. Provision a separate staging environment for Professional end-to-end tests. Supabase preview branches are disabled. Creating a paid branch/project requires cost visibility and explicit user approval.
2. Run safe test-account checks for Admin invitation/account management and controlled push notification delivery after the Edge Function deployment.
3. Complete browser/device QA across Customer, Talent, Professional, Admin and Super Admin roles on Android, mobile web and desktop.
4. Continue OTA metadata retention review. Existing cleanup logic handles old objects but does not itself remove metadata registry rows; do not bulk-delete without an approved retention rule.
5. Keep leaked-password protection deferred until the user authorizes enabling and tests it.

## Explicitly not changed

No Production schema/migration, role, customer/Talent account, booking, payment, refund, payout, commission, referral, escrow balance, QRIS settings, feature flag, or Storage object was changed by this audit.


## Migration-history reconciliation finding

A follow-up exact-version comparison found a discrepancy that must not be described as fully aligned:

- Repository: 567 SQL migration files, of which 530 use 14-digit timestamp versions.
- Production `supabase_migrations.schema_migrations`: 488 recorded versions.
- 48 timestamped repository files do not have an exact version entry in Production history.
- This does **not** mean all 48 changes are missing from the live schema. Several files are documented compatibility/no-op duplicates, and read-only checks confirmed that many corresponding schema effects are already present in Production (including Professional profile review history, quote workflow RPCs, public catalog policies, activity-note/refund fields, booking-chat storage, and the newer foreign-key indexes).
- The canonical three CHECK constraints from `20261224170000_validate_existing_professional_and_talent_constraints.sql` are already validated in Production even though that exact migration version is absent.
- Production has four additional `professional_talent_services` CHECK constraints marked `NOT VALID`. These are explicitly described in the canonical migration as manually created Production-only constraints requiring separate migration-history reconciliation. The single existing service row passed all four predicates in the read-only check. They were deliberately **not** validated or altered in this audit.
- No automatic replay, migration-history table edit, or bulk migration repair was performed. Replaying 48 files without mapping each to its actual live effect could recreate/drop policies or replace security/finance functions.

Required follow-up: build a per-file reconciliation map (applied effect / superseded duplicate / intentionally deferred / genuinely missing), then add a reviewed canonical migration for any remaining schema differences. Do not insert rows directly into Supabase's internal migration history table. A separate disposable database is needed for clean-chain replay; GitHub Supabase Preview is currently disabled and no separate staging project exists.
