-- Remove the legacy multi-account deletion RPC. Account cleanup is now strictly one account per request.
DROP FUNCTION IF EXISTS public.purge_bulk_customer_talent_accounts(uuid, uuid[]);
