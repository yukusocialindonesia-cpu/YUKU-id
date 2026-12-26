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
