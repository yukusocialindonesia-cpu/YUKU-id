-- Restore the Production-owned orders table before account-management grants.
-- This table is used by the account preflight Edge Function and is not created
-- by the timestamped migration history on a clean replay.

CREATE TABLE IF NOT EXISTS public.orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  total numeric NOT NULL DEFAULT 0,
  status text DEFAULT 'pending',
  created_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_orders_user_id
  ON public.orders USING btree (user_id);

ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS account_status_active_guard ON public.orders;
CREATE POLICY account_status_active_guard
  ON public.orders
  FOR ALL
  TO authenticated
  USING (private.is_current_user_active())
  WITH CHECK (private.is_current_user_active());

DROP POLICY IF EXISTS "users read own orders" ON public.orders;
CREATE POLICY "users read own orders"
  ON public.orders
  FOR SELECT
  TO public
  USING ((SELECT auth.uid()) = user_id);

DROP TRIGGER IF EXISTS trg_guard_active_account_write ON public.orders;
CREATE TRIGGER trg_guard_active_account_write
  BEFORE INSERT OR UPDATE OR DELETE ON public.orders
  FOR EACH ROW
  EXECUTE FUNCTION private.guard_active_account_write();

GRANT SELECT ON TABLE public.orders TO service_role;
