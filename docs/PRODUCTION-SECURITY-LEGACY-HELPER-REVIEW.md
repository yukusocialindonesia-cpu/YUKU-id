# Production Security Review — Legacy Professional Helper

Date: 2026-12-23  
Scope: read-only inspection of Supabase Production project `sbqvltqzzcsqzijgumld`.

## Finding

Production contains `private.is_active_approved_professional_provider(uuid)`, a `SECURITY DEFINER` SQL function with an empty `search_path`. It returns whether an arbitrary supplied user UUID belongs to an active account with an approved `talent_profiles` row. Despite its name, it checks the legacy Talent profile table, not `professional_provider_profiles`.

Production currently grants EXECUTE to `anon` and `authenticated`. The historical migration that created the helper also grants those roles after first revoking them. That migration initially used the helper in the public professional-service listing policy.

## Dependency status

The helper is no longer the current public catalogue gate. Later migrations replaced the policy with `private.professional_provider_has_public_listing(uuid)`, and the current policy contract test asserts that the public policy uses that professional-provider helper. Current Production RLS policy inspection likewise identifies `professional_provider_has_public_listing` as the public professional listing gate.

This means the earlier statement that the helper had no historical policy caller was incomplete: it did have a historical caller, which was subsequently replaced. No current RLS dependency was found. Frontend/client RPC references and Data API schema exposure still need confirmation before revoking grants.

## Risk and qualification

If the `private` schema is exposed through PostgREST, the helper may provide a boolean legacy Talent approval-status oracle for arbitrary user UUIDs. SQL inspection alone did not establish whether `private` is included in the Data API Exposed Schemas setting. This function is not one of the two current Supabase Advisor anon SECURITY DEFINER findings, which are in `public`.

The current grants are unnecessary for the known current RLS policy path because that path now calls `professional_provider_has_public_listing`. However, do not revoke until the Data API Exposed Schemas setting and client-side RPC usage have been checked.

## Next action

1. Check Supabase Dashboard → Project Settings → API → Exposed schemas and confirm whether `private` is exposed.
2. Search all frontend/client code for RPC calls to `is_active_approved_professional_provider`.
3. If `private` is exposed or any client call exists, verify whether it is intentional. If no supported caller remains, add a forward-only migration revoking EXECUTE from `anon` and `authenticated`; retain trusted-role access only if required.
4. Keep the current `professional_provider_has_public_listing` helper and public listing policy unchanged; regression-test anonymous catalogue reads.

Do not revoke grants directly from Production based solely on this review. No Production grants, policies, functions, or Data API settings were changed.

## Related current Advisor findings

The current Security Advisor reports two anon-callable SECURITY DEFINER functions in `public`: `can_read_talent_media_object(text)` and `is_talent_publicly_visible(uuid)`. Both currently participate in Storage/RLS public-read policies. Their grants must not be removed unless those policy dependencies are replaced and regression-tested. The 94 authenticated-callable SECURITY DEFINER warnings are a review queue, not proof that all 94 functions are exploitable.

The separate leaked-password-protection warning remains deferred per project instruction.
