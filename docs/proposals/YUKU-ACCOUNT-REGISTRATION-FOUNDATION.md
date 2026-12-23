# YUKU Account Registration Foundation

Status: **Production migration applied on 2026-12-23; login integration follow-up in progress**  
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
- `public.handle_new_user()` remains attached to `auth.users` by the enabled trigger `trg_on_auth_user_created`; after migration it is owned by `postgres`, runs as `SECURITY DEFINER`, pins `search_path` to empty, writes the allow-listed `registration_type`, keeps initial `users.role = customer`, and creates `customer_profiles`.
- Talent signup sends `user_role: talent` in user metadata and later uses the existing `become_talent()` RPC. That RPC changes the internal role from Customer to Talent.
- Merchant and Professional signup intents are persisted in `public.users.registration_type`. Browser local storage is used only to carry the selected path into the pre-auth registration form; after account creation, the database field is authoritative.
- `create_merchant_business()` checks that the account is active, then creates a business and an Owner membership. It does not assign a new global user role.
- Professional Provider profiles and applications already have their own tables and owner/review policies. Their insert rules check active account, age verification, KTP verification, completed Professional profile, active service taxonomy and applicant-owned document paths.
- `get_my_account_access_snapshot()` reports Customer capability from the existence of `customer_profiles`. Because the signup trigger creates that profile for every new account, this currently means a person can also use Customer capability. That is compatible with multi-capability, but it must not be mistaken for the person's original registration path.

The schema now stores durable registration identity separately from the legacy role/capability model. The registration field is descriptive only and never grants access.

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

Production migration `20261223164706_registration_type_onboarding_identity` implements this field. The source migration is tracked under `supabase/migrations/`.

Meaning:
- `registration_type` records the user's original chosen onboarding path.
- `role` remains the existing legacy/internal role and is not expanded to Merchant or Professional.
- `customer_profiles` remains available so a Talent, Professional, or Merchant account can also book as a Customer when product rules allow it.
- Talent, Professional and Merchant capability continues to come from their own server-controlled profile or membership and review state.
- Admin remains excluded from self-registration. The signup trigger must never accept `admin` as a registration type or role.

### Signup trigger behavior

Production `handle_new_user()` now applies the following behavior:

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

PR #1592 aligns the Talent page to send `onboarding_intent: talent` in both signup branches without changing the existing `become_talent()` flow.

Browser local storage may carry an explicit, one-time navigation intent for an additional capability application (for example, an existing Customer choosing Merchant). Login consumes and clears that marker; it only selects the next application page and never grants access. Persisted `registration_type` remains the canonical original signup identity.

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

## 6. Implementation and release status

1. **Production schema:** applied migration `20261223164706_registration_type_onboarding_identity`; added `registration_type` with default `legacy`, validated check constraint and descriptive comment.
2. **Production trigger:** `handle_new_user()` now allow-lists onboarding intent and persists it; initial role/status/customer-profile behavior remains unchanged.
3. **Frontend types and login:** add the database type and route login using the persisted registration type; CI and runtime verification remain outstanding.
4. **Signup pages:** merged PR #1592 sends explicit intent for Pelanggan, Talent, Profesional and Merchant.
5. **Login continuation:** persisted registration type is the source of truth for original signup identity. Historical Auth metadata is only a fallback for `legacy` accounts. A one-time browser marker may resume an explicitly selected additional capability application, is consumed at login, and never grants authorization.
6. **UI labels:** render Pelanggan/Talent/Profesional/Merchant according to registration type and available workspaces, not by blindly printing the internal `role`.
7. **Runtime verification:** create one fresh test account for each of the four paths, complete email confirmation and login, verify correct continuation and capabilities; test a legacy user and all Admin safeguards.
8. **Production follow-up:** schema and trigger are already live by explicit request. Do not claim end-to-end completion until signup/login tests pass for all five account types.

### Current staging blocker (2026-12-23)

The Supabase project still lists a development branch named `main` with status `MIGRATIONS_FAILED` (preview project status `ACTIVE_HEALTHY`). The registration migration has been applied directly to Production by explicit user instruction; this failed branch is not used as evidence of successful testing. Resolve it before future staging-based schema changes.

## 7. Explicitly out of scope

- Do not add `merchant` or `professional_provider` to `user_role_type`.
- Do not remove or stop creating `customer_profiles` in this first change.
- Do not change Talent approval, KTP verification, booking, payment, refund, commission or payout logic.
- Do not weaken Merchant's active-account/KTP gate or Professional identity requirements.
- Do not auto-approve any profile or business.
- Do not alter existing users' roles or delete/backfill profile rows.
- Do not add role values or grant capabilities through registration metadata. Production schema changes are already applied; remaining frontend changes are tracked in PR #1593.

## 8. Acceptance criteria

- A Merchant applicant is durably identified as `merchant_partner`, not shown as having originally registered as Pelanggan.
- A Professional applicant is durably identified as `professional_provider` without requiring Talent registration.
- A Talent applicant is durably identified as `talent` and still uses the existing Talent approval flow.
- A Pelanggan applicant is durably identified as `customer`.
- All four paths use the same Auth account/login.
- Registration metadata never grants Admin, provider approval, Merchant membership or account verification.
- Existing users and all existing bookings/financial records remain unchanged.
- A person can still use additional capabilities after qualifying for them.
