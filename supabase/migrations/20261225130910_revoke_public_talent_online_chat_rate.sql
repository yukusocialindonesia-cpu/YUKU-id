-- Reassert the public Talent column boundary in Production.
-- online_chat_rate is a legacy internal booking field; public customers use
-- the single public hourly_rate. Keep authenticated owner/Admin access intact.
begin;

revoke select (online_chat_rate)
  on table public.talent_profiles
  from anon, public;

commit;
