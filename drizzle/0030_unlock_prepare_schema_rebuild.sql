DROP TRIGGER IF EXISTS `audit_events_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `audit_events_no_update`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `audit_events_v17_unsigned_quote_marker_sealed`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `commerce_orders_consume_quote_after_insert`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `commerce_orders_dealer_lane_insert`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `commerce_orders_immutable_identity`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `commerce_orders_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `commerce_orders_non_demo_authorization_outcome_binding`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `commerce_orders_non_demo_hold_requested_binding`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `commerce_orders_non_demo_initial_state`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `commerce_orders_non_demo_phase_outcome_binding`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `commerce_orders_provider_references_set_once`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `commerce_orders_quote_binding_insert`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `commerce_orders_reference_shape`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `commerce_orders_reference_shape_insert`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `commerce_orders_status_transition`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `commerce_quotes_account_scope_insert`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `commerce_quotes_account_scope_update`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `commerce_quotes_dealer_storage_insert`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `commerce_quotes_group_buy_item_after_expiry`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `commerce_quotes_group_buy_item_after_used`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `commerce_quotes_group_buy_member_insert`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `commerce_quotes_group_buy_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `commerce_quotes_identity_immutable`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `commerce_quotes_offer_scope_insert`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `commerce_quotes_signature_insert`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `commerce_quotes_signature_update`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `commerce_quotes_signed_scope_insert`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `commerce_quotes_status_binding_update`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `commerce_quotes_v17_unsigned_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `custody_accounts_entity_binding`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `custody_accounts_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `custody_accounts_no_update`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `custody_lot_reversal_workflow_binding`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `custody_lot_transfers_cost_overdraft`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `custody_lot_transfers_domain_binding`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `custody_lot_transfers_exact_release_cost`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `custody_lot_transfers_exchange_sandbox_binding`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `custody_lot_transfers_external_cap`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `custody_lot_transfers_external_cost`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `custody_lot_transfers_lot_status`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `custody_lot_transfers_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `custody_lot_transfers_no_update`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `custody_lot_transfers_non_demo_verified_lot`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `custody_lot_transfers_quantity_overdraft`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `custody_lot_transfers_reversal_match`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `custody_lot_transfers_time_order`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `custody_lot_transfers_warehouse_match`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `exchange_trade_transfer_workflow_binding`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `order_allocation_transfer_workflow_binding`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `custody_movements_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `custody_movements_no_update`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `daily_reconciliations_closed_no_update`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `daily_reconciliations_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `dealer_claim_events_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `dealer_claim_events_no_update`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `dealer_claim_status_insert`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `dealer_claim_status_update`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `dealer_map_events_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `dealer_map_events_no_update`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `eligibility_authorizations_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `eligibility_authorizations_no_update`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `eligibility_case_events_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `eligibility_case_events_no_update`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `eligibility_cases_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `eligibility_cases_no_update`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `eligibility_policy_rules_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `eligibility_policy_rules_no_update`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `exchange_custody_movements_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `exchange_custody_movements_no_update`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `exchange_payment_events_binding`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `exchange_payment_events_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `exchange_payment_events_no_update`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `exchange_settlement_states_immutable_identity`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `exchange_settlement_states_insert_binding`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `exchange_settlement_states_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `exchange_settlement_states_refund_binding`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `exchange_settlement_states_terminal_immutable`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `exchange_settlement_states_transition`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `exchange_trade_receipts_binding`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `exchange_trade_receipts_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `exchange_trade_receipts_no_update`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `exchange_trade_sandbox_actions_binding`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `exchange_trade_sandbox_actions_exception_gate`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `exchange_trade_sandbox_actions_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `exchange_trade_sandbox_actions_no_update`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `exchange_trade_sandbox_exceptions_insert_binding`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `exchange_trade_sandbox_exceptions_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `exchange_trade_sandbox_exceptions_resolution`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `exchange_trade_sandbox_failure_requires_resolution`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `exchange_trade_sandbox_states_insert_binding`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `exchange_trade_sandbox_states_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `exchange_trade_sandbox_states_transition`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `exchange_trade_sandbox_terminal_projection`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `exchange_trade_sandbox_match_projection`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `exchange_trade_timeline_events_binding`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `exchange_trade_timeline_events_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `exchange_trade_timeline_events_no_update`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `exchange_trades_immutable_identity`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `exchange_trades_listing_binding`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `exchange_trades_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `exchange_trades_non_demo_initial_state`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `exchange_trades_non_demo_terminal_evidence`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `exchange_trades_provider_reference_set_once`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `exchange_trades_refund_terminal_evidence`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `exchange_trades_status_transition`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `group_buy_acceptance_actions_binding`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `group_buy_acceptance_actions_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `group_buy_acceptance_actions_no_update`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `group_buy_actions_binding`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `group_buy_actions_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `group_buy_actions_no_update`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `group_buy_campaigns_lock_threshold`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `group_buy_campaigns_new_draft`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `group_buy_campaigns_offer_binding_insert`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `group_buy_campaigns_offer_binding_update`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `group_buy_campaigns_open_binding`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `group_buy_campaigns_status_transition`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `group_buy_campaigns_terms_immutable`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `group_buy_snapshots_binding_insert`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `group_buy_snapshots_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `group_buy_snapshots_transition`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `group_buy_snapshots_warehouse_merchant_insert`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `group_buy_commitments_insert_binding`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `group_buy_commitments_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `group_buy_commitments_transition`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `group_buy_conversion_items_binding_insert`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `group_buy_conversion_items_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `group_buy_conversion_items_transition`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `group_buy_acceptances_binding_insert`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `group_buy_acceptances_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `group_buy_acceptances_transition`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `group_buy_tiers_insert_draft_only`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `group_buy_tiers_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `group_buy_tiers_no_update`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `integration_outbox_attempt_event_record`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `integration_outbox_identity_immutable`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `integration_outbox_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `integration_outbox_payload_insert`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `integration_outbox_status_transition`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `integration_outbox_attempt_events_binding`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `integration_outbox_attempt_events_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `integration_outbox_attempt_events_no_update`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `integration_projection_effects_binding`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `integration_projection_effects_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `integration_projection_effects_no_update`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `integration_webhook_inbox_immutable_identity`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `integration_webhook_inbox_insert_shape_v18`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `integration_webhook_inbox_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `integration_webhook_inbox_sensitive_insert`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `integration_webhook_inbox_status_transition`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `integration_webhook_inbox_transition_shape`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `integration_webhook_inbox_verified_insert`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `inventory_balances_identity_immutable`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `inventory_balances_warehouse_merchant_insert`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `inventory_balances_warehouse_merchant_update`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `jurisdiction_policy_versions_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `jurisdiction_policy_versions_no_update`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_checkpoint_events_binding`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_checkpoint_events_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_checkpoint_events_no_update`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_comparable_class_decisions_binding`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_comparable_class_decisions_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_comparable_class_decisions_no_update`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_comparable_classes_human_approval`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_comparable_classes_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_comparable_classes_no_update`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_feature_snapshot_inputs_binding`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_feature_snapshot_inputs_destination_binding`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_feature_snapshot_inputs_identity_recording_binding`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_feature_snapshot_inputs_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_feature_snapshot_inputs_no_update`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_feature_snapshots_initial_binding`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_feature_snapshots_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_feature_snapshots_status_transition`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_fetch_attempts_binding`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_fetch_attempts_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_fetch_attempts_no_update`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_ingestion_failures_binding`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_ingestion_failures_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_ingestion_failures_no_update`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_ingestion_runs_binding`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_ingestion_runs_immutable_identity`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_ingestion_runs_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_ingestion_runs_status_transition`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_methodology_versions_human_approval`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_methodology_versions_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_methodology_versions_no_update`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_model_evaluation_inputs_binding`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_model_evaluation_inputs_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_model_evaluation_inputs_no_update`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_model_evaluations_initial_binding`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_model_evaluations_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_model_evaluations_status_transition`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_model_promotion_events_binding`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_model_promotion_events_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_model_promotion_events_no_update`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_model_versions_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_model_versions_no_update`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_model_versions_registration`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_model_versions_targets`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_normalized_offers_binding`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_normalized_offers_destination_postal_guard`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_normalized_offers_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_normalized_offers_no_update`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_offer_exclusions_binding`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_offer_exclusions_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_offer_exclusions_no_update`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_outlooks_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_outlooks_no_update`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_prediction_outcomes_binding`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_prediction_outcomes_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_prediction_outcomes_no_update`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_prediction_runs_initial_binding`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_prediction_runs_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_prediction_runs_status_transition`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_predictions_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_predictions_no_update`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_predictions_run_binding`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_product_identity_links_binding`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_product_identity_links_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_product_identity_links_no_update`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_raw_evidence_binding`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_raw_evidence_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_raw_evidence_no_update`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_research_capture_bridge_nonces_clock_guard`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_research_capture_bridge_nonces_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_research_capture_bridge_nonces_no_update`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_research_capture_bridge_nonces_path_guard`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_research_capture_events_chain_guard`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_research_capture_events_clock_guard`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_research_capture_events_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_research_capture_events_no_update`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_research_capture_events_owner_guard`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_research_capture_events_transition_guard`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_research_capture_submissions_clock_guard`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_research_capture_submissions_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_research_capture_submissions_no_update`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_research_capture_submissions_object_guard`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_research_capture_submissions_owner_guard`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_retail_observation_projections_binding`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_retail_observation_projections_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_retail_observation_projections_no_update`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_sku_identity_decisions_binding`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_sku_identity_decisions_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_sku_identity_decisions_no_update`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_sku_identity_decisions_recorded_time_required`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_snapshot_inputs_binding`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_snapshot_inputs_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_snapshot_inputs_no_update`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_snapshot_publications_binding`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_snapshot_publications_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_snapshot_publications_no_update`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_snapshots_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_snapshots_no_update`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_snapshots_scope_insert`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_source_checkpoints_compare_and_swap`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_source_checkpoints_initial_shape`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_source_checkpoints_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_source_independence_assignments_approval`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_source_independence_assignments_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_source_independence_assignments_no_update`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_source_rights_approval_binding`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_source_rights_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_source_rights_no_update`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_source_use_grants_binding`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_source_use_grants_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_source_use_grants_no_update`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_sources_approval_binding`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_sources_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `market_sources_no_update`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `order_allocations_immutable_identity`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `order_allocations_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `order_allocations_non_demo_projection_binding`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `order_allocations_order_binding`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `order_allocations_state_transition`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `payment_events_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `payment_events_no_update`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `payment_events_non_demo_authorization_binding`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `payment_events_non_demo_terminal_binding`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `payment_events_order_binding_insert`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `payout_liabilities_immutable_identity`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `payout_liabilities_insert_binding`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `payout_liabilities_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `payout_liabilities_payout_command_assignment_binding`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `payout_liabilities_release_binding`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `payout_liabilities_status_transition`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `pilot_launch_approvals_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `pilot_launch_approvals_no_update`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `policy_acceptances_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `policy_acceptances_no_update`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `provider_webhook_raw_evidence_binding`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `provider_webhook_raw_evidence_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `provider_webhook_raw_evidence_no_update`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `provider_webhook_rejections_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `provider_webhook_rejections_no_update`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `purchasing_account_members_insert_binding`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `purchasing_account_members_update_binding`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `regulated_role_grants_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `regulated_role_grants_no_update`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `retail_observations_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `retail_observations_no_update`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `sealed_inventory_lot_events_legacy_terminal`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `sealed_inventory_lot_events_monotonic_time`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `sealed_inventory_lot_events_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `sealed_inventory_lot_events_no_legacy_downgrade`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `sealed_inventory_lot_events_no_update`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `sealed_inventory_lot_events_rejected_terminal`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `sealed_inventory_lot_events_time_order`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `sealed_inventory_lots_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `sealed_inventory_lots_no_update`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `sealed_inventory_lots_pack_match`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `team_members_platform_user_length_insert`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `team_members_platform_user_length_update`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `tervory_enrichment_events_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `tervory_enrichment_events_no_update`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `tervory_enrichment_fact_evidence_immutable`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `tervory_enrichment_status_guard`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `tervory_job_events_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `tervory_job_events_no_update`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `tervory_job_write_guard`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `tervory_observation_source_guard`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `tervory_observations_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `tervory_observations_no_update`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `tervory_snapshot_clean_guard`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `tervory_snapshots_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `tervory_snapshots_no_update`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `tervory_jobs_status_guard`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `tervory_reconciliation_exceptions_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `tervory_reconciliation_exceptions_no_update`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `tervory_reconciliation_totals_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `tervory_reconciliation_totals_no_update`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `tervory_reconciliation_source_guard`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `tervory_reconciliations_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `tervory_reconciliations_no_update`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `tervory_source_evidence_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `tervory_source_evidence_no_update`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `tervory_source_files_immutable_identity_update`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `tervory_source_files_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `tervory_source_files_status_guard`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `tervory_source_records_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `tervory_source_records_no_update`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `value_ledger_entries_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `value_ledger_entries_no_update`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `workflow_command_attempt_events_binding`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `workflow_command_attempt_events_monotonic`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `workflow_command_attempt_events_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `workflow_command_attempt_events_no_update`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `workflow_command_attempt_events_sensitive`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `workflow_commands_attempt_queued`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `workflow_commands_attempt_transition`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `workflow_commands_buyback_settlement_aggregate_binding`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `workflow_commands_compensation_binding`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `workflow_commands_exchange_trade_aggregate_binding`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `workflow_commands_immutable_identity`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `workflow_commands_member_payout_aggregate_binding`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `workflow_commands_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `workflow_commands_order_aggregate_binding`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `workflow_commands_payout_foundation_type_binding`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `workflow_commands_predecessor_binding`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `workflow_commands_provider_result_set_once`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `workflow_commands_retry_exhaustion`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `workflow_commands_sensitive_insert`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `workflow_commands_sensitive_update`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `workflow_commands_status_transition`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `workflow_commands_terminal_immutable`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `workflow_commands_transition_shape`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `workflow_domain_projections_binding`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `workflow_domain_projections_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `workflow_domain_projections_no_update`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `workflow_provider_outcomes_binding`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `workflow_provider_outcomes_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `workflow_provider_outcomes_no_update`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `workflow_state_events_command_binding`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `workflow_state_events_exchange_projection_binding`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `workflow_state_events_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `workflow_state_events_no_update`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `workflow_state_events_order_projection_binding`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `workflow_state_events_predecessor`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `workflow_state_events_result_binding`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `workflow_state_events_sensitive`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `workflow_state_events_source_binding`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `workflow_state_events_webhook_v18_binding`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `workflow_webhook_deliveries_binding`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `workflow_webhook_deliveries_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `workflow_webhook_deliveries_no_update`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `workflow_webhook_resolution_events_binding`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `workflow_webhook_resolution_events_no_delete`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `workflow_webhook_resolution_events_no_update`;
--> statement-breakpoint
DROP VIEW IF EXISTS `custody_lot_balances`;
