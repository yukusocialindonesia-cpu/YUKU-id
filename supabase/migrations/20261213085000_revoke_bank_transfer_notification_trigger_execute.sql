-- This function is an AFTER UPDATE trigger handler, not a client-facing RPC.
-- PostgreSQL invokes it through trg_notify_bank_transfer_proof_rejected.
-- Keep trigger execution intact while removing direct API execution grants.
REVOKE ALL ON FUNCTION public.notify_bank_transfer_proof_rejected()
  FROM PUBLIC, anon, authenticated;
