-- Keep this historical migration self-contained for clean/preview replays.
-- Later migrations move the helper into the private schema and replace this
-- policy, but this point in the migration history still needs the public helper.
CREATE OR REPLACE FUNCTION public.is_talent_publicly_visible(p_talent_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.users u
    JOIN public.user_identities ui ON ui.id = u.id
    JOIN public.talent_profiles tp ON tp.id = u.id
    WHERE u.id = p_talent_id
      AND u.role = 'talent'::public.user_role_type
      AND u.account_status = 'active'::public.account_status_type
      AND u.is_verified_18 IS TRUE
      AND ui.ktp_verification_status = 'verified'::public.ktp_status_type
      AND tp.is_approved IS TRUE
      AND EXISTS (
        SELECT 1
        FROM public.talent_services ts
        WHERE ts.talent_id = p_talent_id
          AND ts.approval_status = 'approved'
          AND ts.is_active IS TRUE
      )
  );
$function$;

REVOKE ALL ON FUNCTION public.is_talent_publicly_visible(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_talent_publicly_visible(uuid)
  TO anon, authenticated, service_role;

-- Preserve anonymous discovery while removing the legacy unrestricted schedule policy.
-- Public visitors may read availability only for fully verified/publicly visible Talents.
-- Owners and authorized Talent admins retain access to their own/private schedules.
DROP POLICY IF EXISTS talent_availability_select_visible
  ON public.talent_availability;

CREATE POLICY talent_availability_select_visible
ON public.talent_availability
FOR SELECT
TO anon, authenticated
USING (
  talent_id = (SELECT auth.uid())
  OR public.has_admin_permission('talent')
  OR public.is_talent_publicly_visible(talent_id)
);

COMMENT ON POLICY talent_availability_select_visible
ON public.talent_availability IS
'Public visitors may read availability only for publicly visible Talents; owners and authorized Talent admins may read their own/private schedules.';
