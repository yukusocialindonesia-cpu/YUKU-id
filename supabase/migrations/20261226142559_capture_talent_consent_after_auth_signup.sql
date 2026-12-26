CREATE TRIGGER trg_capture_yuku_signup_consent_on_metadata_update AFTER UPDATE OF raw_user_meta_data ON auth.users FOR EACH ROW EXECUTE FUNCTION public.capture_yuku_signup_consent();
