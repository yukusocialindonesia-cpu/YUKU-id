# Production Security Review — Legacy Professional Helper

Date: 2026-12-23  
Scope: read-only inspection of Supabase Production project `sbqvltqzzcsqzijgumld`.

## Finding

Production contains `private.is_active_approved_professional_provider(uuid)`, a `SECURITY DEFINER` SQL function with an empty `search_path`. It returns whether an arbitrary supplied user UUID belongs to an active account with an approved `talent_profiles` row. Despite its name, it checks the legacy Talent profile table, not `professional_provider_profiles`.

The function has EXECUTE granted to `anon` and `authenticated`. A read-only search of current Production RLS policies, triggers, and other database function bodies found no caller. Current public professional catalogue policies use `private.professional_provider_has_public_listing(uuid)` instead, which checks the professional provider profile and approved active listing/category state.

## Risk and qualification

If the `private` schema is exposed through PostgREST, the helper may provide a boolean approval-status oracle for arbitrary user UUIDs. SQL inspection alone did not establish whether `private` is included in the Data API Exposed Schemas setting. This function is not one of the two current Supabase Advisor anon SECURITY DEFINER findings, which are in `public`.

The historical migration explicitly grants anon/authenticated EXECUTE, so the current grants are consistent with that migration. The dependency search suggests the helper may now be obsolete after the public professional visibility architecture changed, but a database-only search cannot rule out external client calls or dynamic SQL.

## Recommended next action

1. Verify the Supabase Dashboard Data API Exposed Schemas setting.
2. Search frontend/client code and all migration history for RPC calls to this exact helper.
3. If no supported caller remains, create a forward-only migration to revoke EXECUTE from anon/authenticated (and retain only the required trusted role, if any).
4. Add regression tests proving anonymous professional catalogue/profile reads continue through `professional_provider_has_public_listing`, and verify no app path calls the legacy helper.

Do not revoke grants directly from Production based solely on this audit. No Production grants, policies, functions, or Data API settings were changed.

## Related current Advisor findings

The current Security Advisor reports two anon-callable SECURITY DEFINER functions in `public`: `can_read_talent_media_object(text)` and `is_talent_publicly_visible(uuid)`. Both currently participate in Storage/RLS public-read policies. Their grants must not be removed unless those policy dependencies are replaced and regression-tested. The 94 authenticated-callable SECURITY DEFINER warnings are a review queue, not proof that all 94 functions are exploitable.

The separate leaked-password-protection warning remains deferred per project instruction.
