# YUKU Production Database Audit — 2026-12-24

## Scope and method

Read-only inspection of the only Supabase project currently connected to this account:

- Project: `yukuproduction`
- Ref: `sbqvltqzzcsqzijgumld`
- Region: `ap-southeast-1`
- PostgreSQL: `17.12`
- Status: `ACTIVE_HEALTHY`

Inspected catalog metadata, table/RLS/policy/grant definitions, function security flags and selected function bodies, triggers, constraints, indexes, migrations, Storage buckets/policies/objects, cron jobs, extensions, Edge Function configuration/source, and aggregate transaction/account integrity. No Production writes, deletes, privilege changes, or migration applications were performed.

This is a point-in-time audit, not a penetration test or a manual line-by-line review of every stored function.

## Inventory

- One Supabase project/database is connected.
- 78 tables in `public`; all have RLS enabled.
- 321 application migrations recorded; Auth has 85 internal migration records; Storage has 84.
- 196 `SECURITY DEFINER` functions in `public`.
- 155 non-internal triggers; none disabled, replica-only, or always-enabled.
- 3 active scheduled jobs:
  - escrow release every minute;
  - stale Activity booking expiry every 5 minutes;
  - overdue Professional completion routing every 5 minutes.
- 9 installed extensions.
- 4 active Edge Functions.
- 12 Storage buckets.

## Constraint validation

- Public tables have primary keys; no public/private application table without a primary key was found.
- No duplicate public indexes were found.
- Three CHECK constraints are marked `NOT VALID`: two Professional booking snapshot guards on `bookings`, and the minimum custom Talent service rate guard.
- A read-only scan found zero current rows violating any of those three checks.
- These constraints still protect new/updated rows, but historical rows have not been certified by PostgreSQL. Consider validating them in a separate tested migration after confirming compatibility; no Production DDL was run.

## Findings — good

- No `public` table without RLS.
- No `public` RLS-enabled table with no policy and a client-role table grant.
- No public table without RLS that is also granted to `anon` or `authenticated`.
- No invalid/not-ready public indexes.
- No unindexed foreign keys found in `public`.
- No exposed public views found without `security_invoker` (no public views were returned by the check).
- Auth users and public users match exactly (8 each); no orphaned user, Customer profile, Talent profile, or identity rows.
- No active bookings at audit time. Three Activity bookings were expired/cancelled; two payment rows were refunded.
- No orphaned payment/refund/booking-status-history rows.
- No duplicate payment or commission rows per booking found.
- Professional booking creation and payment lifecycle fail-closed triggers remain enabled; no Professional bookings or earnings exist yet.
- All active OTA release records (two) have matching Storage objects.

## Findings requiring action or review

### 1. Function execution surface

- 196 public `SECURITY DEFINER` functions exist.
- 103 are executable by `authenticated`; this is not automatically a vulnerability. These are RPCs and trigger-support functions, and access must be checked in each function body.
- Only two are executable by `anon`: `can_read_talent_media_object` and `is_talent_publicly_visible`. Their inspected bodies are read-only visibility checks; the media helper returns only a boolean and checks approved media, owner, or Talent Admin access.
- The two functions among the inspected authenticated-callable set that do not contain a direct `auth.uid()` expression are `get_admin_dashboard_overview` (it checks `is_super_admin()`) and the public Talent visibility helper. The latter is intended for public catalogue visibility.
- Three public SECURITY DEFINER functions do not use an empty search path: one event-trigger function pinned to `pg_catalog`, and two trigger functions pinned to `public`. None is directly executable by client roles. Review/qualify their object references before changing them.
- Do not blanket-revoke EXECUTE: doing so can break legitimate customer, Talent, Admin, Finance, and trigger workflows.

### 2. Default privileges for future public tables

- Existing table grants inspected do not give `anon` or `authenticated` TRUNCATE, REFERENCES, or TRIGGER privileges.
- However, the schema-specific default ACL for objects created by `supabase_admin` grants broad table privileges to both client roles, including TRUNCATE, REFERENCES, TRIGGER, and MAINTAIN.
- This is a future-object hardening item, not evidence that current client roles can truncate existing application tables. Review the platform/migration ownership model and tighten default privileges in a tested migration before changing Production.

### 3. Auth setting

- Supabase Advisor reports leaked-password protection is disabled.
- Enable it in the Auth password-security settings after confirming the desired signup/password UX.

### 4. RLS policy consolidation

- Advisor reported one multiple-permissive-policy issue on `professional_talent_services`.
- Branch migration `20261224990000_consolidate_professional_talent_service_select_policy.sql` consolidates public, owner, and Admin SELECT paths into one policy.
- Production has not received this migration.
- Its security contract initially expected the old policy name; the test was updated to assert the consolidated policy and all three access paths. Re-run CI before considering release.

### 5. Tables with RLS but no policies

- Advisor reports 16 such tables across `public` and `private`.
- The inspected application tables have no `anon`/`authenticated` table grants and are service-role/server-side tables. This is intentional fail-closed access, not a reason to add broad policies.
- Keep them closed unless a concrete client workflow requires a narrowly scoped policy.

### 6. Unused-index advisory

- Advisor reports 53 indexes with zero recorded scans.
- Usage counters can reset and several indexes support infrequent finance, audit, or future workflows. Do not drop these based on the advisory alone. Review query plans and a representative usage window first.

