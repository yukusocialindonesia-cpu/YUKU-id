# YUKU Account Registration Foundation — Proposal

Status: **Proposal only; not applied to any database**  
Production project reviewed: `sbqvltqzzcsqzijgumld`  
Related onboarding PR: #1592

## 1. Decision

Separate **why a person registered** from **what the person is authorized to do**.

These are different concepts and must not be stored in one mutually exclusive role:

| Product identity / registration path | Internal access model |
|---|---|
| Pelanggan | Customer profile/capability |
| Talent Aktivitas | Talent profile + existing Talent approval rules |
| Jasa Profesional | Professional Provider profile + its own review rules |
| Merchant Partner | Business Owner membership + business review |
| Admin | Server-provisioned Admin permissions only |

One Supabase Auth account and one login remain. A person may later activate additional capabilities. Registration path is not an authorization grant.

## 2. Verified Production baseline

Read-only inspection of Production confirmed:

- `public.user_role_type` currently has `customer`, `talent`, and `admin`.
- `public.handle_new_user()` is attached to `auth.users` by the enabled trigger `trg_on_auth_user_created`; the function is owned by `postgres`, runs as `SECURITY DEFINER`, and pins `search_path` to empty. It always writes `users.role = customer` and creates a `customer_profiles` row. It ignores signup metadata.
- Talent signup sends `user_role: talent` in user metadata and later uses the existing `become_talent()` RPC. That RPC changes the internal role from Customer to Talent.
- Merchant and Professional signup intents are currently carried in browser local storage / Auth user metadata to route the user after login. They are not persisted as a separate registration field in `public.users`.
- `create_merchant_business()` checks that the account is active, then creates a business and an Owner membership. It does not assign a new global user role.
- Professional Provider profiles and applications already have their own tables and owner/review policies. Their insert rules check active account, age verification, KTP verification, completed Professional profile, active service taxonomy and applicant-owned document paths.
- `get_my_account_access_snapshot()` reports Customer capability from the existence of `customer_profiles`. Because the signup trigger creates that profile for every new account, this currently means a person can also use Customer capability. That is compatible with multi-capability, but it must not be mistaken for the person's original registration path.

The current schema is therefore not proof that a Merchant or Professional is actually a Customer by product intent. The missing concept is a durable registration identity separate from the legacy role/capability model.

## 3. Recommended minimal database change

Add one non-authorizing field to `public.users`:

```sql
registration_type text not null default 'legacy'
  check (registration_type in (
    'customer',
    'talent',
    'professional_provider',
    'merchant_partner',
    'legacy'
  ));
```

This is a proposal, not executable migration SQL.

Meaning:
- `registration_type` records the user's original chosen onboarding path.
- `role` remains the existing legacy/internal role and is not expanded to Merchant or Professional.
- `customer_profiles` remains available so a Talent, Professional, or Merchant account can also book as a Customer when product rules allow it.
- Talent, Professional and Merchant capability continues to come from their own server-controlled profile or membership and review state.
- Admin remains excluded from self-registration. The signup trigger must never accept `admin` as a registration type or role.

### Signup trigger behavior

Update `handle_new_user()` only after a migration is reviewed:

1. Read `raw_user_meta_data->>'onboarding_intent'` as a requested registration path.
2. Allow only `customer`, `talent`, `professional_provider`, or `merchant_partner`.
3. Default missing or invalid intent to `customer`; never allow metadata to create Admin access.
4. Insert that allow-listed value into `users.registration_type`.
5. Keep the existing safe default `users.role = customer` for the initial Auth-created row; Talent continues through the existing `become_talent()` server RPC. Do not use user-editable metadata as an authorization claim.
6. Keep current Customer profile creation during this compatibility stage. It is a usable Customer capability, not proof that the user originally registered as a Customer.

The trigger must remain idempotent and preserve current account verification/status defaults. Do not overwrite an existing user's role, status, verification or registration type on Auth user updates. Production currently has the enabled `trg_on_auth_user_created` trigger on `auth.users`; the migration must preserve that attachment and the existing `postgres` ownership / `SECURITY DEFINER` / empty `search_path` posture.

### Frontend signup metadata

Standardize the explicit `onboarding_intent` values:

