# Manifest kandidat migration yang belum cocok — 13 Desember 2026

Target: Supabase Production `sbqvltqzzcsqzijgumld`; repository `YUKU-id`; branch audit `chore/align-verified-migration-versions-2026-12-13`.

## Ringkasan setelah 55 rename terverifikasi

- History remote: 258
- File SQL lokal: 241
- Remote version dengan prefix file lokal yang sama: 110
- Remote version tanpa prefix lokal yang sama: 148
- Kandidat satu-lawan-satu berdasarkan nama deskriptif tetapi prefix versinya berbeda: 74
- History tanpa kandidat nama lokal: 61
- History dengan kandidat ambigu (nama duplikat di remote atau file lokal): 18

Pemetaan nama hanya kandidat untuk investigasi. Ini bukan bukti checksum SQL, bukan izin replay, dan bukan dasar untuk migration repair.

## A. Nama unik tetapi version prefix berbeda (74)

| Remote version | Recorded name | Local candidate | Local prefix |
|---|---|---|---|
| `20261117181023` | `yuku_08_grant_additional_features` | `08_grant_additional_features.sql` | `08` |
| `20261121081430` | `48_admin_access_foundation` | `48_admin_access_foundation.sql` | `48` |
| `20261121081509` | `49_scoped_admin_rls_policies` | `49_scoped_admin_rls_policies.sql` | `49` |
| `20261121081528` | `54_minimal_admin_read_rpcs_and_core_rls` | `54_minimal_admin_read_rpcs_and_core_rls.sql` | `54` |
| `20261121081531` | `55_admin_module_label_rpcs` | `55_admin_module_label_rpcs.sql` | `55` |
| `20261126123841` | `20261126120000_professional_services_taxonomy` | `20261126120000_professional_services_taxonomy.sql` | `20261126120000` |
| `20261126123843` | `20261126133000_professional_talent_services` | `20261126133000_professional_talent_services.sql` | `20261126133000` |
| `20261126123845` | `20261126143000_professional_service_applications` | `20261126143000_professional_service_applications.sql` | `20261126143000` |
| `20261126123847` | `20261126153000_admin_review_professional_service_application` | `20261126153000_admin_review_professional_service_application.sql` | `20261126153000` |
| `20261126123849` | `20261126162000_enforce_professional_service_delivery_modes` | `20261126162000_enforce_professional_service_delivery_modes.sql` | `20261126162000` |
| `20261126123851` | `20261126173000_suspend_listing_when_application_needs_action` | `20261126173000_suspend_listing_when_application_needs_action.sql` | `20261126173000` |
| `20261126123855` | `20261126182000_professional_service_application_notifications` | `20261126182000_professional_service_application_notifications.sql` | `20261126182000` |
| `20261126123857` | `20261126183000_professional_service_application_status_history` | `20261126183000_professional_service_application_status_history.sql` | `20261126183000` |
| `20261126123932` | `grant_professional_service_data_api_roles` | `20261126190000_grant_professional_service_data_api_roles.sql` | `20261126190000` |
| `20261126124016` | `fix_professional_listing_public_account_gate` | `20261127000000_fix_professional_listing_public_account_gate.sql` | `20261127000000` |
| `20261126124312` | `20261126160000_harden_professional_service_application_security` | `20261126160000_harden_professional_service_application_security.sql` | `20261126160000` |
| `20261126124314` | `20261126175000_allow_super_admin_professional_service_review` | `20261126175000_allow_super_admin_professional_service_review.sql` | `20261126175000` |
| `20261126124323` | `20261126235800_allow_super_admin_professional_document_review` | `20261126235800_allow_super_admin_professional_document_review.sql` | `20261126235800` |
| `20261126124325` | `20261127000200_restrict_professional_document_uploads` | `20261127000200_restrict_professional_document_uploads.sql` | `20261127000200` |
| `20261126124423` | `harden_professional_application_revision_attestation_fields` | `20261127001000_harden_professional_application_revision_attestation_fields.sql` | `20261127001000` |
| `20261127181241` | `persist_customer_ktp_selfie_path` | `20261127170000_persist_customer_ktp_selfie_path.sql` | `20261127170000` |
| `20261127195318` | `scope_admin_notifications_and_private_booking_chat` | `20261127001100_scope_admin_notifications_and_private_booking_chat.sql` | `20261127001100` |
| `20261128063133` | `refine_professional_service_verification_levels` | `20261126185000_refine_professional_service_verification_levels.sql` | `20261126185000` |
| `20261128063158` | `enforce_professional_service_rate_bounds` | `20261126235000_enforce_professional_service_rate_bounds.sql` | `20261126235000` |
| `20261128063605` | `harden_payout_request_insert_access` | `20261126190050_harden_payout_request_insert_access.sql` | `20261126190050` |
| `20261128063634` | `harden_qris_proof_upload_and_trigger_acl` | `20261126230000_harden_qris_proof_upload_and_trigger_acl.sql` | `20261126230000` |
| `20261128084707` | `split_public_talent_profile_select_policy` | `69_split_public_talent_profile_select_policy.sql` | `69` |
| `20261128195054` | `yuku_self_hosted_ota` | `20261129100000_yuku_self_hosted_ota.sql` | `20261129100000` |
| `20261129222637` | `allow_self_service_customer_to_talent_transition` | `20261127000900_allow_self_service_customer_to_talent_transition.sql` | `20261127000900` |
| `20261129224908` | `queue_complete_unsubmitted_talent_ktp` | `20261130010000_queue_complete_unsubmitted_talent_ktp.sql` | `20261130010000` |
| `20261130055616` | `20261130070000_simplify_activity_categories_and_allow_multiple_services` | `20261130070000_simplify_activity_categories_and_allow_multiple_services.sql` | `20261130070000` |
| `20261130055618` | `20261130080000_require_talent_availability_for_bookings` | `20261130080000_require_talent_availability_for_bookings.sql` | `20261130080000` |
| `20261130055621` | `20261130090000_prevent_overlapping_talent_bookings` | `20261130090000_prevent_overlapping_talent_bookings.sql` | `20261130090000` |
| `20261130055623` | `20261130100000_enforce_booking_session_start_window` | `20261130100000_enforce_booking_session_start_window.sql` | `20261130100000` |
| `20261130055625` | `20261130110000_prevent_late_talent_cancellation` | `20261130110000_prevent_late_talent_cancellation.sql` | `20261130110000` |
| `20261130055627` | `20261130120000_prevent_late_talent_acceptance` | `20261130120000_prevent_late_talent_acceptance.sql` | `20261130120000` |
| `20261130055629` | `20261130130000_allow_longer_talent_activity_bookings` | `20261130130000_allow_longer_talent_activity_bookings.sql` | `20261130130000` |
| `20261130055632` | `20261130140000_allow_online_and_offline_activity_category_modes` | `20261130140000_allow_online_and_offline_activity_category_modes.sql` | `20261130140000` |
| `20261130055635` | `20261130150000_require_unambiguous_legacy_service_booking` | `20261130150000_require_unambiguous_legacy_service_booking.sql` | `20261130150000` |
| `20261130055641` | `20261130160000_enforce_talent_category_mode_compatibility` | `20261130160000_enforce_talent_category_mode_compatibility.sql` | `20261130160000` |
| `20261130055643` | `20261130170000_enforce_booking_talent_service_mode` | `20261130170000_enforce_booking_talent_service_mode.sql` | `20261130170000` |
| `20261130055645` | `20261130180000_restore_customer_profile_capability_guard` | `20261130180000_restore_customer_profile_capability_guard.sql` | `20261130180000` |
| `20261130055648` | `20261130190000_authorize_booking_by_profile_capability` | `20261130190000_authorize_booking_by_profile_capability.sql` | `20261130190000` |
| `20261130060948` | `grant_public_talent_minimum_booking_hours_after_column_creation` | `20261130075000_grant_public_talent_minimum_booking_hours_after_column_creation.sql` | `20261130075000` |
| `20261201084211` | `super_admin_bulk_customer_talent_cleanup` | `72_super_admin_bulk_customer_talent_cleanup.sql` | `72` |
| `20261201090910` | `super_admin_single_account_cleanup` | `73_super_admin_single_account_cleanup.sql` | `73` |
| `20261201104752` | `yuku_online_offline_activity_categories` | `74_yuku_online_offline_activity_categories.sql` | `74` |
| `20261201124643` | `resync_talent_mode_when_category_rules_change` | `20261201125500_resync_talent_mode_when_category_rules_change.sql` | `20261201125500` |
| `20261201124935` | `talent_global_booking_availability` | `20261201131000_talent_global_booking_availability.sql` | `20261201131000` |
| `20261201150935` | `grant_public_talent_hourly_rate_for_detail` | `20261201130000_grant_public_talent_hourly_rate_for_detail.sql` | `20261201130000` |
| `20261206013117` | `talent_onboarding_retry_and_ktp_nik_guard` | `76_talent_onboarding_retry_and_ktp_nik_guard.sql` | `76` |
| `20261206013122` | `finalize_talent_profile_visibility_policy` | `77_finalize_talent_profile_visibility_policy.sql` | `77` |
| `20261206155704` | `yuku_ota_platform_scoping` | `20261206180000_yuku_ota_platform_scoping.sql` | `20261206180000` |
| `20261206155909` | `yuku_ota_shared_native_track` | `20261206193000_yuku_ota_shared_native_track.sql` | `20261206193000` |
| `20261207095845` | `add_android_header_logo_branding` | `78_add_android_header_logo_branding.sql` | `78` |
| `20261207113020` | `add_home_appearance_settings` | `20261207090000_add_home_appearance_settings.sql` | `20261207090000` |
| `20261207114537` | `add_home_background_position` | `20261207130000_add_home_background_position.sql` | `20261207130000` |
| `20261207115513` | `add_home_background_photo_framing` | `20261207190000_add_home_background_photo_framing.sql` | `20261207190000` |
| `20261208140707` | `add_home_hero_layout_controls` | `20261208170000_add_home_hero_layout_controls.sql` | `20261208170000` |
| `20261208211948` | `81_admin_and_financial_guard_hardening` | `81_admin_and_financial_guard_hardening.sql` | `81` |
| `20261208211951` | `82_restore_professional_application_revision_guard` | `82_restore_professional_application_revision_guard.sql` | `82` |
| `20261208211953` | `83_lock_verified_identity_selfie` | `83_lock_verified_identity_selfie.sql` | `83` |
| `20261208211954` | `84_remove_bulk_account_cleanup` | `84_remove_bulk_account_cleanup.sql` | `84` |
| `20261208212652` | `20261205090000_restrict_community_posting_to_approved_talents` | `20261205090000_restrict_community_posting_to_approved_talents.sql` | `20261205090000` |
| `20261209015041` | `align_affiliate_reward_fallback_with_admin_settings` | `20261209180000_align_affiliate_reward_fallback_with_admin_settings.sql` | `20261209180000` |
| `20261209065237` | `remove_duplicate_activity_category_policies` | `86_remove_duplicate_activity_category_policies.sql` | `86` |
| `20261209065252` | `remove_redundant_professional_provider_admin_read_policy` | `87_remove_redundant_professional_provider_admin_read_policy.sql` | `87` |
| `20261209065309` | `consolidate_professional_provider_profile_select_policy` | `88_consolidate_professional_provider_profile_select_policy.sql` | `88` |
| `20261209181206` | `hide_deleted_accounts_from_community` | `20261210120000_hide_deleted_accounts_from_community.sql` | `20261210120000` |
| `20261209182923` | `community_member_delete_content` | `20261210130000_community_member_delete_content.sql` | `20261210130000` |
| `20261210212809` | `guard_admin_talent_approval_account_status` | `89_guard_admin_talent_approval_account_status.sql` | `89` |
| `20261211011647` | `notify_refund_processed_on_insert` | `90_notify_refund_processed_on_insert.sql` | `90` |
| `20261211122019` | `notify_bank_transfer_proof_rejected` | `91_notify_bank_transfer_proof_rejected.sql` | `91` |
| `20261211122446` | `route_new_booking_notifications_to_scoped_admins` | `20261211130000_route_new_booking_notifications_to_scoped_admins.sql` | `20261211130000` |

