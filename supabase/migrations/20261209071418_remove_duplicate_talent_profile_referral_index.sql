-- Remove the redundant non-unique index on talent_profiles.referral_code.
-- The UNIQUE constraint talent_profiles_referral_code_key already provides
-- the same B-tree lookup capability while enforcing referral-code uniqueness.
DROP INDEX IF EXISTS public.idx_talent_profiles_referral_code;
