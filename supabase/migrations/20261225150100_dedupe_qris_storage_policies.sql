-- Remove three exact duplicate QRIS Storage policies.
-- The retained Finance policies have identical role scope and predicates.
-- This changes no effective access: duplicate permissive policies are OR-combined.
BEGIN;

DROP POLICY IF EXISTS qris_display_admin_upload ON storage.objects;
DROP POLICY IF EXISTS qris_display_admin_update ON storage.objects;
DROP POLICY IF EXISTS qris_proof_read_owner_or_admin ON storage.objects;

COMMIT;
