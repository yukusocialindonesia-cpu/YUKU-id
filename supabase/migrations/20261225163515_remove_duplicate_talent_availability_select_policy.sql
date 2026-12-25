-- Production history reconciliation marker.
-- The final scoped anon/authenticated availability SELECT policies are already
-- recreated by the earlier split-policy migrations in this repository and
-- were verified against Production. No additional DDL is needed here.
DO $migration$
BEGIN
  NULL;
END
$migration$;
