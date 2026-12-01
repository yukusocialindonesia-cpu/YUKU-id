-- The legacy numbered migration 40_talent_management_hybrid.sql sorts after
-- timestamped migrations in a clean Supabase replay. Several later timestamped
-- migrations create functions/triggers that depend on these columns first.
-- Add the two columns needed by those early dependencies here; migration 40
-- remains responsible for the remaining review metadata and policies.
ALTER TABLE public.talent_services
  ADD COLUMN IF NOT EXISTS approval_status TEXT NOT NULL DEFAULT 'approved'
    CHECK (approval_status IN ('pending','approved','rejected','disabled_by_admin')),
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;

-- Match the legacy migration's insert behavior after grandfathering existing rows.
ALTER TABLE public.talent_services
  ALTER COLUMN approval_status SET DEFAULT 'pending';