## B. Tidak ditemukan kandidat nama lokal (61)

| Remote version | Recorded name |
|---|---|
| `20261117221618` | `41_security_hardening_function_execute_cleanup` |
| `20261117221626` | `security_harden_function_execute_privileges` |
| `20261117221638` | `security_harden_public_security_definers` |
| `20261117221711` | `security_harden_promotions_trigger_search_path` |
| `20261117221742` | `tighten_security_definer_public_access` |
| `20261117221941` | `harden_refund_insert_ownership_guard` |
| `20261117222112` | `restore_payout_dispute_guard_trigger` |
| `20261117223751` | `yuku_admin_verification_audit_trail` |
| `20261117223826` | `yuku_admin_payout_audit_trail` |
| `20261117232119` | `refund_ledger_reversal_and_idempotency_guard_20261118` |
| `20261117232240` | `add_secure_talent_payout_request_rpc_20261118` |
| `20261118041702` | `remove_duplicate_refund_provider_index_20261118` |
| `20261118041712` | `tighten_public_talent_visibility_rpc_20261118` |
| `20261118074837` | `recreate_hero_slides_match_app_schema` |
| `20261118075100` | `create_hero_bucket_match_staging` |
| `20261118075952` | `harden_payout_reports_customer_cancellation` |
| `20261118083617` | `grant_anon_execute_is_admin` |
| `20261118083836` | `grant_anon_execute_is_talent_publicly_visible` |
| `20261118084050` | `grant_authenticated_execute_is_talent_publicly_visible` |
| `20261118085044` | `seed_activity_categories_from_staging` |
| `20261118091131` | `allow_ktp_review_without_manual_nik` |
| `20261118163142` | `create_booking_enforce_category_mode_and_approved_services` |
| `20261119050058` | `add_booking_status_history_trigger_20261119` |
| `20261119050104` | `move_extensions_to_extensions_schema_20261119` |
| `20261119050111` | `storage_owner_delete_policies_and_avatar_limit_20261119` |
| `20261119050122` | `add_missing_foreign_key_indexes_20261119` |
| `20261119050505` | `add_site_branding_and_branding_bucket_20261119` |
| `20261119145643` | `require_approved_service_for_public_talent_visibility` |
| `20261119150818` | `separate_talent_profile_approval` |
| `20261120154123` | `notifications_realtime_publication` |
| `20261120165901` | `restrict_notification_trigger_function_execute` |
| `20261120185544` | `enable_pg_net_for_push_webhook` |
| `20261121115043` | `fix_payout_number_length` |
| `20261126124333` | `restore_private_active_provider_gate_after_policy_hardening` |
| `20261127181622` | `preserve_legacy_verified_customer_identity` |
| `20261128063816` | `restrict_booking_chat_by_status_and_message_integrity` |
| `20261128064210` | `scope_admin_summary_rpcs_production` |
| `20261128064245` | `narrow_scoped_admin_booking_trigger_bypass_production` |
| `20261128064303` | `restrict_admin_authorization_rpc_to_authenticated` |
| `20261128064343` | `restore_authenticated_qris_admin_review_access` |
| `20261129072555` | `20261129073000_revoke_anon_admin_helper_rpc_execution` |
| `20261129073445` | `restore_professional_provider_profiles_api_grants` |
| `20261129123847` | `grant_anon_execute_authz_policy_helpers` |
| `20261129225430` | `simplify_talent_ktp_review_requirements` |
| `20261129225712` | `use_current_role_for_ktp_selfie_validation` |
| `20261201091351` | `grant_service_role_account_preflight_access` |
| `20261201092048` | `grant_service_role_single_account_preflight_profile_access` |
| `20261201093625` | `fix_account_purge_cascade_dependencies` |
| `20261201094554` | `preserve_qris_audit_logs_on_submission_purge` |
| `20261201094722` | `preserve_booking_history_when_talent_service_is_purged` |
| `20261201094915` | `allow_booking_service_reference_null_on_service_purge` |
| `20261201095145` | `preserve_booking_talent_identity_on_account_purge` |
| `20261201095302` | `allow_booking_talent_reference_null_on_profile_purge` |
| `20261201095417` | `allow_booking_talent_reference_null_on_profile_purge_v2` |
| `20261201100644` | `preserve_qris_audit_logs_when_booking_is_purged` |
| `20261201110746` | `add_two_offline_activity_categories` |
| `20261206070001` | `secure_talent_services_internal_reads` |
| `20261206072725` | `restrict_talent_services_column_select` |
| `20261208093330` | `grant_talent_profiles_minimum_booking_hours_update` |
| `20261209013644` | `gps_discovery_security_and_location_freshness` |
| `20261209181504` | `hide_legacy_orphaned_community_content` |