### 7. OTA release history

- `yuku_ota_releases` contains 3,590 rows: 2 active and 3,588 inactive.
- Both active releases have valid objects:
  - `yuku.app` / `shared` / `2.0.51396926619`
  - `yuku.app.preview` / `shared` / `2.1.13`
- 3,179 inactive historical release rows point to objects that are no longer in Storage. No active release is missing its object, and no OTA Storage object was unreferenced by release metadata.
- Preserve release history; do not bulk-delete these rows. Review retention policy and Storage cost separately.

### 8. Financial snapshot

- Two commission rows differ from their booking snapshots only because the corresponding bookings are expired/cancelled and the commission/talent-share ledger amounts are zero. This is consistent with no commission being earned on unpaid/void bookings; it is not treated as a confirmed financial defect.
- No commission row was missing for a settled/released/disputed Activity payment in the snapshot.
- Professional earnings arithmetic checks returned no mismatch. The Professional transaction lifecycle is still intentionally fail-closed and not production-enabled.

### 9. Legacy tables

- `profiles`, `products`, and `orders` currently contain zero rows.
- `orders` has two database constraints and is referenced by account-management code. Do not drop it.
- Do not drop `profiles` or `products` until full dependency, migration, and client compatibility review is complete.

## Storage and Edge Functions

- Private buckets include KTP documents, QRIS proofs, bank-transfer proofs, Talent media, Professional documents, and booking chat attachments.
- Public buckets include the public site assets/catalogue assets and OTA bundles. Bucket public/private flags and object policies were inspected.
- KTP and payment evidence buckets are private.
- Edge Functions with `verify_jwt=false` were inspected for application-level controls:
  - `account-management` validates the bearer token with `auth.getUser`, active account, and Super Admin access.
  - `yuku-push` validates user sessions for device actions and a separate webhook secret for send actions.
  - `yuku-ota-check` is a public version-check endpoint that returns active release metadata.
  - `admin-management` has platform JWT verification and additionally checks the user and Super Admin access.
- Continue to keep service-role keys server-side only.

## Storage capacity and OTA retention

The PostgreSQL database is approximately 37 MB; the storage footprint is the material capacity concern:

- `yuku-ota`: 411 objects, approximately 1,198 MB (about 1.2 GB).
- `branding`: 35 objects, approximately 49 MB.
- `ktp-documents`: 8 objects, approximately 8.9 MB.
- Other buckets are comparatively small.
- Two active OTA releases have valid files (about 5.5 MB combined).
- 409 inactive OTA files account for approximately 1,140 MB.
- A read-only retention calculation for `yuku.app` indicates 394 existing object candidates (about 1,152 MB) if retaining the active release and the five newest inactive shared-track releases. This is a calculated candidate set, not a completed dry run or deletion.
- There are 63,058 cron run records, all successful in the inspected period; `cron.job_run_details` accounts for approximately 11 MB of PostgreSQL storage.

The existing OTA cleanup script previously derived deletion paths from release-history rows alone. Since many historical rows already point to missing Storage objects, the cleanup could try to remove nonexistent paths and fail its own count check. The script was hardened on the branch to enumerate actual Storage objects first, only consider existing objects that are also referenced by the release registry, protect active and five newest inactive shared releases, re-read state before deletion, and preserve unreferenced objects for manual review.

The manual workflow is deliberately dry-run by default. No OTA object, release metadata, or cron history was deleted during this audit. Run and review the dry-run artifact before any deletion; keep the active package and five rollback packages. The `yuku.app.preview` track is excluded from this cleanup.

## Release and cleanup boundary

No Production schema, RLS, grants, Auth settings, Storage objects, or transaction data were changed during this audit. The branch migration is not applied to Production. Do not merge or apply it until its full migration/contract/runtime checks pass and the Activity booking/payment regression suite remains green.

Recommended order:
1. Finish CI for the consolidated RLS migration and Professional provider booking-history tests.
2. Review all authenticated-callable SECURITY DEFINER RPC bodies by permission class; do not bulk revoke.
3. Plan a tested default-privilege hardening migration.
4. Enable leaked-password protection after UX confirmation.
5. Define OTA metadata/object retention without deleting release history.
6. Reassess unused indexes only after representative usage data and query-plan review.


### 10. Storage consumption and scheduled jobs

- PostgreSQL database size at the snapshot: approximately 37 MB.
- Storage object metadata totals approximately 1.26 GB across 469 objects:
  - `yuku-ota`: approximately 1,198 MB across 411 objects.
  - `branding`: approximately 49 MB across 35 objects.
  - `ktp-documents`: approximately 8.9 MB across 8 objects.
  - Other buckets are each below approximately 2.5 MB.
- The largest individual OTA bundles are approximately 4.6–4.9 MB each.
- Cron history contains 63,058 runs from 2026-11-17 through 2026-12-24; all 63,058 are recorded as succeeded, with zero failed runs in the retained history.
- Two tables showed modest dead-tuple estimates: `yuku_ota_releases` (245 dead / 3,590 estimated live) and `storage.objects` (106 dead / 469 estimated live). Both had recent autovacuum timestamps. No manual VACUUM or object deletion was performed.
- The 37 MB figure is PostgreSQL database size; Storage object bytes are separate and must not be added to database size as if they were the same quota metric.
