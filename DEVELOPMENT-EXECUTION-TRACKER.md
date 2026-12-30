# DEVELOPMENT EXECUTION TRACKER — YUKU SOCIAL

Last updated: 2026-12-30  
Baseline branch: `main`  
Baseline commit: `33fe18c748996d8715e609c0deb1943451bf95d0`

This file is the single working register for engineering findings. It prevents repeated audits and duplicate work. Update it in the same PR as the related code change whenever practical.

## Mandatory workflow

1. Read this tracker and `AGENTS.md` before starting work.
2. Search this tracker, open PRs, and recent commits for the same symptom/root cause.
3. Reuse the existing ID if the issue already exists. Never create a second ID for the same root cause.
4. Do targeted investigation only. Do not repeat a completed broad audit without a concrete trigger.
5. Record evidence and reproduction conditions before proposing a fix.
6. Make the smallest root-cause change; preserve unrelated behavior and visual design.
7. Run relevant tests, `npm run lint`, and `npm run build` as applicable; inspect CI.
8. Record changed files, commit/PR, test evidence, limitations, and final status.
9. Do not merge, deploy, run OTA, or change Supabase Production/database/migrations without explicit user approval.

## Status definitions

- `NEW`: recorded, not yet investigated.
- `ROOT_CAUSE_CONFIRMED`: reproducible cause supported by evidence.
- `IN_PROGRESS`: implementation underway.
- `WAITING_CI`: implementation submitted; CI not yet complete.
- `NEEDS_REVALIDATION`: historical finding only; current behavior/environment has not been checked. This is not a confirmed active bug.
- `BLOCKED`: requires an external decision, access, or dependency.
- `DONE`: fix and required verification evidence are recorded.
- `WONT_FIX`: explicitly declined or no longer applicable, with reason.

A historical audit note must never be treated as a current Production finding without fresh, scoped evidence. A successful build alone does not prove a business flow or Production state.

## Completed work

| ID | Scope | Result | Evidence | Status |
|---|---|---|---|---|
| YUKU-NAV-001 | Super Admin menu selection unexpectedly collapsed the menu and auto-scrolled content | Removed the active-tab auto-close/scroll behavior; retained separate Katalog and Review Jasa routes | PR #1921; merge commit `3cc607497bfabeacdf76e3e9f51ab12c1fcde53a`; CI passed | DONE |
| YUKU-PUSH-001 | Push notification toggle could apply delayed async results from a previous account after account switch | Bound status/toggle requests to account identity and ignored stale results | PR #1922; merge commit `c50aab6b03f4d2ec212083e5bb2b6f485607fbdd`; 5 CI workflows reported successful at merge verification | DONE |

### Explicitly declined work

| Reference | Scope | Decision |
|---|---|---|
| PR #1920 | Global button press feedback styling | Closed without merge after user said press effects were not needed. Do not reopen or reimplement unless explicitly requested. |

## Carry-forward register — historical findings, not confirmed active bugs

The following items come from earlier scoped audits. They are deliberately marked `NEEDS_REVALIDATION`: do not repeat the original audit. Validate only the exact risk with a read-only/code-level check, and promote it to `ROOT_CAUSE_CONFIRMED` only when current evidence supports it.