- Pelanggan page: `customer`
- Talent Aktivitas page: `talent`
- Jasa Profesional page: `professional_provider`
- Merchant Partner page: `merchant_partner`

The Talent page currently sends `user_role: talent` and a draft but does not consistently send the same `onboarding_intent` field. Align that metadata without changing the existing `become_talent()` flow.

Local storage may help resume navigation, but it must not be the permanent source of registration identity or access.

## 4. Login and navigation contract

- The login route reads the authenticated user's persisted `registration_type` from `public.users` after login/session restoration.
- If an onboarding process is incomplete, route to the matching continuation page:
  - customer → customer home;
  - talent → Talent registration/dashboard according to existing Talent profile state;
  - professional_provider → Professional application/Professional dashboard according to its profile state;
  - merchant_partner → Merchant Center according to membership/business state.
- Existing active users with `registration_type = legacy` retain the current safe routing fallback using their existing role and server-confirmed capabilities.
- Registration type may select a landing page only. It must never grant access to a dashboard, business, profile, approval, or Admin operation.
- Dashboard route guards continue to require the corresponding server-confirmed capability and account eligibility.

## 5. Backfill existing accounts safely

Do not guess historical registration intent.

- Set all pre-existing users to `legacy` initially.
- Do not infer original registration path solely from current `users.role`: role may have changed after signup.
- Do not infer Merchant registration from membership alone: an invited Manager/Staff is not the original Merchant registrant.
- Do not infer Professional registration from a provider profile alone unless the product explicitly accepts “current primary capability” rather than original registration intent.
- If YUKU later needs a “primary workspace” setting, add it as a separate user-controlled preference with validation; do not rewrite historical registration identity.

Existing profiles, bookings, payment records, identity evidence, merchant ownership and admin permissions must remain unchanged.

## 6. Required implementation sequence

1. **Schema proposal:** add `registration_type` with default `legacy`, check constraint and comment; no enum change and no role rewrite.
2. **Trigger proposal:** allow-list onboarding intent and persist it; retain current role/status/profile behavior.
3. **Type and AuthContext:** add the field to generated database types and load it from the authenticated `users` row.
4. **Signup pages:** send the standard intent for all four non-admin paths.
5. **Login continuation:** prefer persisted registration type; retain legacy fallback.
6. **UI labels:** render Pelanggan/Talent/Profesional/Merchant according to registration type and available workspaces, not by blindly printing the internal `role`.
7. **Staging tests:** create one fresh test account for each of the four paths, complete email confirmation and login, verify correct continuation and capabilities; test a legacy user and all Admin safeguards.
8. **Production release:** only after review, a healthy staging branch, staging pass, backup/rollback plan and explicit approval.

### Current staging blocker (2026-12-23)

The Supabase project currently lists a single development branch named `main` with status `MIGRATIONS_FAILED` (preview project status `ACTIVE_HEALTHY`). There is no verified healthy staging database on which to execute this proposal. Do not treat the preview status alone as proof that migrations applied successfully. Resolve the branch migration failure or provision an approved staging environment before testing this SQL.

## 7. Explicitly out of scope

- Do not add `merchant` or `professional_provider` to `user_role_type`.
- Do not remove or stop creating `customer_profiles` in this first change.
- Do not change Talent approval, KTP verification, booking, payment, refund, commission or payout logic.
- Do not weaken Merchant's active-account/KTP gate or Professional identity requirements.
- Do not auto-approve any profile or business.
- Do not alter existing users' roles or delete/backfill profile rows.
- Do not apply any SQL to Production, merge PR #1592, or deploy as part of this proposal.

## 8. Acceptance criteria

- A Merchant applicant is durably identified as `merchant_partner`, not shown as having originally registered as Pelanggan.
- A Professional applicant is durably identified as `professional_provider` without requiring Talent registration.
- A Talent applicant is durably identified as `talent` and still uses the existing Talent approval flow.
- A Pelanggan applicant is durably identified as `customer`.
- All four paths use the same Auth account/login.
- Registration metadata never grants Admin, provider approval, Merchant membership or account verification.
- Existing users and all existing bookings/financial records remain unchanged.
- A person can still use additional capabilities after qualifying for them.
