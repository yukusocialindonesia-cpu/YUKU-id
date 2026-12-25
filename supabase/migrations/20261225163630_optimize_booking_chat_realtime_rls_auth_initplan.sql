-- Production history reconciliation marker.
-- Booking chat participant/read-recipient policies already use statement-level
-- (SELECT auth.uid()) identity evaluation and the Activity-only booking-kind
-- boundary in the existing chat migrations. Production policy definitions
-- were verified to match. No additional DDL is needed here.
DO $migration$
BEGIN
  NULL;
END
$migration$;