## C. Kandidat ambigu (18)

| Remote version | Recorded name | Local candidates |
|---|---|---|
| `20261121081549` | `62_scoped_admin_trigger_guard_hardening` | `70_scoped_admin_trigger_guard_hardening.sql` |
| `20261130055614` | `70_scoped_admin_trigger_guard_hardening` | `70_scoped_admin_trigger_guard_hardening.sql` |
| `20261126123853` | `20261126180000_require_professional_verification_attestation` | `20261126180000_require_professional_verification_attestation.sql` |
| `20261126124316` | `20261126180000_require_professional_verification_attestation` | `20261126180000_require_professional_verification_attestation.sql` |
| `20261126123859` | `20261126184000_guard_professional_service_provider_eligibility` | `20261126184000_guard_professional_service_provider_eligibility.sql` |
| `20261126124319` | `20261126184000_guard_professional_service_provider_eligibility` | `20261126184000_guard_professional_service_provider_eligibility.sql` |
| `20261126123903` | `20261126235700_require_active_account_for_professional_listings` | `20261126235700_require_active_account_for_professional_listings.sql` |
| `20261126124320` | `20261126235700_require_active_account_for_professional_listings` | `20261126235700_require_active_account_for_professional_listings.sql` |
| `20261127181144` | `talent_custom_social_experience_services` | `20261127003000_talent_custom_social_experience_services.sql`, `20261127005500_talent_custom_social_experience_services.sql` |
| `20261127192612` | `stop_leaking_internal_report_notes` | `20261127001050_stop_leaking_internal_report_notes.sql`, `20261127192612_stop_leaking_internal_report_notes.sql` |
| `20261127192633` | `preserve_sanctioned_account_status_on_talent_review` | `20261127150000_preserve_sanctioned_account_status_on_talent_review.sql`, `20261127192633_preserve_sanctioned_account_status_on_talent_review.sql` |
| `20261128050826` | `make_talent_media_objects_immutable` | `20261127001300_make_talent_media_objects_immutable.sql`, `20261128050826_make_talent_media_objects_immutable.sql` |
| `20261128050831` | `limit_public_talent_profile_columns` | `20261127000300_limit_public_talent_profile_columns.sql`, `20261128050831_limit_public_talent_profile_columns.sql` |
| `20261129230456` | `require_selfie_for_all_identity_reviews` | `20261130030000_require_selfie_for_all_identity_reviews.sql` |
| `20261129230748` | `require_selfie_for_all_identity_reviews` | `20261130030000_require_selfie_for_all_identity_reviews.sql` |
| `20261208213312` | `20261209000100_community_posting_requires_talent_role` | `20261209000100_community_posting_requires_talent_role.sql` |
| `20261208213623` | `20261209000100_community_posting_requires_talent_role` | `20261209000100_community_posting_requires_talent_role.sql` |
| `20261209022552` | `secure_booking_status_transitions` | `20261209022552_secure_booking_status_transitions.sql`, `85_secure_booking_status_transitions.sql` |

## Tindakan

1. Untuk kategori A, verifikasi blob historis dan commit yang memperkenalkan migration sebelum memindahkan nama.
2. Untuk kategori B, pulihkan SQL dari commit, PR, artefak deploy, atau backup yang tepercaya; jangan membuat placeholder.
3. Untuk kategori C, telusuri migration yang duplicate/superseded dan buktikan mana yang benar-benar pernah dieksekusi.
4. Jangan mengedit file migration yang sudah diterapkan; perubahan setelah penerapan harus menjadi migration baru yang terpisah.
5. Jangan menjalankan `db push`, `migration repair`, `db reset`, atau SQL DDL pada Production.

Tidak ada database atau konfigurasi Production yang diubah saat membuat manifest ini.
