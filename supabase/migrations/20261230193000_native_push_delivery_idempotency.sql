-- Claim each native push notification/device pair before contacting FCM.
-- The unique notification/token hash pair makes repeated webhook deliveries idempotent.
ALTER TABLE public.yuku_native_push_deliveries
  ADD COLUMN IF NOT EXISTS claim_token uuid,
  ADD COLUMN IF NOT EXISTS claimed_at timestamptz;

CREATE OR REPLACE FUNCTION public.claim_yuku_native_push_delivery(
  p_notification_id uuid,
  p_user_id uuid,
  p_token_hash text,
  p_claim_token uuid
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_claimed boolean := false;
BEGIN
  IF p_notification_id IS NULL
     OR p_user_id IS NULL
     OR p_claim_token IS NULL
     OR p_token_hash !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'Invalid native push delivery claim.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.notifications n
    WHERE n.id = p_notification_id
      AND n.user_id = p_user_id
  ) THEN
    RETURN false;
  END IF;

  INSERT INTO public.yuku_native_push_deliveries (
    notification_id,
    user_id,
    token_hash,
    status,
    attempt_count,
    claim_token,
    claimed_at,
    created_at,
    updated_at
  )
  VALUES (
    p_notification_id,
    p_user_id,
    p_token_hash,
    'pending',
    1,
    p_claim_token,
    now(),
    now(),
    now()
  )
  ON CONFLICT (notification_id, token_hash) DO UPDATE
    SET status = 'pending',
        attempt_count = public.yuku_native_push_deliveries.attempt_count + 1,
        claim_token = EXCLUDED.claim_token,
        claimed_at = now(),
        error_code = NULL,
        updated_at = now()
    WHERE public.yuku_native_push_deliveries.status = 'failed'
       OR (
         public.yuku_native_push_deliveries.status = 'pending'
         AND (
           public.yuku_native_push_deliveries.claimed_at IS NULL
           OR public.yuku_native_push_deliveries.claimed_at < now() - interval '2 minutes'
         )
       )
  RETURNING true INTO v_claimed;

  RETURN COALESCE(v_claimed, false);
END;
$function$;

REVOKE ALL ON FUNCTION public.claim_yuku_native_push_delivery(uuid, uuid, text, uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_yuku_native_push_delivery(uuid, uuid, text, uuid)
  TO service_role;

COMMENT ON FUNCTION public.claim_yuku_native_push_delivery(uuid, uuid, text, uuid) IS
  'Claims one native push per notification/device token hash; only failed or stale pending claims may retry.';
