-- Production history reconciliation marker.
-- The professional order foreign-key indexes and active-account guards are
-- already recreated by the existing FK-index and Professional lifecycle
-- migrations in this repository and were verified against Production.
-- Keep this version to match the applied Production history; do not duplicate
-- the indexes or rewrite the RPCs a second time.
DO $migration$
BEGIN
  NULL;
END
$migration$;
