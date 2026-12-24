CREATE INDEX IF NOT EXISTS idx_ccd_admin_user_id ON public.customer_cancellation_case_decisions (admin_user_id);
CREATE INDEX IF NOT EXISTS idx_far_booking_id ON public.financial_adjustments_reversals (booking_id);
CREATE INDEX IF NOT EXISTS idx_far_original_talent_earning_id ON public.financial_adjustments_reversals (original_talent_earning_id);
CREATE INDEX IF NOT EXISTS idx_far_refund_id ON public.financial_adjustments_reversals (refund_id);
CREATE INDEX IF NOT EXISTS idx_far_talent_id ON public.financial_adjustments_reversals (talent_id);
CREATE INDEX IF NOT EXISTS idx_promotions_created_by ON public.promotions (created_by);
CREATE INDEX IF NOT EXISTS idx_referral_relationships_referrer_id ON public.referral_relationships (referrer_id);
CREATE INDEX IF NOT EXISTS idx_referral_rewards_relationship_id ON public.referral_rewards (referral_relationship_id);
CREATE INDEX IF NOT EXISTS idx_reports_reported_user_id ON public.reports_complaints (reported_user_id);
CREATE INDEX IF NOT EXISTS idx_reports_reporter_id ON public.reports_complaints (reporter_id);
CREATE INDEX IF NOT EXISTS idx_reports_resolved_by_admin_id ON public.reports_complaints (resolved_by_admin_id);
CREATE INDEX IF NOT EXISTS idx_reviews_customer_id ON public.reviews (customer_id);
CREATE INDEX IF NOT EXISTS idx_tict_reviewed_by ON public.talent_identity_change_requests (reviewed_by);
CREATE INDEX IF NOT EXISTS idx_tict_talent_id ON public.talent_identity_change_requests (talent_id);
CREATE INDEX IF NOT EXISTS idx_tscl_changed_by ON public.talent_service_change_log (changed_by);
CREATE INDEX IF NOT EXISTS idx_tscl_talent_id ON public.talent_service_change_log (talent_id);
CREATE INDEX IF NOT EXISTS idx_tscl_talent_service_id ON public.talent_service_change_log (talent_service_id);
CREATE INDEX IF NOT EXISTS idx_talent_services_reviewed_by ON public.talent_services (reviewed_by);
CREATE INDEX IF NOT EXISTS idx_user_identities_verified_by_admin_id ON public.user_identities (verified_by_admin_id);

-- QRIS tables are introduced later in timestamp order by 20261124165700.
-- Their Production foreign-key indexes are replayed after that foundation.
