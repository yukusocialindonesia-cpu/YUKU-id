
-- The account-management Edge Function uses the service-role client for scoped,
-- server-side eligibility checks. BypassRLS does not replace table privileges.
grant select on table
  public.bookings,
  public.payments,
  public.payout_requests,
  public.refunds,
  public.reports_complaints,
  public.referral_rewards,
  public.talent_affiliate_earnings,
  public.talent_earnings,
  public.payout_earnings_allocations,
  public.referral_relationships,
  public.user_identities,
  public.qris_payment_submissions,
  public.orders,
  public.customer_cancellation_cases
to service_role;

-- Single-account cleanup records its completion state on the existing audit row.
grant select, update on table public.admin_audit_logs to service_role;
