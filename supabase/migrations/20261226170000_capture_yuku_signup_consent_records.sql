CREATE TABLE IF NOT EXISTS public.user_consent_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  terms_version text NOT NULL,
  privacy_version text NOT NULL,
  age18_declared boolean NOT NULL,
  accepted_at timestamptz NOT NULL DEFAULT now(),
  source text NOT NULL DEFAULT 'signup',
  CONSTRAINT user_consent_records_version_pair_unique UNIQUE (user_id, terms_version, privacy_version),
  CONSTRAINT user_consent_records_source_check CHECK (source IN ('signup','talent_onboarding'))
);

CREATE INDEX IF NOT EXISTS idx_user_consent_records_user_accepted
  ON public.user_consent_records(user_id, accepted_at DESC);

ALTER TABLE public.user_consent_records ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.user_consent_records FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.user_consent_records TO service_role;

CREATE OR REPLACE FUNCTION public.capture_yuku_signup_consent()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_meta jsonb;
BEGIN
  v_meta := COALESCE(NEW.raw_user_meta_data, '{}'::jsonb);

  IF v_meta->>'yuku_terms_accepted' = 'true'
     AND v_meta->>'yuku_age18_declared' = 'true'
     AND v_meta->>'yuku_terms_version' = '2026-11'
     AND v_meta->>'yuku_privacy_version' = '2026-11'
  THEN
    INSERT INTO public.user_consent_records (
      user_id, terms_version, privacy_version, age18_declared, source
    )
    VALUES (
      NEW.id,
      '2026-11',
      '2026-11',
      true,
      CASE
        WHEN v_meta->>'onboarding_intent' = 'talent' THEN 'talent_onboarding'
        ELSE 'signup'
      END
    )
    ON CONFLICT (user_id, terms_version, privacy_version) DO NOTHING;
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.capture_yuku_signup_consent() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_capture_yuku_signup_consent ON auth.users;
CREATE TRIGGER trg_capture_yuku_signup_consent
AFTER INSERT OR UPDATE OF raw_user_meta_data ON auth.users
FOR EACH ROW
EXECUTE FUNCTION public.capture_yuku_signup_consent();

COMMENT ON TABLE public.user_consent_records IS
  'Immutable server-timestamped record of accepted YUKU terms, privacy policy and 18+ declaration. New policy versions create new records.';