| ID | Priority | Area / specific risk to validate | Existing evidence / starting point | Status |
|---|---|---|---|---|
| YUKU-SEC-001 | P1 | Private chat message content may be included in push/lock-screen notification payloads | Audit 22; inspect `nativePush.ts`, `yuku-push` payload construction and current relevant tests. Never expose message body in notification preview. | NEEDS_REVALIDATION |
| YUKU-SEC-002 | P1 | Realtime chat presence/typing access may not be restricted to booking participants | Audit 22; inspect current repo policies/migrations and tests. Do not apply migrations or query/write Production without approval. | NEEDS_REVALIDATION |
| YUKU-SEC-003 | P1 | Admin notification routing has a missing Finance mapping for cancellation cases | Forward migration `20261230153000_map_cancellation_case_admin_notification_to_finance.sql` applied to Supabase Production via migration record `20261230080047` on 2026-12-30. Re-read live `notify_all_admins()` confirms cancellation case maps to Finance; Super Admin-only Merchant routing and fail-closed unknown-title behavior remain. SECURITY DEFINER, empty search_path, and anon/authenticated EXECUTE denial verified. | DONE |
| YUKU-SEC-004 | P1 | Authenticated public-profile reads may expose private Talent columns | Fixed in PR #1938 (`7d9bc89c43844d60cb39fc5581c125d5e0f8951c`): dashboard/admin profile queries use explicit safe columns; referral code uses owner-scoped `get_my_talent_referral_code()` SECURITY DEFINER RPC with empty search_path; migration `restrict_authenticated_talent_profile_columns` is recorded in Supabase Production migration history as `20261230090743`. Read-only Production verification on 2026-12-30 confirms authenticated has no table-level SELECT, no SELECT on `referral_code`/`online_chat_rate`/`updated_at`, safe profile SELECT remains, anon safe catalog SELECT remains, required hourly_rate/minimum_booking_hours UPDATE remains, and referral RPC EXECUTE is authenticated-only (not anon/PUBLIC). CI and local migration contract passed in PR #1938. No further Production changes required. | DONE |
| YUKU-SEC-005 | P1 | Talent may be able to directly insert payout requests outside the intended guarded flow | Source migration `20261128063605_harden_payout_request_insert_access.sql` revokes table- and column-level INSERT from `authenticated` and drops `payout_requests_insert_talent`; the guarded `request_talent_payout(...)` RPC remains authenticated-only. PR #1976 adds a disposable-local-Supabase contract for table/column INSERT grants, permissive INSERT/ALL policies, and RPC grants; the complete migration replay and all SQL contracts passed. This is repository/local evidence only; Production ACL/policy state has not been freshly revalidated. | NEEDS_REVALIDATION |
| YUKU-SEC-006 | P1 | Customer may be able to directly change a paid booking to cancelled | `85_secure_booking_status_transitions.sql` removes permissive direct booking UPDATE policy; Customer/Talent cancellation uses `request_customer_cancellation(uuid,text)` / `request_talent_cancellation(uuid,text)` guarded RPCs. PR #1976 adds a disposable-local-Supabase contract for RPC existence and authenticated-only EXECUTE grants; the complete migration replay and all SQL contracts passed. Production ACL/policy state has not been freshly revalidated. | NEEDS_REVALIDATION |
| YUKU-SEC-007 | P1 | KTP/selfie evidence lifecycle may leave orphaned sensitive files or incomplete review evidence | Confirmed upload race in `src/pages/VerifyKtpPage.tsx`: concurrent Promise.all could reject while the other upload remained in flight, after cleanup had started. PR #1932 merged as `c071e43ecd45590fdb678277ef9623ae76fc746f`; sequential uploads and pre-recorded cleanup paths prevent the race. CI passed; no real identity documents used. Production behavior not separately exercised. | DONE |
| YUKU-SEC-008 | P1 | Admin review path may overwrite suspended/banned account status | Forward migration merged in PR #1935 (`6d751620886999eed051e4e19478234e5257c4a4`) and applied to Production as migration record `20261230081711` on 2026-12-30. Live `admin_review_talent()` definition now contains both suspended and banned approval guards. | DONE |
| YUKU-SEC-009 | P1 | Report moderation fields may permit direct user updates or leak internal Admin notes | Revalidated Production 2026-12-30: authenticated/anon have no UPDATE on `status`, `admin_notes`, `resolved_by_admin_id`; permissive Support UPDATE policy is absent. Reporter notification function sends status only and excludes `admin_notes`. Guarded `admin_resolve_report()` remains SECURITY DEFINER with Support permission check, row lock and audit log. No report rows or contents were read. | DONE |
| YUKU-SEC-010 | P2 | Notification retries may create duplicate notifications | PR #1934 merged as `02837ab2e0e957074ae2a25a0f2f5cac49db20fb`; claim RPC, unique notification/device key, stale/failed retry rules, and event tag added with contract coverage. Production migration record `20261230081713` applied; `yuku-push` deployed and verified ACTIVE v14. Service-role EXECUTE is granted and authenticated EXECUTE is denied. No post-deploy push traffic appeared in queried logs, so real device delivery remains unverified. | DONE |
| YUKU-FLOW-001 | P1 | Professional service paid booking lifecycle is not proven end-to-end; activity booking RPC is not a compatible substitute | Audit 21 and Professional compatibility/rollout docs. Preserve separate booking contract; do not enable checkout or modify DB without approval. | NEEDS_REVALIDATION |
| YUKU-FLOW-002 | P1 | Merchant production readiness and schema availability are not currently established by repo-only evidence | Audit 20; verify current documented release gates first. No Production DB access/mutation without approval. | NEEDS_REVALIDATION |
| YUKU-MARKET-001 | P2 | Browse Talent mobile web may fetch all pages while Android/desktop fetch a limited page; city/count scope may be incomplete | Audit 12 and `FeaturedTalentSection.tsx` / marketplace query paths. Confirm current implementation before changing. | NEEDS_REVALIDATION |
| YUKU-MOBILE-001 | P2 | Android keyboard resize/back-button behavior may differ from intended native navigation | Audit 15; repository inspection only does not prove device behavior. Requires an actual device test plan before claiming resolved. | NEEDS_REVALIDATION |
| YUKU-UX-001 | P2 | Talent mobile dashboard overview is excessively tall because operational summaries and setup guidance are stacked/repeated | Screenshot provided 2026-12-30; code path `src/pages/TalentDashboardPage.tsx`; PR #1924 removed duplicate shortcuts and setup guidance. Merged as `d2ac4eac33b6062b4317d9f493e96281c1d9b97f`; CI reported 7 successful workflows at merge verification. Physical Android QA not performed. | DONE |
| YUKU-UX-002 | P2 | Member mobile profile/account dashboard quick actions use tall vertical cards for three simple destinations | `src/pages/CustomerProfilePage.tsx`; PR #1925 converts the three mobile quick actions to compact icon-and-label rows while preserving routes. PR CI passed; physical Android QA not performed. | DONE |
| YUKU-UX-004 | P2 | Professional provider dashboard is vertically long and its four primary destinations still use a tile grid instead of the shared dashboard row hierarchy | `src/pages/ProfessionalProviderDashboardPage.tsx`, `src/styles/professional-dashboard-android.css`. The four existing destinations are retained and presented as full-width rows with restrained separators and a trailing navigation cue; native disclosures for profile/rekening and service history remain unchanged. Physical Android/browser visual QA remains outstanding. | IN_PROGRESS |
| YUKU-UX-005 | P2 | Super Admin overview stays vertically long because four secondary operational indicators are always expanded below the six action queues and three business metrics | `src/pages/AdminPage.tsx` keeps the primary queues and business metrics visible and places the four secondary indicators under the native “Pantauan tambahan” disclosure. Source inspection on main confirms implementation and navigation targets. Physical Android QA not performed. | DONE |
| YUKU-UX-007 | P2 | Mitra YUKU directory hierarchy and responsive detail layout | PR #1950 removed redundant page minimum height and duplicate native bottom clearance; PR #1951 polished directory hierarchy, search prominence and merchant-card sizing (merged `b12406042e21442ca27dd59e4fa609247cbb81c1`). PR #1952 made phone detail state a focused business profile and merged `b678d824efb802c19755a16e23b96cc85df6a816`; all five required CI checks passed. Desktop follow-up aligns the directory/detail split-view breakpoint to the shared 768px website-navigation breakpoint and gives the business profile more width than the result list. Current category follow-up centralizes the eight existing categories, replaces free-text category entry with a controlled selection (while preserving an existing legacy value until changed), and normalizes common legacy aliases in directory labels and filters. No database/schema/data changes. Follow-up fixes the remaining edit-profile field, which still used a free-text datalist: it now uses the same canonical select as registration and retains an existing noncanonical legacy value as an explicit option until the owner changes it. No database/schema/data changes. Public visitor directory follow-up now excludes approved businesses without any active location before querying their offers/media, and the primary contact action falls back to the first available active-location phone when the business-level phone is absent. No database/schema/data changes; physical Android/mobile-web/desktop visual QA remains outstanding. | IN_PROGRESS |
| YUKU-UX-006 | P2 | Homepage desktop header/hero composition and desktop-site breakpoint are inconsistent | Header corrected in PR #1939; hero geometry iterated in PRs #1940–#1943. PR #1943 merged as `c3b043794e07d07d911aef94dc554394fc627451`. PR #1945 merged as `d92d92a03d58863c10b8ffb35d66c714071ccf28`, aligning homepage desktop composition to the shared 768px website-navigation breakpoint and removing retired `.yuku-home-hero` selectors. CI passed; browser screenshot/visual confirmation remains outstanding. Sparse Talent results are handled in follow-up PR #1948 by centering one or two real cards at a readable width; no sample data or query changes. | IN_PROGRESS |
| YUKU-NAV-002 | P2 | Website requested in desktop mode on phone/tablet widths must use desktop navigation only, without the mobile bottom bar | Root fix merged in PR #1944 as `e58bcbdf73d516b1412cf34528080a5411f5739e`; PR #1945 aligned homepage composition to the shared 768px breakpoint. Follow-up gates `MobileBottomNav` rendering on `!showDesktopNavbar`, so desktop browsers and desktop-site mode on phones do not mount the mobile bar; native Android/iOS keeps its bottom navigation. Browser/device visual verification pending. | IN_PROGRESS |
| YUKU-NAV-003 | P2 | Directly opening or reloading a detail URL initializes its entity ID only after the first render | `src/App.tsx` previously initialized `activeTalentId` and `activeProfessionalProviderId` as empty strings, then populated them in a passive location-parsing effect. The Professional detail page treats an empty ID as invalid before the route parser updates it, causing a transient false error state on direct load. Initialize both IDs synchronously from the current pathname; retain existing route parser for browser navigation. | DONE (PR #1946 merged as `4f671e45f9693e6f8c68d7045ecc1db569e449b1`; CI passed) |
| YUKU-UX-003 | P2 | Merchant Center continues showing the activation checklist after a business has been approved | `src/pages/MerchantCenterPage.tsx`; PR #1926 gates the checklist to non-approved business states. PR CI passed; physical Android QA not performed. | DONE |
| YUKU-FLOW-003 | P1 | Talent onboarding writes protected `display_name` directly and bypasses the intended guarded profile submission RPC | `src/pages/BecomeTalentPage.tsx` submits profile data through `submit_talent_profile()`; no direct `talent_profiles` write is used for profile submission. The guarded RPC preserves the Admin-reviewed display-name restriction. Existing SQL contract and migration replay CI cover the database contract. Production and real-account onboarding E2E were not repeated; no database change required. | DONE |
| YUKU-FLOW-004 | P2 | Talent dashboard's legacy booking fallback still filters on `booking_kind`, the exact column whose absence triggered the fallback | `src/pages/TalentDashboardPage.tsx`: removed the `booking_kind` filter only from the legacy-schema fallback; retained `talent_id` ownership filter and newest-first ordering. PR #1970 merged as `4c2ba2273cd90b7ab04b1754f0a3a9d68c744d19`; CI passed. No database/Production changes. | DONE |
| YUKU-FLOW-005 | P1 | Talent dashboard async reads can update the page after the authenticated account changes | `src/pages/TalentDashboardPage.tsx`: added per-load request identity guards after awaited reads, ignored stale completions/errors/finalizers, and cleared account-scoped state when the user ID changes. PR #1972 merged as `785e22f556a35f08813cf52c6f901696d1d3dc4a`; all five CI workflows, including Android debug APK build/upload, passed. Real multi-account Android/browser runtime QA remains outstanding; no database/Production changes. | IN_PROGRESS (runtime QA pending) |
| YUKU-FLOW-006 | P2 | Talent payout entry points do not share one eligibility gate for Finance-verified payout destination | `src/pages/TalentDashboardPage.tsx`: centralized `canRequestPayout` across overview, payout-history entry, and modal submit; server RPC remains authoritative. PR #1974 merged as `0c0dcc59f7eee28fd8373b9cddf7a4e135975099`; CI passed. No balance, payout, or Production data changed. | DONE |
| YUKU-FLOW-007 | P2 | Talent referral link can use the native/local app origin instead of the public YUKU domain | `src/pages/TalentDashboardPage.tsx`: referral sharing uses canonical `https://yukupriends.my.id/daftar-talent?ref=...` rather than the local Capacitor origin. PR #1974 merged as `0c0dcc59f7eee28fd8373b9cddf7a4e135975099`; CI passed. No referral code or user data changed. | DONE |
| YUKU-SEC-011 | P2 | Talent profile save fails because the column-level UPDATE grant for `minimum_booking_hours` was removed by later hardening | Forward migration applied to Production as migration record `20261230081708`; read-only privilege check confirms authenticated now has UPDATE on `minimum_booking_hours`, with RLS unchanged. | DONE |
| YUKU-SEC-012 | P2 | Owner deletion of unreferenced Professional payment proofs fails because the Storage policy queries a payment table unavailable to client roles | Forward migration applied to Production as migration record `20261230081710`; read-only checks confirm the private helper exists and exactly one expected Storage DELETE policy is installed. | DONE |
| YUKU-SEC-013 | P2 | Merchant security regression contract did not cover all browser-facing business-profile, location, and offer write/review RPCs | Code-level gap only: the staging preflight enumerates these RPCs, but `merchant_professional_security_contract.sql` did not assert their authenticated-only grants and pinned SECURITY DEFINER/search_path. Expanded the contract to cover profile update, business submission, location add/update, and offer save in addition to existing endpoints. No live privilege exposure is inferred; no database or Supabase changes. | IN_PROGRESS |
| YUKU-SEC-014 | P2 | Booking authorization contract did not protect the existing Talent late-cancellation cutoff from regression | Current migration `20261130110000_prevent_late_talent_cancellation.sql` already rejects Talent cancellation when `bookings.start_time <= NOW()` and routes post-start problems to incident reporting. The Stage I contract previously checked RPC existence/grants but not this time boundary. Add a function-definition assertion in `supabase/tests/stage_i_booking_authorization_contract.sql`; no production bug is inferred and no database/Production changes are made. | IN_PROGRESS |

## Dashboard visual consistency
| YUKU-UX-011 | P2 | Pusat Mitra YUKU menampilkan beberapa panel pengelolaan dalam satu alur panjang tanpa pintasan langsung ke bagian terkait | `src/pages/MerchantCenterPage.tsx`. Tambahkan enam pintasan baris ke bagian profil, media, promo, riwayat verifikasi, lokasi, dan tim dengan target scroll yang jelas; pertahankan panel, kontrol, hak akses, dan alur data yang ada. Physical Android/browser visual QA remains outstanding. | IN_PROGRESS |
| YUKU-UX-012 | P1 | Talent dashboard can misidentify an existing Talent as a Member when profile data fails to load, and can prompt duplicate service applications | `src/pages/TalentDashboardPage.tsx`; keep failed profile/service reads distinct from confirmed absence: never show the Talent application CTA when an approved Talent workspace exists but profile data is unavailable; show a retry state instead. Preserve existing service rows on read failure, show existing services as primary content, and make additional-service submission explicitly optional behind an action when services already exist. Production read-only checks on 2026-12-30 confirmed Kesya's approved Talent capability and profile are readable under the authenticated role; the UI still had an unsafe empty-profile fallback that treated `!profile` as proof of non-registration. PR #1969 contains the profile and service-state corrections. Physical Android/mobile-web/desktop QA remains outstanding. | IN_PROGRESS |
| YUKU-UX-010 | P2 | Talent dashboard overview presents its two primary booking queues as separate compact tiles instead of the shared readable row hierarchy | `src/pages/TalentDashboardPage.tsx`, `src/styles/talent-dashboard-android.css`. PR #1963 merged (`a20a5ff84704c68f39337c550ec92e2acd89cc80`); all five required CI checks passed. The existing booking filters, counts, and destinations are preserved in full-width rows. Physical Android/browser visual QA remains outstanding. | IN_PROGRESS |

| YUKU-UX-009 | P2 | Customer account workspace uses nested outlined button grids for account destinations, making the menu visually fragmented | `src/pages/CustomerProfilePage.tsx`, `src/styles/customer-profile-android.css`. PR #1962 merged (`d47d71f3e82fc4de8ec823cca9b961d16c5e27de`); all five required CI checks passed. Group headings, conditional access gates, routes, and logout behavior remain intact; destinations now use full-width rows with separators and a trailing navigation cue. Physical Android/browser visual QA remains outstanding. | IN_PROGRESS |

| YUKU-UX-008 | P2 | Admin dashboard navigation is presented as a dense icon tile grid rather than the readable, consistent row hierarchy used as the new cross-dashboard visual standard | `src/pages/AdminPage.tsx`, `src/styles/admin-dashboard-android.css`. PR #1959 merged (`f95fa72b20d526bdf3b2efc315494e2b49c5b62e`); CI passed. Existing actions, permission conditions, counts, and active states are preserved in the full-width icon/title row presentation. Physical Android/browser visual QA remains outstanding. | IN_PROGRESS |

## Current focused work items

**Production rollout — completed 2026-12-30.** With explicit user approval, four forward migrations were applied sequentially to Supabase Production project `sbqvltqzzcsqzijgumld`: `20261230081708`, `20261230081710`, `20261230081711`, and `20261230081713`. Read-only post-apply checks confirmed the expected column grant, private helper and Storage policy, Talent approval guard, push claim columns, service-role EXECUTE, and authenticated EXECUTE denial. Hosted Edge Function `yuku-push` is ACTIVE at version 14. No post-deploy invocation appeared in queried logs, so real-device push delivery remains unverified. No test notification was sent to real users.

**Merged baseline:** PR #1945 is merged as `d92d92a03d58863c10b8ffb35d66c714071ccf28`; PR #1944 is merged as `e58bcbdf73d516b1412cf34528080a5411f5739e`; PR #1943 is merged as `c3b043794e07d07d911aef94dc554394fc627451`; PRs #1930, #1932, #1934, #1935, and documentation PR #1936 are also merged. PR #1933 was superseded by #1935. The navigation parity change is tracked under YUKU-NAV-002.

**Remaining verification boundaries:** Physical Android visual QA has not been performed for dashboard compactness changes. Real-device push delivery has not been exercised. Production Professional order/payment/deliverable/refund/payout E2E remains unverified and must not be tested against Production without explicit approval and a safe test environment. Supabase Preview CI may be unavailable because the project hit its monthly Git push event limit; do not interpret a cancelled Preview check as a successful database test.

## Rules for adding or closing an item

Every item must include:
- Permanent ID, priority, exact user-visible symptom or security risk.
- Current evidence and source paths.
- Root cause (only after confirmed).
- Minimal fix plan and affected files.
- Test commands/results and CI run links/results.
- PR/commit references.
- What was not tested (especially physical Android, Production, provider, or real transaction testing).
- Final status and date.

Do not add vague tasks such as “audit all pages”, “clean all CSS”, or “reconcile everything”. Split only genuinely independent root causes. If two reports describe the same root cause, consolidate them under the older ID and preserve the history in its notes.

## Verification boundaries

- Repository code and GitHub CI do not prove current Supabase Production state.
- Never claim physical Android testing unless it was actually performed on a device.
- Never claim payment, refund, payout, Professional lifecycle, or Merchant lifecycle E2E unless the exact flow was safely exercised in an approved non-Production environment.
- Production database, migrations, OTA, deployment, payment-provider settings, and user data remain untouched without explicit approval.


## Release-readiness continuation — 2026-12-30

### Evidence-based revalidation (read-only)
- **YUKU-SEC-001:** `supabase/functions/yuku-push/index.ts` uses generic chat notification text when metadata has both `message_id` and `booking_id`; Web Push/FCM do not receive message body in that branch. Keep NEEDS_REVALIDATION for malformed/legacy metadata and full delivery-path tests.
- **YUKU-SEC-002:** Production `realtime.messages` SELECT/INSERT policies inspected read-only; they constrain booking-chat UUID topics, active authenticated users, booking participants and allowed states. No defect confirmed in inspected policies; keep NEEDS_REVALIDATION pending broader review.
- **YUKU-SEC-005/006:** Production information_schema reports authenticated SELECT only on `payout_requests` and `bookings`, no direct table INSERT/UPDATE grants seen. This is not full effective-access proof; column grants, RLS, RPC definitions and role inheritance remain to check. Retain NEEDS_REVALIDATION.
- **YUKU-FLOW-001/002:** Historical audit records no Professional project/order/payment/earning transaction rows and no staging environment. Provider-to-payout E2E is unverified; block release until safe staging and flow test exist.
- **Migration history:** 48 timestamp migration files lack exact Production history entries. Effects may already exist; no replay or history edits attempted. Per-file reconciliation and disposable clean-chain replay required.
- **Release verification:** No physical Android/multi-account QA, real push delivery test, Professional financial E2E, OTA, deployment or release performed.

### PR and release gates
- PR #1978 is open, lockfile/tracker only. Description records npm ci, lint, production build, npm audit, npm audit --omit=dev and disposable migration replay passed; build has existing CSS selector and ineffective dynamic-import warnings. GitHub API currently reports completed workflows as `action_required`, not independently verified pass.
- PR #1975 remains open/mergeability false; reconcile its SQL contract with merged #1976 coverage and CI before merge to avoid duplicate tests.
- PRs #1971/#1973 are documentation PRs for merged Talent fixes/runtime QA boundaries.

**NOT RELEASE READY / BLOCKED** until open PR checks/conflicts resolved; SEC-013/014 reconciled; migration discrepancy mapped; Customer/Talent/Professional/Merchant/Admin regression matrix passed in disposable staging; Android device/account-switch QA completed; and critical booking/payment/refund/payout E2E proven without Production test transactions.


### CI follow-up
- PR #1979 tracker-only branch: GitHub Actions runs for Notification branch checks, Account management security checks, and Validate YUKU all completed successfully on commit `64b64a8805d2663cc1ff37a06000e2534f81808e`. PR remains open; no merge/deploy performed.
- PR #1975's disposable-local-Supabase migration replay passed through all earlier contracts but the new payout/booking contract failed at line 97: `A client-applicable INSERT/ALL RLS policy remains on payout_requests`. Treat this as an unresolved schema/policy finding, not a test to weaken. Need identify exact policy name/role/cmd from local replay, then determine if a stale insert policy is being recreated by migration ordering or if contract scope is overbroad. Do not close SEC-005 until resolved.
- PR #1978's five workflows are reported `action_required` by GitHub run API, not successful; its checks remain unresolved.
