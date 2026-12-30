# DEVELOPMENT EXECUTION TRACKER — YUKU SOCIAL

Last updated: 2026-12-30  
Baseline branch: `main`  
Baseline commit: `d08429eb535c36ef42020631f0474d8fe7e6cd35`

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
| YUKU-SEC-003 | P1 | Admin notification routing has a missing Finance mapping for cancellation cases | Confirmed in `supabase/migrations/20261226235500_complete_customer_booking_payment_cancellation_notifications.sql`: the cancellation trigger calls `notify_all_admins('Kasus Pembatalan Menunggu Keputusan', ...)`; current definition in `20261211122446_route_new_booking_notifications_to_scoped_admins.sql` omits that title and raises on unknown titles. Added forward migration `20261230153000_map_cancellation_case_admin_notification_to_finance.sql` and contract test `supabase/tests/admin_cancellation_notification_finance_contract.sql`. Repository-only evidence; Production migration state is not verified. | IN_PROGRESS |
| YUKU-SEC-004 | P1 | Public Talent profile SELECT may expose private fields such as referral code or pricing fields | Audit 16 historical snapshot; inspect current frontend selects and repository policy/migration history. Repo evidence alone cannot confirm current Production schema. | NEEDS_REVALIDATION |
| YUKU-SEC-005 | P1 | Talent may be able to directly insert payout requests outside the intended guarded flow | Audit 16 historical snapshot; inspect current grants, policies, RPCs, and callers. No Production mutation. | NEEDS_REVALIDATION |
| YUKU-SEC-006 | P1 | Customer may be able to directly change a paid booking to cancelled | Audit 16 historical snapshot; inspect current transition guards and authorized RPC paths. | NEEDS_REVALIDATION |
| YUKU-SEC-007 | P1 | KTP/selfie evidence lifecycle may leave orphaned sensitive files or incomplete review evidence | Confirmed upload race in `src/pages/VerifyKtpPage.tsx`: concurrent Promise.all could reject while the other upload remained in flight, after cleanup had started. PR #1932 records each path before sequential upload; TypeScript/build/native CI passed, no real identity documents used. | IN_PROGRESS |
| YUKU-SEC-008 | P1 | Admin Talent review can reactivate a suspended/banned account | Revalidated Production 2026-12-30: live `admin_review_talent(uuid,boolean,ktp_status_type,text)` is SECURITY DEFINER and auth-scoped but its active body lacks the banned/suspended guard, despite migration `20261210212809` being recorded applied. Forward migration `999999999999999999999999_reconcile_talent_approval_account_status_guard.sql` restores the guard without changing grants/RLS; contract test checks role, row lock, status guard, search_path and grants. | IN_PROGRESS |
| YUKU-SEC-009 | P1 | Report moderation fields may permit direct user updates or leak internal Admin notes | Revalidated Production 2026-12-30: authenticated/anon have no UPDATE on `status`, `admin_notes`, `resolved_by_admin_id`; permissive Support UPDATE policy is absent. Reporter notification function sends status only and excludes `admin_notes`. Guarded `admin_resolve_report()` remains SECURITY DEFINER with Support permission check, row lock and audit log. No report rows or contents were read. | DONE |
| YUKU-SEC-010 | P2 | Notification retries may create duplicate notifications | Audit 22; inspect event idempotency keys, retry behavior, and uniqueness constraints in code/migrations. | NEEDS_REVALIDATION |
| YUKU-FLOW-001 | P1 | Professional service paid booking lifecycle is not proven end-to-end; activity booking RPC is not a compatible substitute | Audit 21 and Professional compatibility/rollout docs. Preserve separate booking contract; do not enable checkout or modify DB without approval. | NEEDS_REVALIDATION |
| YUKU-FLOW-002 | P1 | Merchant production readiness and schema availability are not currently established by repo-only evidence | Audit 20; verify current documented release gates first. No Production DB access/mutation without approval. | NEEDS_REVALIDATION |
| YUKU-MARKET-001 | P2 | Browse Talent mobile web may fetch all pages while Android/desktop fetch a limited page; city/count scope may be incomplete | Audit 12 and `FeaturedTalentSection.tsx` / marketplace query paths. Confirm current implementation before changing. | NEEDS_REVALIDATION |
| YUKU-MOBILE-001 | P2 | Android keyboard resize/back-button behavior may differ from intended native navigation | Audit 15; repository inspection only does not prove device behavior. Requires an actual device test plan before claiming resolved. | NEEDS_REVALIDATION |
| YUKU-UX-001 | P2 | Talent mobile dashboard overview is excessively tall because operational summaries and setup guidance are stacked/repeated | Screenshot provided 2026-12-30; code path `src/pages/TalentDashboardPage.tsx`; PR #1924 removed duplicate shortcuts and setup guidance. Merged as `d2ac4eac33b6062b4317d9f493e96281c1d9b97f`; CI reported 7 successful workflows at merge verification. Physical Android QA not performed. | DONE |
| YUKU-UX-002 | P2 | Member mobile profile/account dashboard quick actions use tall vertical cards for three simple destinations | `src/pages/CustomerProfilePage.tsx`; PR #1925 converts the three mobile quick actions to compact icon-and-label rows while preserving routes. PR CI passed; physical Android QA not performed. | DONE |
| YUKU-UX-004 | P2 | Professional provider dashboard is vertically long due to seven repeated navigation shortcuts and always-expanded secondary profile/history panels | `src/pages/ProfessionalProviderDashboardPage.tsx`; compact navigation to four functional groups and collapse profile/rekening plus quote/application history without removing controls or changing data flows. Physical Android QA not performed. | IN_PROGRESS |
| YUKU-UX-005 | P2 | Super Admin overview stays vertically long because four secondary operational indicators are always expanded below the six action queues and three business metrics | `src/pages/AdminPage.tsx`; keep all six action queues and three business metrics visible, collapse only the four secondary indicators behind a native disclosure. Preserve values and navigation. Physical Android QA not performed. | IN_PROGRESS |
| YUKU-UX-003 | P2 | Merchant Center continues showing the activation checklist after a business has been approved | `src/pages/MerchantCenterPage.tsx`; PR #1926 gates the checklist to non-approved business states. PR CI passed; physical Android QA not performed. | DONE |

## Next focused work item

**YUKU-SEC-010 — Notification retries and duplicate in-app notifications.**

Inspect only current notification creation triggers, event keys, uniqueness constraints, Web Push claim ledger, and native push delivery ledger. Determine whether retries can create duplicate in-app rows or duplicate OS pushes. Do not inspect notification content or recipient data. If a specific non-idempotent event is confirmed, fix only that event and add a schema/source contract; preserve valid distinct notifications. No Production mutation until exact change review.

**Open follow-up PRs:** PR #1932 (KTP evidence upload cleanup) and PR #1933 (Talent approval sanctioned status guard). Neither is merged or applied to Production.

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
