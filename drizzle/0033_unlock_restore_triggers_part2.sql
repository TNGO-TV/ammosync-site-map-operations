CREATE TRIGGER `market_model_promotion_events_no_delete`
BEFORE DELETE ON `market_model_promotion_events`
BEGIN SELECT RAISE(ABORT, 'market model promotion events are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `market_model_promotion_events_no_update`
BEFORE UPDATE ON `market_model_promotion_events`
BEGIN SELECT RAISE(ABORT, 'market model promotion events are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `market_model_versions_no_delete`
BEFORE DELETE ON `market_model_versions`
BEGIN SELECT RAISE(ABORT, 'market model versions are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `market_model_versions_no_update`
BEFORE UPDATE ON `market_model_versions`
BEGIN SELECT RAISE(ABORT, 'market model versions are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `market_model_versions_registration`
BEFORE INSERT ON `market_model_versions`
WHEN NOT EXISTS (
  SELECT 1
  FROM market_methodology_versions methodology
  JOIN team_members member ON member.id = NEW.registered_by_member_id
  WHERE methodology.id = NEW.methodology_id
    AND methodology.feature_schema_version = NEW.feature_schema_version
    AND methodology.effective_at <= NEW.training_cutoff_at
    AND methodology.created_at <= NEW.training_cutoff_at
    AND member.role = 'OPERATIONS'
    AND member.status = 'ACTIVE'
) OR (
  NEW.model_class <> 'DETERMINISTIC'
  AND NOT EXISTS (
    SELECT 1 FROM market_feature_snapshots feature
    WHERE feature.methodology_id = NEW.methodology_id
      AND feature.feature_schema_version = NEW.feature_schema_version
      AND feature.purpose = 'MODEL_TRAINING'
      AND feature.status = 'SEALED'
      AND feature.data_cutoff_at <= NEW.training_cutoff_at
  )
)
BEGIN SELECT RAISE(ABORT, 'model registration lacks approved methodology, training evidence or Operations authority'); END;
--> statement-breakpoint
CREATE TRIGGER `market_model_versions_targets`
BEFORE INSERT ON `market_model_versions`
WHEN EXISTS (
  SELECT 1 FROM json_each(NEW.targets_json) target
  WHERE target.type <> 'text'
    OR target.value NOT IN ('PRICE_PER_ROUND', 'SHORTAGE_PROBABILITY', 'AVAILABILITY_RATE', 'SUPPLY_PRESSURE')
) OR (
  SELECT COUNT(*) FROM json_each(NEW.targets_json)
) <> (
  SELECT COUNT(DISTINCT target.value) FROM json_each(NEW.targets_json) target
)
BEGIN SELECT RAISE(ABORT, 'model targets must be unique supported shadow-market targets'); END;
--> statement-breakpoint
CREATE TRIGGER `market_normalized_offers_binding`
BEFORE INSERT ON `market_normalized_offers`
WHEN NOT EXISTS (
  SELECT 1
  FROM market_ingestion_runs run
  JOIN market_raw_evidence raw ON raw.run_id = run.id
  JOIN market_sources source ON source.id = run.source_id
  WHERE run.id = NEW.run_id
    AND run.status = 'RUNNING'
    AND run.completed_at IS NULL
    AND raw.id = NEW.raw_evidence_id
    AND raw.source_id = NEW.source_id
    AND raw.data_mode = NEW.data_mode
    AND run.source_id = NEW.source_id
    AND run.data_mode = NEW.data_mode
    AND run.parser_version = NEW.parser_version
    AND run.rules_version = NEW.rules_version
    AND run.model_version IS NEW.model_version
    AND raw.retrieved_at <= NEW.created_at
    AND NEW.observed_at <= NEW.created_at
    AND (
      NEW.source_url = rtrim(source.base_url, '/')
      OR substr(NEW.source_url, 1, length(rtrim(source.base_url, '/')) + 1)
        = rtrim(source.base_url, '/') || '/'
    )
)
BEGIN SELECT RAISE(ABORT, 'normalized offer is not bound to prior raw evidence'); END;
--> statement-breakpoint
CREATE TRIGGER `market_normalized_offers_destination_postal_guard`
BEFORE INSERT ON `market_normalized_offers`
WHEN length(NEW.destination_postal_code) < 5 OR length(NEW.destination_postal_code) > 20
BEGIN SELECT RAISE(ABORT, 'new market offers require the fixed 85004 destination basis'); END;
--> statement-breakpoint
CREATE TRIGGER `market_normalized_offers_no_delete`
BEFORE DELETE ON `market_normalized_offers`
BEGIN SELECT RAISE(ABORT, 'normalized market offers are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `market_normalized_offers_no_update`
BEFORE UPDATE ON `market_normalized_offers`
BEGIN SELECT RAISE(ABORT, 'normalized market offers are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `market_offer_exclusions_binding`
BEFORE INSERT ON `market_offer_exclusions`
WHEN NOT EXISTS (
  SELECT 1 FROM market_normalized_offers offer
  WHERE offer.id = NEW.offer_id
    AND offer.disposition IN ('EXCLUDED', 'QUARANTINED')
)
BEGIN SELECT RAISE(ABORT, 'offer exclusion is not bound to an excluded or quarantined offer'); END;
--> statement-breakpoint
CREATE TRIGGER `market_offer_exclusions_no_delete`
BEFORE DELETE ON `market_offer_exclusions`
BEGIN SELECT RAISE(ABORT, 'market offer exclusions are append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `market_offer_exclusions_no_update`
BEFORE UPDATE ON `market_offer_exclusions`
BEGIN SELECT RAISE(ABORT, 'market offer exclusions are append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `market_outlooks_no_delete`
BEFORE DELETE ON `market_outlooks`
BEGIN SELECT RAISE(ABORT, 'market outlooks are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `market_outlooks_no_update`
BEFORE UPDATE ON `market_outlooks`
BEGIN SELECT RAISE(ABORT, 'market outlooks are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `market_prediction_outcomes_binding`
BEFORE INSERT ON `market_prediction_outcomes`
WHEN NOT EXISTS (
  SELECT 1
  FROM market_predictions prediction
  JOIN market_prediction_runs run ON run.id = prediction.run_id
  JOIN market_feature_snapshots original_feature ON original_feature.id = run.feature_snapshot_id
  JOIN market_feature_snapshots outcome_feature ON outcome_feature.id = NEW.basis_feature_snapshot_id
  WHERE prediction.id = NEW.prediction_id
    AND run.status = 'SUCCEEDED'
    AND outcome_feature.status = 'SEALED'
    AND outcome_feature.purpose = 'MODEL_EVALUATION'
    AND outcome_feature.product_id = original_feature.product_id
    AND outcome_feature.scope = original_feature.scope
    AND outcome_feature.methodology_id = original_feature.methodology_id
    AND outcome_feature.data_cutoff_at = prediction.target_at
    AND NEW.recorded_at >= prediction.target_at
    AND outcome_feature.completed_at IS NOT NULL
    AND NEW.recorded_at >= outcome_feature.completed_at
    AND NEW.unit = prediction.unit
    AND (
      (NEW.sequence = 1 AND NEW.supersedes_outcome_id IS NULL
        AND NOT EXISTS (SELECT 1 FROM market_prediction_outcomes prior WHERE prior.prediction_id = prediction.id))
      OR (NEW.sequence > 1 AND EXISTS (
        SELECT 1 FROM market_prediction_outcomes prior
        WHERE prior.id = NEW.supersedes_outcome_id
          AND prior.prediction_id = prediction.id
          AND prior.sequence = NEW.sequence - 1
          AND NOT EXISTS (
            SELECT 1 FROM market_prediction_outcomes later
            WHERE later.prediction_id = prediction.id AND later.sequence > prior.sequence
          )
      ))
    )
)
BEGIN SELECT RAISE(ABORT, 'prediction outcome is premature, mismatched or breaks the correction chain'); END;
--> statement-breakpoint
CREATE TRIGGER `market_prediction_outcomes_no_delete`
BEFORE DELETE ON `market_prediction_outcomes`
BEGIN SELECT RAISE(ABORT, 'market prediction outcomes are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `market_prediction_outcomes_no_update`
BEFORE UPDATE ON `market_prediction_outcomes`
BEGIN SELECT RAISE(ABORT, 'market prediction outcomes are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `market_prediction_runs_initial_binding`
BEFORE INSERT ON `market_prediction_runs`
WHEN NEW.status <> 'RUNNING' OR NOT EXISTS (
  SELECT 1
  FROM market_model_versions model
  JOIN market_feature_snapshots feature ON feature.id = NEW.feature_snapshot_id
  WHERE model.id = NEW.model_version_id
    AND feature.status = 'SEALED'
    AND feature.data_mode IN ('SHADOW', 'LIVE', 'PRODUCTION')
    AND feature.purpose = 'MODEL_EVALUATION'
    AND feature.methodology_id = model.methodology_id
    AND feature.feature_schema_version = model.feature_schema_version
    AND feature.data_cutoff_at >= model.training_cutoff_at
    AND NEW.started_at >= feature.built_at
    AND ((NEW.purpose = 'BASELINE' AND model.role = 'BASELINE')
      OR (NEW.purpose IN ('CHALLENGER', 'CHAMPION_REPLAY') AND model.role = 'CHALLENGER'))
)
BEGIN SELECT RAISE(ABORT, 'prediction run is not bound to a compatible sealed evaluation feature'); END;
--> statement-breakpoint
CREATE TRIGGER `market_prediction_runs_no_delete`
BEFORE DELETE ON `market_prediction_runs`
BEGIN SELECT RAISE(ABORT, 'market prediction runs are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `market_prediction_runs_status_transition`
BEFORE UPDATE ON `market_prediction_runs`
WHEN NOT (
  OLD.status = 'RUNNING'
  AND NEW.status IN ('SUCCEEDED', 'FAILED', 'QUARANTINED')
  AND OLD.id IS NEW.id
  AND OLD.request_id IS NEW.request_id
  AND OLD.model_version_id IS NEW.model_version_id
  AND OLD.feature_snapshot_id IS NEW.feature_snapshot_id
  AND OLD.purpose IS NEW.purpose
  AND OLD.data_mode IS NEW.data_mode
  AND OLD.request_payload_sha256 IS NEW.request_payload_sha256
  AND OLD.started_at IS NEW.started_at
  AND OLD.created_at IS NEW.created_at
  AND (
    NEW.status <> 'SUCCEEDED'
    OR (
      (SELECT COUNT(*) FROM market_predictions prediction WHERE prediction.run_id = NEW.id) >= 3
      AND NEW.completed_at <= (
        SELECT MIN(prediction.target_at)
        FROM market_predictions prediction
        WHERE prediction.run_id = NEW.id
      )
      AND NEW.completed_at >= (
        SELECT MAX(prediction.created_at)
        FROM market_predictions prediction
        WHERE prediction.run_id = NEW.id
      )
      AND NOT EXISTS (
        SELECT prediction.target_type
        FROM market_predictions prediction
        WHERE prediction.run_id = NEW.id
        GROUP BY prediction.target_type
        HAVING COUNT(*) <> 3
          OR SUM(CASE WHEN prediction.horizon_days = 7 THEN 1 ELSE 0 END) <> 1
          OR SUM(CASE WHEN prediction.horizon_days = 30 THEN 1 ELSE 0 END) <> 1
          OR SUM(CASE WHEN prediction.horizon_days = 90 THEN 1 ELSE 0 END) <> 1
      )
    )
  )
)
BEGIN SELECT RAISE(ABORT, 'invalid prediction run terminal transition or incomplete horizons'); END;
--> statement-breakpoint
CREATE TRIGGER `market_predictions_no_delete`
BEFORE DELETE ON `market_predictions`
BEGIN SELECT RAISE(ABORT, 'market predictions are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `market_predictions_no_update`
BEFORE UPDATE ON `market_predictions`
BEGIN SELECT RAISE(ABORT, 'market predictions are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `market_predictions_run_binding`
BEFORE INSERT ON `market_predictions`
WHEN NOT EXISTS (
  SELECT 1
  FROM market_prediction_runs run
  JOIN market_feature_snapshots feature ON feature.id = run.feature_snapshot_id
  JOIN market_model_versions model ON model.id = run.model_version_id
  WHERE run.id = NEW.run_id
    AND run.status = 'RUNNING'
    AND NEW.target_at = feature.data_cutoff_at + NEW.horizon_days * 86400
    AND NEW.created_at >= run.started_at
    AND NEW.created_at <= NEW.target_at
    AND EXISTS (
      SELECT 1 FROM json_each(model.targets_json) target
      WHERE target.type = 'text' AND target.value = NEW.target_type
    )
)
BEGIN SELECT RAISE(ABORT, 'prediction is not bound to an active run and exact horizon'); END;
--> statement-breakpoint
CREATE TRIGGER `market_product_identity_links_binding`
BEFORE INSERT ON `market_product_identity_links`
WHEN NOT EXISTS (
  SELECT 1
  FROM products commerce
  JOIN intelligence_products intelligence ON intelligence.id = NEW.intelligence_product_id
  WHERE commerce.id = NEW.commerce_product_id
    AND lower(trim(commerce.manufacturer)) = lower(trim(intelligence.manufacturer))
    AND commerce.mpn = intelligence.manufacturer_sku
    AND commerce.pack_size = intelligence.rounds_per_box
    AND commerce.status = 'ACTIVE'
    AND intelligence.status = 'ACTIVE'
)
BEGIN SELECT RAISE(ABORT, 'commerce and intelligence product identities do not match exactly'); END;
--> statement-breakpoint
CREATE TRIGGER `market_product_identity_links_no_delete`
BEFORE DELETE ON `market_product_identity_links`
BEGIN SELECT RAISE(ABORT, 'market product identity links are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `market_product_identity_links_no_update`
BEFORE UPDATE ON `market_product_identity_links`
BEGIN SELECT RAISE(ABORT, 'market product identity links are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `market_raw_evidence_binding`
BEFORE INSERT ON `market_raw_evidence`
WHEN NOT EXISTS (
  SELECT 1
  FROM market_ingestion_runs run
  JOIN market_fetch_attempts attempt ON attempt.run_id = run.id
  WHERE run.id = NEW.run_id
    AND attempt.id = NEW.fetch_attempt_id
    AND run.status = 'RUNNING'
    AND run.completed_at IS NULL
    AND run.source_id = NEW.source_id
    AND run.data_mode = NEW.data_mode
    AND attempt.outcome = 'RECEIVED'
    AND NEW.retrieved_at >= attempt.occurred_at
)
BEGIN SELECT RAISE(ABORT, 'raw market evidence is not bound to a received fetch attempt'); END;
--> statement-breakpoint
CREATE TRIGGER `market_raw_evidence_no_delete`
BEFORE DELETE ON `market_raw_evidence`
BEGIN SELECT RAISE(ABORT, 'raw market evidence is immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `market_raw_evidence_no_update`
BEFORE UPDATE ON `market_raw_evidence`
BEGIN SELECT RAISE(ABORT, 'raw market evidence is immutable'); END;
--> statement-breakpoint
CREATE TRIGGER market_research_capture_bridge_nonces_clock_guard
BEFORE INSERT ON market_research_capture_bridge_nonces
WHEN NEW.received_at < CAST(strftime('%s', 'now') AS INTEGER) - 5
  OR NEW.received_at > CAST(strftime('%s', 'now') AS INTEGER) + 1
BEGIN
  SELECT RAISE(ABORT, 'private research capture bridge nonce requires the trusted current clock');
END;
--> statement-breakpoint
CREATE TRIGGER market_research_capture_bridge_nonces_no_delete
BEFORE DELETE ON market_research_capture_bridge_nonces
BEGIN
  SELECT RAISE(ABORT, 'private research capture bridge nonces are append-only');
END;
--> statement-breakpoint
CREATE TRIGGER market_research_capture_bridge_nonces_no_update
BEFORE UPDATE ON market_research_capture_bridge_nonces
BEGIN
  SELECT RAISE(ABORT, 'private research capture bridge nonces are immutable');
END;
--> statement-breakpoint
CREATE TRIGGER market_research_capture_bridge_nonces_path_guard
BEFORE INSERT ON market_research_capture_bridge_nonces
WHEN NOT (
  (NEW.request_method = 'POST' AND NEW.request_path IN (
    '/api/operations/research-captures/bridge/lease',
    '/api/operations/research-captures/bridge/ack'
  ))
  OR (
    NEW.request_method = 'GET'
    AND substr(NEW.request_path, 1, length('/api/operations/research-captures/bridge/submissions/')) = '/api/operations/research-captures/bridge/submissions/'
    AND substr(NEW.request_path, -11) = '/ciphertext'
    AND length(NEW.request_path) = length('/api/operations/research-captures/bridge/submissions/') + 36 + 11
    AND substr(NEW.request_path, length('/api/operations/research-captures/bridge/submissions/') + 15, 1) = '4'
    AND substr(NEW.request_path, length('/api/operations/research-captures/bridge/submissions/') + 20, 1) IN ('8', '9', 'a', 'b')
  )
)
BEGIN
  SELECT RAISE(ABORT, 'private research capture bridge path is not allowlisted');
END;
--> statement-breakpoint
CREATE TRIGGER market_research_capture_events_chain_guard
BEFORE INSERT ON market_research_capture_events
WHEN NEW.sequence > 1 AND NOT EXISTS (
  SELECT 1
  FROM market_research_capture_events previous
  WHERE previous.id = NEW.supersedes_event_id
    AND previous.submission_id = NEW.submission_id
    AND previous.sequence = NEW.sequence - 1
    AND NEW.occurred_at >= previous.occurred_at
    AND NOT EXISTS (
      SELECT 1
      FROM market_research_capture_events later
      WHERE later.submission_id = previous.submission_id
        AND later.sequence > previous.sequence
    )
)
BEGIN
  SELECT RAISE(ABORT, 'private research capture event must extend the exact current head');
END;
--> statement-breakpoint
CREATE TRIGGER market_research_capture_events_clock_guard
BEFORE INSERT ON market_research_capture_events
WHEN NEW.occurred_at < CAST(strftime('%s', 'now') AS INTEGER) - 5
  OR NEW.occurred_at > CAST(strftime('%s', 'now') AS INTEGER) + 1
BEGIN
  SELECT RAISE(ABORT, 'private research capture event requires the trusted current clock');
END;
--> statement-breakpoint
CREATE TRIGGER market_research_capture_events_no_delete
BEFORE DELETE ON market_research_capture_events
BEGIN
  SELECT RAISE(ABORT, 'private research capture events are append-only');
END;
--> statement-breakpoint
CREATE TRIGGER market_research_capture_events_no_update
BEFORE UPDATE ON market_research_capture_events
BEGIN
  SELECT RAISE(ABORT, 'private research capture events are immutable');
END;
--> statement-breakpoint
CREATE TRIGGER market_research_capture_events_owner_guard
BEFORE INSERT ON market_research_capture_events
WHEN NEW.sequence = 1 AND NOT EXISTS (
  SELECT 1
  FROM market_research_capture_submissions submission
  JOIN team_members owner ON owner.id = submission.owner_member_id
  WHERE submission.id = NEW.submission_id
    AND NEW.actor_type = 'OWNER'
    AND NEW.actor_member_id = submission.owner_member_id
    AND lower(owner.email) = 'zenas.capetown@gmail.com'
    AND owner.role = 'OPERATIONS'
    AND owner.status = 'ACTIVE'
)
BEGIN
  SELECT RAISE(ABORT, 'first private research capture event requires the exact submission owner');
END;
--> statement-breakpoint
CREATE TRIGGER market_research_capture_events_transition_guard
BEFORE INSERT ON market_research_capture_events
WHEN NEW.sequence > 1 AND NOT EXISTS (
  SELECT 1
  FROM market_research_capture_events previous
  WHERE previous.id = NEW.supersedes_event_id
    AND previous.submission_id = NEW.submission_id
    AND (
      (
        previous.event_type = 'RECEIVED'
        AND NEW.event_type = 'LEASED'
        AND NEW.actor_type = 'ENGINE'
        AND NEW.safe_code IS NULL
      )
      OR (
        previous.event_type = 'DELIVERY_FAILED'
        AND NEW.event_type = 'LEASED'
        AND NEW.actor_type = 'ENGINE'
        AND NEW.safe_code IS NULL
      )
      OR (
        previous.event_type = 'LEASED'
        AND NEW.event_type = 'LEASED'
        AND NEW.actor_type = 'ENGINE'
        AND NEW.safe_code IS NULL
        AND NEW.occurred_at >= previous.occurred_at + 300
      )
      OR (
        previous.event_type = 'LEASED'
        AND NEW.event_type = 'IMPORTED'
        AND NEW.actor_type = 'ENGINE'
        AND NEW.engine_key_id = previous.engine_key_id
        AND NEW.safe_code IS NULL
      )
      OR (
        previous.event_type = 'LEASED'
        AND NEW.event_type IN ('NEEDS_OWNER_REVIEW', 'REJECTED')
        AND NEW.actor_type = 'ENGINE'
        AND NEW.engine_key_id = previous.engine_key_id
        AND NEW.safe_code IS NOT NULL
      )
      OR (
        previous.event_type = 'LEASED'
        AND NEW.event_type = 'DELIVERY_FAILED'
        AND NEW.safe_code IS NOT NULL
        AND (
          (NEW.actor_type = 'ENGINE' AND NEW.engine_key_id = previous.engine_key_id)
          OR NEW.actor_type = 'SYSTEM'
        )
      )
    )
)
BEGIN
  SELECT RAISE(ABORT, 'private research capture event transition is not permitted');
END;
--> statement-breakpoint
CREATE TRIGGER market_research_capture_submissions_clock_guard
BEFORE INSERT ON market_research_capture_submissions
WHEN NEW.received_at < CAST(strftime('%s', 'now') AS INTEGER) - 5
  OR NEW.received_at > CAST(strftime('%s', 'now') AS INTEGER) + 1
BEGIN
  SELECT RAISE(ABORT, 'private research capture requires the trusted current clock');
END;
--> statement-breakpoint
CREATE TRIGGER market_research_capture_submissions_no_delete
BEFORE DELETE ON market_research_capture_submissions
BEGIN
  SELECT RAISE(ABORT, 'private research capture submissions are append-only');
END;
--> statement-breakpoint
CREATE TRIGGER market_research_capture_submissions_no_update
BEFORE UPDATE ON market_research_capture_submissions
BEGIN
  SELECT RAISE(ABORT, 'private research capture submissions are immutable');
END;
--> statement-breakpoint
CREATE TRIGGER market_research_capture_submissions_object_guard
BEFORE INSERT ON market_research_capture_submissions
WHEN EXISTS (
  SELECT 1
  FROM market_research_capture_submissions existing
  WHERE existing.storage_object_key = NEW.storage_object_key
    AND existing.id <> NEW.id
)
BEGIN
  SELECT RAISE(ABORT, 'private research ciphertext object cannot be relabelled');
END;
--> statement-breakpoint
CREATE TRIGGER market_research_capture_submissions_owner_guard
BEFORE INSERT ON market_research_capture_submissions
WHEN NOT EXISTS (
  SELECT 1
  FROM team_members owner
  WHERE owner.id = NEW.owner_member_id
    AND lower(owner.email) = 'zenas.capetown@gmail.com'
    AND owner.role = 'OPERATIONS'
    AND owner.status = 'ACTIVE'
)
BEGIN
  SELECT RAISE(ABORT, 'private research capture requires the exact active owner');
END;
--> statement-breakpoint
CREATE TRIGGER `market_retail_observation_projections_binding`
BEFORE INSERT ON `market_retail_observation_projections`
WHEN NOT EXISTS (
  SELECT 1
  FROM market_normalized_offers offer
  JOIN market_sku_identity_decisions decision
    ON decision.id = NEW.identity_decision_id
    AND decision.offer_id = offer.id
  JOIN retail_observations observation ON observation.id = NEW.observation_id
  WHERE offer.id = NEW.offer_id
    AND offer.disposition = 'NORMALIZED'
    AND offer.prompt_injection_status = 'CLEAR'
    AND decision.decision = 'APPROVED'
    AND observation.data_mode IN ('SHADOW', 'LIVE', 'PRODUCTION')
    AND observation.product_id = decision.product_id
    AND observation.source_id = offer.source_id
    AND observation.source_url = offer.source_url
    AND observation.retailer = offer.retailer
    AND observation.pack_rounds = offer.total_rounds
    AND observation.capture_hash = offer.dedupe_sha256
    AND observation.listed_price_cents + COALESCE(observation.shipping_price_cents, 0)
      = offer.landed_price_cents
)
BEGIN SELECT RAISE(ABORT, 'retail observation projection lacks exact offer and SKU provenance'); END;
--> statement-breakpoint
CREATE TRIGGER `market_retail_observation_projections_no_delete`
BEFORE DELETE ON `market_retail_observation_projections`
BEGIN SELECT RAISE(ABORT, 'retail observation projections are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `market_retail_observation_projections_no_update`
BEFORE UPDATE ON `market_retail_observation_projections`
BEGIN SELECT RAISE(ABORT, 'retail observation projections are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `market_sku_identity_decisions_binding`
BEFORE INSERT ON `market_sku_identity_decisions`
WHEN NEW.decision_sequence <> COALESCE((
    SELECT MAX(prior.decision_sequence) + 1
    FROM market_sku_identity_decisions prior
    WHERE prior.offer_id = NEW.offer_id
  ), 1)
  OR (NEW.decision = 'APPROVED' AND NOT EXISTS (
    SELECT 1
    FROM market_normalized_offers offer
    JOIN intelligence_products product ON product.id = NEW.product_id
    WHERE offer.id = NEW.offer_id
      AND offer.disposition = 'NORMALIZED'
      AND offer.prompt_injection_status = 'CLEAR'
      AND product.status = 'ACTIVE'
      AND offer.rounds_per_pack = product.rounds_per_box
      AND (
        (NEW.match_basis = 'EXACT_GTIN'
          AND offer.gtin = product.gtin
          AND NEW.actor_type IN ('RULES', 'HUMAN'))
        OR (NEW.match_basis = 'MANUFACTURER_SKU_PACK'
          AND lower(trim(offer.manufacturer)) = lower(trim(product.manufacturer))
          AND offer.manufacturer_sku = product.manufacturer_sku
          AND NEW.actor_type = 'HUMAN'
          AND NEW.decided_by_member_id IS NOT NULL)
      )
  ))
BEGIN SELECT RAISE(ABORT, 'SKU decision is not chronological or exact'); END;
--> statement-breakpoint
CREATE TRIGGER `market_sku_identity_decisions_no_delete`
BEFORE DELETE ON `market_sku_identity_decisions`
BEGIN SELECT RAISE(ABORT, 'SKU identity decisions are append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `market_sku_identity_decisions_no_update`
BEFORE UPDATE ON `market_sku_identity_decisions`
BEGIN SELECT RAISE(ABORT, 'SKU identity decisions are append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `market_sku_identity_decisions_recorded_time_required`
BEFORE INSERT ON `market_sku_identity_decisions`
WHEN NEW.recorded_at IS NULL OR NEW.recorded_at < NEW.occurred_at
BEGIN SELECT RAISE(ABORT, 'new identity decisions require an immutable recorded-at time'); END;
--> statement-breakpoint
CREATE TRIGGER `market_snapshot_inputs_binding`
BEFORE INSERT ON `market_snapshot_inputs`
WHEN EXISTS (
  SELECT 1 FROM market_snapshot_publications publication
  WHERE publication.snapshot_id = NEW.snapshot_id
)
OR (NEW.included = 1 AND NOT EXISTS (
  SELECT 1
  FROM market_snapshots snapshot
  JOIN market_normalized_offers offer ON offer.id = NEW.offer_id
  JOIN market_ingestion_runs run ON run.id = offer.run_id
  JOIN market_source_rights rights ON rights.id = NEW.rights_record_id
  JOIN market_product_identity_links bridge
    ON bridge.commerce_product_id = snapshot.product_id
  JOIN market_sku_identity_decisions decision
    ON decision.offer_id = offer.id
    AND decision.product_id = bridge.intelligence_product_id
    AND decision.decision = 'APPROVED'
  WHERE snapshot.id = NEW.snapshot_id
    AND snapshot.data_mode = 'MONITORED_MARKET'
    AND snapshot.input_manifest_sha256 IS NOT NULL
    AND offer.data_mode IN ('SHADOW', 'LIVE', 'PRODUCTION')
    AND offer.disposition = 'NORMALIZED'
    AND offer.prompt_injection_status = 'CLEAR'
    AND offer.availability = 'IN_STOCK'
    AND NEW.rules_version = offer.rules_version
    AND rights.id = run.rights_record_id
    AND rights.source_id = offer.source_id
    AND rights.decision = 'APPROVED'
    AND rights.permitted_use = 'INDEX_ELIGIBLE'
    AND rights.effective_at <= offer.observed_at
    AND (rights.expires_at IS NULL OR rights.expires_at > offer.observed_at)
    AND rights.effective_at = (
      SELECT MAX(latest.effective_at)
      FROM market_source_rights latest
      WHERE latest.source_id = offer.source_id
        AND latest.effective_at <= offer.observed_at
    )
    AND offer.observed_at <= CAST(strftime('%s', snapshot.observed_at) AS INTEGER)
))
BEGIN SELECT RAISE(ABORT, 'snapshot input is not an exact rights-eligible shadow offer'); END;
--> statement-breakpoint
CREATE TRIGGER `market_snapshot_inputs_no_delete`
BEFORE DELETE ON `market_snapshot_inputs`
BEGIN SELECT RAISE(ABORT, 'market snapshot inputs are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `market_snapshot_inputs_no_update`
BEFORE UPDATE ON `market_snapshot_inputs`
BEGIN SELECT RAISE(ABORT, 'market snapshot inputs are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `market_snapshot_publications_binding`
BEFORE INSERT ON `market_snapshot_publications`
WHEN NOT EXISTS (
  SELECT 1
  FROM market_snapshots snapshot
  JOIN team_members publisher ON publisher.id = NEW.published_by_member_id
  WHERE snapshot.id = NEW.snapshot_id
    AND snapshot.data_mode = 'MONITORED_MARKET'
    AND snapshot.input_manifest_sha256 = NEW.input_manifest_sha256
    AND snapshot.source_count = NEW.source_count
    AND snapshot.eligible_source_count = NEW.eligible_source_count
    AND publisher.role = 'OPERATIONS' AND publisher.status = 'ACTIVE'
    AND NEW.input_count = (
      SELECT COUNT(*) FROM market_snapshot_inputs input
      WHERE input.snapshot_id = snapshot.id
    )
    AND NEW.included_count = (
      SELECT COUNT(*) FROM market_snapshot_inputs input
      WHERE input.snapshot_id = snapshot.id AND input.included = 1
    )
    AND NEW.source_count = (
      SELECT COUNT(DISTINCT offer.source_id)
      FROM market_snapshot_inputs input
      JOIN market_normalized_offers offer ON offer.id = input.offer_id
      WHERE input.snapshot_id = snapshot.id
    )
    AND NEW.eligible_source_count = (
      SELECT COUNT(DISTINCT offer.source_id)
      FROM market_snapshot_inputs input
      JOIN market_normalized_offers offer ON offer.id = input.offer_id
      WHERE input.snapshot_id = snapshot.id AND input.included = 1
    )
    AND NOT EXISTS (
      SELECT 1 FROM market_snapshot_inputs input
      WHERE input.snapshot_id = snapshot.id
        AND input.rules_version <> NEW.rules_version
    )
)
BEGIN SELECT RAISE(ABORT, 'market snapshot publication is not bound to exact approved inputs'); END;
--> statement-breakpoint
CREATE TRIGGER `market_snapshot_publications_no_delete`
BEFORE DELETE ON `market_snapshot_publications`
BEGIN SELECT RAISE(ABORT, 'market snapshot publications are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `market_snapshot_publications_no_update`
BEFORE UPDATE ON `market_snapshot_publications`
BEGIN SELECT RAISE(ABORT, 'market snapshot publications are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `market_snapshots_no_delete`
BEFORE DELETE ON `market_snapshots`
BEGIN SELECT RAISE(ABORT, 'market snapshots are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `market_snapshots_no_update`
BEFORE UPDATE ON `market_snapshots`
BEGIN SELECT RAISE(ABORT, 'market snapshots are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `market_snapshots_scope_insert`
BEFORE INSERT ON `market_snapshots`
WHEN (NEW.data_mode = 'SEEDED_DEMO' AND NEW.input_manifest_sha256 IS NOT NULL)
  OR (NEW.data_mode = 'MONITORED_MARKET' AND (
    NEW.input_manifest_sha256 IS NULL
    OR NEW.eligible_source_count < 1
    OR NEW.source_count < NEW.eligible_source_count
  ))
BEGIN SELECT RAISE(ABORT, 'market snapshot scope or manifest is invalid'); END;
--> statement-breakpoint
CREATE TRIGGER `market_source_checkpoints_compare_and_swap`
BEFORE UPDATE ON `market_source_checkpoints`
WHEN NEW.source_id IS NOT OLD.source_id
  OR NEW.data_mode IS NOT OLD.data_mode
  OR NEW.version <> OLD.version + 1
  OR NEW.updated_at < OLD.updated_at
  OR NOT EXISTS (
    SELECT 1
    FROM market_checkpoint_events event
    JOIN market_ingestion_runs run ON run.id = event.run_id
    WHERE event.source_id = OLD.source_id
      AND event.data_mode = OLD.data_mode
      AND event.previous_version = OLD.version
      AND event.next_version = NEW.version
      AND event.checkpoint_before IS OLD.checkpoint_value
      AND event.checkpoint_after IS NEW.checkpoint_value
      AND event.run_id = NEW.last_run_id
      AND event.occurred_at = NEW.updated_at
      AND run.status = 'SUCCEEDED'
  )
BEGIN SELECT RAISE(ABORT, 'source checkpoint compare-and-swap failed'); END;
--> statement-breakpoint
CREATE TRIGGER `market_source_checkpoints_initial_shape`
BEFORE INSERT ON `market_source_checkpoints`
WHEN NEW.version <> 0 OR NEW.last_run_id IS NOT NULL
BEGIN SELECT RAISE(ABORT, 'a source checkpoint must start at version zero without a completed run'); END;
--> statement-breakpoint
CREATE TRIGGER `market_source_checkpoints_no_delete`
BEFORE DELETE ON `market_source_checkpoints`
BEGIN SELECT RAISE(ABORT, 'source checkpoints cannot be deleted'); END;
--> statement-breakpoint
CREATE TRIGGER `market_source_independence_assignments_approval`
BEFORE INSERT ON `market_source_independence_assignments`
WHEN NOT EXISTS (
  SELECT 1 FROM team_members member
  WHERE member.id = NEW.approved_by_member_id
    AND member.role = 'OPERATIONS'
    AND member.status = 'ACTIVE'
)
BEGIN SELECT RAISE(ABORT, 'source independence assignment requires an active Operations approver'); END;
--> statement-breakpoint
CREATE TRIGGER `market_source_independence_assignments_no_delete`
BEFORE DELETE ON `market_source_independence_assignments`
BEGIN SELECT RAISE(ABORT, 'source independence assignments are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `market_source_independence_assignments_no_update`
BEFORE UPDATE ON `market_source_independence_assignments`
BEGIN SELECT RAISE(ABORT, 'source independence assignments are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `market_source_rights_approval_binding`
BEFORE INSERT ON `market_source_rights`
WHEN NOT EXISTS (
  SELECT 1 FROM team_members approver
  WHERE approver.id = NEW.approved_by_member_id
    AND approver.role = 'OPERATIONS'
    AND approver.status = 'ACTIVE'
)
BEGIN SELECT RAISE(ABORT, 'market source rights approval requires an active operations member'); END;
--> statement-breakpoint
CREATE TRIGGER `market_source_rights_no_delete`
BEFORE DELETE ON `market_source_rights`
BEGIN SELECT RAISE(ABORT, 'market source rights are append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `market_source_rights_no_update`
BEFORE UPDATE ON `market_source_rights`
BEGIN SELECT RAISE(ABORT, 'market source rights are append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `market_source_use_grants_binding`
BEFORE INSERT ON `market_source_use_grants`
WHEN NOT EXISTS (
  SELECT 1
  FROM market_source_rights rights
  JOIN team_members member ON member.id = NEW.approved_by_member_id
  WHERE rights.id = NEW.rights_record_id
    AND rights.source_id = NEW.source_id
    AND rights.decision = 'APPROVED'
    AND rights.effective_at <= NEW.effective_at
    AND (rights.expires_at IS NULL OR rights.expires_at > NEW.effective_at)
    AND member.role = 'OPERATIONS'
    AND member.status = 'ACTIVE'
)
BEGIN SELECT RAISE(ABORT, 'market source use grant lacks matching rights or Operations approval'); END;
--> statement-breakpoint
CREATE TRIGGER `market_source_use_grants_no_delete`
BEFORE DELETE ON `market_source_use_grants`
BEGIN SELECT RAISE(ABORT, 'market source use grants are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `market_source_use_grants_no_update`
BEFORE UPDATE ON `market_source_use_grants`
BEGIN SELECT RAISE(ABORT, 'market source use grants are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `market_sources_approval_binding`
BEFORE INSERT ON `market_sources`
WHEN NOT EXISTS (
  SELECT 1 FROM team_members approver
  WHERE approver.id = NEW.approved_by_member_id
    AND approver.role = 'OPERATIONS'
    AND approver.status = 'ACTIVE'
)
BEGIN SELECT RAISE(ABORT, 'market source approval requires an active operations member'); END;
--> statement-breakpoint
CREATE TRIGGER `market_sources_no_delete`
BEFORE DELETE ON `market_sources`
BEGIN SELECT RAISE(ABORT, 'market sources are append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `market_sources_no_update`
BEFORE UPDATE ON `market_sources`
BEGIN SELECT RAISE(ABORT, 'market sources are append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `order_allocations_immutable_identity`
BEFORE UPDATE ON `order_allocations`
WHEN NEW.id IS NOT OLD.id
  OR NEW.order_id IS NOT OLD.order_id
  OR NEW.member_id IS NOT OLD.member_id
  OR NEW.product_id IS NOT OLD.product_id
  OR NEW.quantity IS NOT OLD.quantity
  OR NEW.allocation_type IS NOT OLD.allocation_type
  OR NEW.warehouse_code IS NOT OLD.warehouse_code
  OR NEW.created_at IS NOT OLD.created_at
BEGIN SELECT RAISE(ABORT, 'order allocation identity is immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `order_allocations_no_delete`
BEFORE DELETE ON `order_allocations`
BEGIN SELECT RAISE(ABORT, 'order allocations cannot be deleted'); END;
--> statement-breakpoint
CREATE TRIGGER `order_allocations_non_demo_projection_binding`
BEFORE UPDATE ON `order_allocations`
WHEN OLD.state = 'ESCROWED' AND NEW.state <> OLD.state
  AND (SELECT runtime_mode FROM commerce_orders WHERE id = OLD.order_id) <> 'DEMO'
  AND NOT (
    (NEW.state IN ('ALLOCATED', 'RESERVED') AND EXISTS (
      SELECT 1
      FROM commerce_orders orders
      JOIN workflow_commands command
        ON command.workflow_type = 'ORDER' AND command.aggregate_id = orders.id
      JOIN workflow_domain_projections projection ON projection.command_id = command.id
      WHERE orders.id = OLD.order_id
        AND command.command_type = 'WAREHOUSE_CUSTODY_CONFIRM'
        AND command.status = 'SUCCEEDED'
        AND projection.command_status = 'SUCCEEDED'
        AND projection.evidence_sha256 = command.last_attempt_evidence_sha256
        AND NEW.state = CASE orders.fulfillment WHEN 'STORAGE' THEN 'ALLOCATED' ELSE 'RESERVED' END
    ))
    OR (NEW.state = 'RELEASED' AND EXISTS (
      SELECT 1
      FROM commerce_orders orders
      JOIN workflow_commands command
        ON command.workflow_type = 'ORDER' AND command.aggregate_id = orders.id
      JOIN workflow_domain_projections projection ON projection.command_id = command.id
      WHERE orders.id = OLD.order_id
        AND projection.command_status = command.status
        AND projection.evidence_sha256 = command.last_attempt_evidence_sha256
        AND (
          (command.command_type = 'PAYMENT_AUTHORIZE' AND command.status = 'REJECTED')
          OR (command.command_type = 'PAYMENT_VOID' AND command.status = 'SUCCEEDED')
          OR (command.command_type = 'WAREHOUSE_HOLD_RELEASE' AND command.status = 'SUCCEEDED'
            AND EXISTS (
              SELECT 1 FROM workflow_commands refund
              JOIN workflow_domain_projections refund_projection
                ON refund_projection.command_id = refund.id
              WHERE refund.workflow_type = 'ORDER'
                AND refund.aggregate_id = orders.id
                AND refund.command_type = 'PAYMENT_REFUND'
                AND refund.status = 'SUCCEEDED'
                AND refund_projection.command_status = 'SUCCEEDED'
            ))
        )
    ))
  )
BEGIN SELECT RAISE(ABORT, 'non-Demo order allocation change lacks a projected workflow outcome'); END;
--> statement-breakpoint
CREATE TRIGGER `order_allocations_order_binding`
BEFORE INSERT ON `order_allocations`
WHEN NOT EXISTS (
  SELECT 1 FROM commerce_orders orders
  WHERE orders.id = NEW.order_id
    AND orders.member_id = NEW.member_id
    AND orders.product_id = NEW.product_id
    AND orders.quantity = NEW.quantity
    AND orders.fulfillment = NEW.allocation_type
    AND (
      (orders.runtime_mode = 'DEMO' AND NEW.state IN ('ALLOCATED', 'RESERVED'))
      OR (orders.runtime_mode <> 'DEMO' AND NEW.state = 'ESCROWED'
        AND orders.status = 'PAYMENT_AUTHORIZATION_PENDING')
    )
)
BEGIN SELECT RAISE(ABORT, 'order allocation does not match its order'); END;
--> statement-breakpoint
CREATE TRIGGER `order_allocations_state_transition`
BEFORE UPDATE ON `order_allocations`
WHEN NEW.state <> OLD.state AND NOT (
  OLD.state = 'ESCROWED' AND NEW.state IN ('ALLOCATED', 'RESERVED', 'RELEASED')
)
BEGIN SELECT RAISE(ABORT, 'illegal order allocation state transition'); END;
--> statement-breakpoint
CREATE TRIGGER `payment_events_no_delete`
BEFORE DELETE ON `payment_events`
BEGIN SELECT RAISE(ABORT, 'payment events are append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `payment_events_no_update`
BEFORE UPDATE ON `payment_events`
BEGIN SELECT RAISE(ABORT, 'payment events are append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `payment_events_non_demo_authorization_binding`
BEFORE INSERT ON `payment_events`
WHEN NEW.event_type = 'AUTHORIZED'
  AND (SELECT runtime_mode FROM commerce_orders WHERE id = NEW.order_id) <> 'DEMO'
  AND NOT EXISTS (
    SELECT 1 FROM commerce_orders orders
    JOIN workflow_commands command
      ON command.workflow_type = 'ORDER' AND command.aggregate_id = orders.id
    JOIN workflow_domain_projections projection ON projection.command_id = command.id
    WHERE orders.id = NEW.order_id
      AND orders.status = 'PAYMENT_AUTHORIZATION_PENDING'
      AND command.command_type = 'PAYMENT_AUTHORIZE'
      AND command.status = 'SUCCEEDED'
      AND projection.command_status = 'SUCCEEDED'
      AND projection.evidence_sha256 = command.last_attempt_evidence_sha256
      AND command.provider_reference = NEW.provider_reference
      AND orders.member_id = NEW.member_id
      AND orders.merchant_id = NEW.merchant_id
      AND orders.amount_cents = NEW.amount_cents
      AND length(trim(NEW.provider)) BETWEEN 2 AND 120
  )
BEGIN SELECT RAISE(ABORT, 'non-Demo authorization event lacks a projected workflow outcome'); END;
--> statement-breakpoint
CREATE TRIGGER `payment_events_non_demo_terminal_binding`
BEFORE INSERT ON `payment_events`
WHEN NEW.event_type IN ('CAPTURED', 'VOIDED', 'REFUNDED')
  AND (SELECT runtime_mode FROM commerce_orders WHERE id = NEW.order_id) <> 'DEMO'
  AND NOT EXISTS (
    SELECT 1
    FROM commerce_orders orders
    JOIN workflow_commands command
      ON command.workflow_type = 'ORDER' AND command.aggregate_id = orders.id
    JOIN workflow_domain_projections projection ON projection.command_id = command.id
    WHERE orders.id = NEW.order_id
      AND command.status = 'SUCCEEDED'
      AND projection.command_status = 'SUCCEEDED'
      AND projection.evidence_sha256 = command.result_sha256
      AND command.provider_reference = NEW.provider_reference
      AND orders.member_id = NEW.member_id
      AND orders.merchant_id = NEW.merchant_id
      AND orders.amount_cents = NEW.amount_cents
      AND length(trim(NEW.provider)) BETWEEN 2 AND 120
      AND (
        (NEW.event_type = 'CAPTURED' AND command.command_type = 'PAYMENT_CAPTURE'
          AND orders.status = 'PAYMENT_CAPTURE_PENDING')
        OR (NEW.event_type = 'VOIDED' AND command.command_type = 'PAYMENT_VOID'
          AND orders.status = 'VOID_PENDING')
        OR (NEW.event_type = 'REFUNDED' AND command.command_type = 'PAYMENT_REFUND'
          AND orders.status = 'REFUND_PENDING')
      )
  )
BEGIN SELECT RAISE(ABORT, 'non-Demo payment event lacks its projected terminal command'); END;
--> statement-breakpoint
CREATE TRIGGER `payment_events_order_binding_insert`
BEFORE INSERT ON `payment_events`
WHEN NOT EXISTS (
  SELECT 1 FROM `commerce_orders` orders
  JOIN `merchant_accounts` merchant ON merchant.id = orders.merchant_id
  WHERE orders.id = NEW.order_id
    AND orders.member_id = NEW.member_id
    AND orders.merchant_id = NEW.merchant_id
    AND orders.amount_cents = NEW.amount_cents
    AND (merchant.status = 'ACTIVE' OR NEW.event_type IN ('VOIDED', 'REFUNDED'))
    AND length(trim(NEW.provider)) BETWEEN 2 AND 120
    AND (
      orders.runtime_mode <> 'DEMO'
      OR (orders.payment_method IN ('PAYMENTCO', 'ACH', 'BANK_TRANSFER', '2A_CARD') AND NEW.provider IN ('SIMULATION', 'ACH', 'BANK_TRANSFER', '2A_CARD'))
      OR (orders.payment_method = 'AMMOSYNC_CREDIT' AND NEW.provider = 'AMMOSYNC_CREDIT')
    )
)
BEGIN SELECT RAISE(ABORT, 'payment event does not match order provenance'); END;
--> statement-breakpoint
CREATE TRIGGER `payout_liabilities_immutable_identity`
BEFORE UPDATE ON `payout_liabilities`
WHEN NEW.id IS NOT OLD.id
  OR NEW.source_type IS NOT OLD.source_type
  OR NEW.source_id IS NOT OLD.source_id
  OR NEW.beneficiary_kind IS NOT OLD.beneficiary_kind
  OR NEW.beneficiary_member_id IS NOT OLD.beneficiary_member_id
  OR NEW.beneficiary_reference IS NOT OLD.beneficiary_reference
  OR NEW.buyer_amount_cents IS NOT OLD.buyer_amount_cents
  OR NEW.gross_amount_cents IS NOT OLD.gross_amount_cents
  OR NEW.commission_cents IS NOT OLD.commission_cents
  OR NEW.payment_cost_cents IS NOT OLD.payment_cost_cents
  OR NEW.tax_cents IS NOT OLD.tax_cents
  OR NEW.handling_cents IS NOT OLD.handling_cents
  OR NEW.amount_cents IS NOT OLD.amount_cents
  OR NEW.currency IS NOT OLD.currency
  OR NEW.runtime_mode IS NOT OLD.runtime_mode
  OR NEW.originating_command_id IS NOT OLD.originating_command_id
  OR NEW.evidence_sha256 IS NOT OLD.evidence_sha256
  OR NEW.created_at IS NOT OLD.created_at
  OR (OLD.payout_command_id IS NOT NULL AND NEW.payout_command_id IS NOT OLD.payout_command_id)
BEGIN SELECT RAISE(ABORT, 'payout liability financial identity is immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `payout_liabilities_insert_binding`
BEFORE INSERT ON `payout_liabilities`
WHEN NOT (
  (NEW.source_type = 'EXCHANGE_TRADE' AND EXISTS (
    SELECT 1
    FROM exchange_trades trade
    JOIN exchange_listings listing ON listing.id = trade.listing_id
    JOIN exchange_settlement_states settlement ON settlement.trade_id = trade.id
    JOIN workflow_commands command ON command.id = NEW.originating_command_id
    JOIN workflow_domain_projections projection ON projection.command_id = command.id
    JOIN exchange_payment_events payment
      ON payment.trade_id = trade.id
      AND payment.command_id = command.id
      AND payment.event_type = 'CAPTURED'
    WHERE trade.id = NEW.source_id
      AND trade.runtime_mode = NEW.runtime_mode
      AND settlement.state = 'CAPTURED'
      AND settlement.capture_command_id = command.id
      AND command.workflow_type = 'EXCHANGE_TRADE'
      AND command.aggregate_id = trade.id
      AND command.command_type = 'PAYMENT_CAPTURE'
      AND command.status = 'SUCCEEDED'
      AND projection.command_status = 'SUCCEEDED'
      AND projection.evidence_sha256 = command.result_sha256
      AND NEW.evidence_sha256 = command.result_sha256
      AND NEW.buyer_amount_cents = trade.total_cents
      AND NEW.gross_amount_cents = trade.merchandise_subtotal_cents
      AND NEW.commission_cents = trade.commission_cents
      AND NEW.payment_cost_cents = trade.payment_cost_cents
      AND NEW.tax_cents = trade.tax_cents
      AND NEW.handling_cents = trade.handling_cents
      AND NEW.amount_cents = trade.seller_proceeds_cents
      AND NEW.beneficiary_kind = listing.seller_kind
      AND NEW.beneficiary_member_id IS listing.seller_member_id
      AND NEW.beneficiary_reference = CASE listing.seller_kind
        WHEN 'MEMBER' THEN listing.seller_member_id
        ELSE 'dealer:' || COALESCE(listing.source_consignment_id, listing.seller_label)
      END
      AND payment.provider_reference = command.provider_reference
      AND payment.evidence_sha256 = command.result_sha256
      AND payment.amount_cents = trade.total_cents
      AND NEW.status = 'RECORDED'
      AND NEW.payout_command_id IS NULL
  ))
  OR (NEW.source_type = 'BUYBACK' AND EXISTS (
    SELECT 1
    FROM buyback_requests buyback
    JOIN buyback_settlements settlement
      ON settlement.buyback_id = buyback.id
      AND settlement.member_id = buyback.member_id
    JOIN member_balances balance ON balance.member_id = buyback.member_id
    JOIN value_ledger_entries scheduled
      ON scheduled.buyback_id = buyback.id
      AND scheduled.settlement_id = settlement.id
      AND scheduled.member_id = buyback.member_id
      AND scheduled.entry_type = 'CASH_SCHEDULED'
      AND scheduled.bucket = 'CASH_PENDING'
    JOIN workflow_commands command ON command.id = NEW.originating_command_id
    JOIN workflow_domain_projections projection ON projection.command_id = command.id
    WHERE buyback.id = NEW.source_id
      AND buyback.status = 'PAYOUT_SCHEDULED'
      AND buyback.settlement_method = 'CASH_PAYOUT'
      AND buyback.offer_total_cents = settlement.amount_cents
      AND settlement.settlement_method = 'CASH_PAYOUT'
      AND settlement.status = 'CASH_PENDING'
      AND settlement.provider = 'SIMULATION'
      AND settlement.scheduled_release_at IS NOT NULL
      AND settlement.scheduled_release_at <= command.available_at
      AND balance.cash_pending_cents >= settlement.amount_cents
      AND scheduled.amount_delta_cents = settlement.amount_cents
      AND command.workflow_type = 'BUYBACK_SETTLEMENT'
      AND command.aggregate_id = buyback.id
      AND command.command_type = 'BUYBACK_CASH_RELEASE'
      AND command.provider_key = 'INTERNAL'
      AND command.actor_member_id = buyback.member_id
      AND command.status = 'SUCCEEDED'
      AND command.expected_state = 'CASH_PENDING'
      AND command.success_state = 'PAYOUT_LIABILITY_RECORDED'
      AND command.rejection_state = 'MANUAL_REVIEW'
      AND command.amount_cents = settlement.amount_cents
      AND command.currency = 'USD'
      AND json_extract(command.payload_json, '$.buybackId') = buyback.id
      AND json_extract(command.payload_json, '$.settlementId') = settlement.id
      AND json_extract(command.payload_json, '$.beneficiaryMemberId') = buyback.member_id
      AND json_extract(command.payload_json, '$.amountCents') = settlement.amount_cents
      AND json_extract(command.payload_json, '$.currency') = 'USD'
      AND json_extract(command.payload_json, '$.scheduledReleaseAt') = settlement.scheduled_release_at
      AND projection.command_status = 'SUCCEEDED'
      AND projection.evidence_sha256 = command.result_sha256
      AND NEW.evidence_sha256 = command.result_sha256
      AND NEW.beneficiary_kind = 'MEMBER'
      AND NEW.beneficiary_member_id = buyback.member_id
      AND NEW.beneficiary_reference = buyback.member_id
      AND NEW.buyer_amount_cents IS NULL
      AND NEW.gross_amount_cents = settlement.amount_cents
      AND NEW.commission_cents = 0
      AND NEW.payment_cost_cents = 0
      AND NEW.tax_cents = 0
      AND NEW.handling_cents = 0
      AND NEW.amount_cents = settlement.amount_cents
      AND NEW.currency = 'USD'
      AND NEW.runtime_mode = command.runtime_mode
      AND NEW.status = 'RECORDED'
      AND NEW.payout_command_id IS NULL
      AND NEW.created_at >= command.completed_at
  ))
)
BEGIN SELECT RAISE(ABORT, 'payout liability lacks authoritative captured or buyback evidence'); END;
--> statement-breakpoint
CREATE TRIGGER `payout_liabilities_no_delete`
BEFORE DELETE ON `payout_liabilities`
BEGIN SELECT RAISE(ABORT, 'payout liabilities cannot be deleted'); END;
--> statement-breakpoint
CREATE TRIGGER `payout_liabilities_payout_command_assignment_binding`
BEFORE UPDATE ON `payout_liabilities`
WHEN (
  NEW.payout_command_id IS NOT OLD.payout_command_id
  OR (OLD.status = 'APPROVED' AND NEW.status = 'RELEASE_PENDING')
) AND NOT EXISTS (
  SELECT 1
  FROM workflow_commands command
  JOIN workflow_commands origin ON origin.id = OLD.originating_command_id
  JOIN workflow_domain_projections origin_projection
    ON origin_projection.command_id = origin.id
    AND origin_projection.command_status = 'SUCCEEDED'
    AND origin_projection.evidence_sha256 = OLD.evidence_sha256
  WHERE OLD.status = 'APPROVED'
    AND NEW.status = 'RELEASE_PENDING'
    AND OLD.payout_command_id IS NULL
    AND NEW.payout_command_id IS NOT NULL
    AND command.id = NEW.payout_command_id
    AND command.workflow_type = 'MEMBER_PAYOUT'
    AND command.aggregate_id = OLD.id
    AND command.command_type = 'PAYOUT_CREATE'
    AND command.provider_key = 'PAYOUTS'
    AND command.status = 'PENDING'
    AND command.actor_member_id IS OLD.beneficiary_member_id
    AND command.runtime_mode = OLD.runtime_mode
    AND command.business_date = origin.business_date
    AND command.predecessor_command_id IS NULL
    AND command.compensates_command_id IS NULL
    AND command.sensitive_input_ref IS NOT NULL
    AND command.expected_state = 'PAYOUT_APPROVED'
    AND command.success_state = 'RELEASED'
    AND command.rejection_state = 'MANUAL_REVIEW'
    AND command.amount_cents = OLD.amount_cents
    AND command.currency = OLD.currency
    AND json_extract(command.payload_json, '$.liabilityId') = OLD.id
    AND json_extract(command.payload_json, '$.sourceType') = OLD.source_type
    AND json_extract(command.payload_json, '$.sourceId') = OLD.source_id
    AND json_extract(command.payload_json, '$.beneficiaryKind') = OLD.beneficiary_kind
    AND json_extract(command.payload_json, '$.beneficiaryMemberId') IS OLD.beneficiary_member_id
    AND json_extract(command.payload_json, '$.beneficiaryReference') = OLD.beneficiary_reference
    AND json_extract(command.payload_json, '$.amountCents') = OLD.amount_cents
    AND json_extract(command.payload_json, '$.currency') = OLD.currency
    AND json_extract(command.payload_json, '$.liabilityEvidenceSha256') = OLD.evidence_sha256
)
BEGIN SELECT RAISE(ABORT, 'payout liability command assignment mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER `payout_liabilities_release_binding`
BEFORE UPDATE ON `payout_liabilities`
WHEN NEW.status = 'RELEASED' AND NOT EXISTS (
  SELECT 1
  FROM workflow_commands command
  JOIN workflow_commands origin ON origin.id = OLD.originating_command_id
  JOIN workflow_domain_projections projection ON projection.command_id = command.id
  JOIN workflow_provider_outcomes outcome
    ON outcome.command_id = command.id
    AND outcome.provider_key = 'PAYOUTS'
    AND outcome.outcome_kind = 'SUCCEEDED'
    AND outcome.result_sha256 = command.result_sha256
    AND outcome.provider_reference = command.provider_reference
  WHERE command.id = NEW.payout_command_id
    AND command.workflow_type = 'MEMBER_PAYOUT'
    AND command.aggregate_id = OLD.id
    AND command.command_type = 'PAYOUT_CREATE'
    AND command.provider_key = 'PAYOUTS'
    AND command.status = 'SUCCEEDED'
    AND command.actor_member_id IS OLD.beneficiary_member_id
    AND command.amount_cents = OLD.amount_cents
    AND command.currency = OLD.currency
    AND command.runtime_mode = OLD.runtime_mode
    AND command.business_date = origin.business_date
    AND command.expected_state = 'PAYOUT_APPROVED'
    AND command.success_state = 'RELEASED'
    AND command.rejection_state = 'MANUAL_REVIEW'
    AND json_extract(command.payload_json, '$.liabilityId') = OLD.id
    AND json_extract(command.payload_json, '$.sourceType') = OLD.source_type
    AND json_extract(command.payload_json, '$.sourceId') = OLD.source_id
    AND json_extract(command.payload_json, '$.beneficiaryKind') = OLD.beneficiary_kind
    AND json_extract(command.payload_json, '$.beneficiaryMemberId') IS OLD.beneficiary_member_id
    AND json_extract(command.payload_json, '$.beneficiaryReference') = OLD.beneficiary_reference
    AND json_extract(command.payload_json, '$.amountCents') = OLD.amount_cents
    AND json_extract(command.payload_json, '$.currency') = OLD.currency
    AND json_extract(command.payload_json, '$.liabilityEvidenceSha256') = OLD.evidence_sha256
    AND projection.command_status = 'SUCCEEDED'
    AND projection.evidence_sha256 = command.result_sha256
)
BEGIN SELECT RAISE(ABORT, 'released payout liability lacks its exact evidenced payout command'); END;
--> statement-breakpoint
CREATE TRIGGER `payout_liabilities_status_transition`
BEFORE UPDATE ON `payout_liabilities`
WHEN NEW.status <> OLD.status AND NOT (
  (OLD.status = 'RECORDED' AND NEW.status IN ('APPROVED', 'CANCELLED', 'MANUAL_REVIEW'))
  OR (OLD.status = 'APPROVED' AND NEW.status IN ('RELEASE_PENDING', 'CANCELLED', 'MANUAL_REVIEW'))
  OR (OLD.status = 'RELEASE_PENDING' AND NEW.status IN ('RELEASED', 'MANUAL_REVIEW'))
)
BEGIN SELECT RAISE(ABORT, 'illegal payout liability transition'); END;
--> statement-breakpoint
CREATE TRIGGER `pilot_launch_approvals_no_delete`
BEFORE DELETE ON `pilot_launch_approvals`
BEGIN SELECT RAISE(ABORT, 'pilot launch approvals are append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `pilot_launch_approvals_no_update`
BEFORE UPDATE ON `pilot_launch_approvals`
BEGIN SELECT RAISE(ABORT, 'pilot launch approvals are append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `policy_acceptances_no_delete`
BEFORE DELETE ON `policy_acceptances`
BEGIN SELECT RAISE(ABORT, 'policy acceptances are append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `policy_acceptances_no_update`
BEFORE UPDATE ON `policy_acceptances`
BEGIN SELECT RAISE(ABORT, 'policy acceptances are append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `provider_webhook_raw_evidence_binding`
BEFORE INSERT ON `provider_webhook_raw_evidence`
WHEN NOT EXISTS (
  SELECT 1
  FROM integration_webhook_inbox inbox
  WHERE inbox.id = NEW.inbox_id
    AND inbox.provider_key = NEW.provider_key
    AND inbox.external_event_id = NEW.external_event_id
    AND inbox.verification_evidence_sha256 IS NOT NULL
    AND inbox.signature_verified_at IS NOT NULL
    AND NEW.received_at >= inbox.signature_verified_at
)
BEGIN SELECT RAISE(ABORT, 'raw webhook evidence is not bound to its verified canonical inbox event'); END;
--> statement-breakpoint
CREATE TRIGGER `provider_webhook_raw_evidence_no_delete`
BEFORE DELETE ON `provider_webhook_raw_evidence`
BEGIN SELECT RAISE(ABORT, 'raw webhook evidence is immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `provider_webhook_raw_evidence_no_update`
BEFORE UPDATE ON `provider_webhook_raw_evidence`
BEGIN SELECT RAISE(ABORT, 'raw webhook evidence is immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `provider_webhook_rejections_no_delete`
BEFORE DELETE ON `provider_webhook_rejections`
BEGIN SELECT RAISE(ABORT, 'verified webhook rejection evidence is immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `provider_webhook_rejections_no_update`
BEFORE UPDATE ON `provider_webhook_rejections`
BEGIN SELECT RAISE(ABORT, 'verified webhook rejection evidence is immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `purchasing_account_members_insert_binding`
BEFORE INSERT ON `purchasing_account_members`
WHEN NOT EXISTS (
	SELECT 1 FROM `purchasing_accounts` account
	WHERE account.id = NEW.account_id AND account.account_type = NEW.account_type
)
BEGIN SELECT RAISE(ABORT, 'purchasing account membership audience mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER `purchasing_account_members_update_binding`
BEFORE UPDATE ON `purchasing_account_members`
WHEN NEW.account_id IS NOT OLD.account_id
	OR NEW.account_type IS NOT OLD.account_type
	OR NEW.member_id IS NOT OLD.member_id
	OR NOT EXISTS (
		SELECT 1 FROM `purchasing_accounts` account
		WHERE account.id = NEW.account_id AND account.account_type = NEW.account_type
	)
BEGIN SELECT RAISE(ABORT, 'invalid purchasing account membership update'); END;
--> statement-breakpoint
CREATE TRIGGER `regulated_role_grants_no_delete`
BEFORE DELETE ON `regulated_role_grants`
BEGIN SELECT RAISE(ABORT, 'regulated role grants are append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `regulated_role_grants_no_update`
BEFORE UPDATE ON `regulated_role_grants`
BEGIN SELECT RAISE(ABORT, 'regulated role grants are append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `retail_observations_no_delete`
BEFORE DELETE ON `retail_observations`
BEGIN SELECT RAISE(ABORT, 'retail observations are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `retail_observations_no_update`
BEFORE UPDATE ON `retail_observations`
BEGIN SELECT RAISE(ABORT, 'retail observations are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `sealed_inventory_lot_events_legacy_terminal`
BEFORE INSERT ON `sealed_inventory_lot_events`
WHEN COALESCE(
  (SELECT verification_status FROM sealed_inventory_lot_events WHERE lot_id = NEW.lot_id ORDER BY sequence DESC LIMIT 1),
  (SELECT verification_status FROM sealed_inventory_lots WHERE id = NEW.lot_id)
) = 'LEGACY_UNVERIFIED' AND NEW.verification_status NOT IN ('LEGACY_UNVERIFIED', 'REJECTED')
BEGIN SELECT RAISE(ABORT, 'legacy unverified lots cannot be promoted'); END;
--> statement-breakpoint
CREATE TRIGGER `sealed_inventory_lot_events_monotonic_time`
BEFORE INSERT ON `sealed_inventory_lot_events`
WHEN NEW.occurred_at < COALESCE((
  SELECT MAX(occurred_at) FROM sealed_inventory_lot_events WHERE lot_id = NEW.lot_id
), (SELECT received_at FROM sealed_inventory_lots WHERE id = NEW.lot_id))
BEGIN SELECT RAISE(ABORT, 'lot verification event time is not monotonic'); END;
--> statement-breakpoint
CREATE TRIGGER `sealed_inventory_lot_events_no_delete`
BEFORE DELETE ON `sealed_inventory_lot_events`
BEGIN SELECT RAISE(ABORT, 'sealed inventory lot events are append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `sealed_inventory_lot_events_no_legacy_downgrade`
BEFORE INSERT ON `sealed_inventory_lot_events`
WHEN COALESCE(
  (SELECT verification_status FROM sealed_inventory_lot_events WHERE lot_id = NEW.lot_id ORDER BY sequence DESC LIMIT 1),
  (SELECT verification_status FROM sealed_inventory_lots WHERE id = NEW.lot_id)
) IN ('VERIFIED', 'QUARANTINED') AND NEW.verification_status = 'LEGACY_UNVERIFIED'
BEGIN SELECT RAISE(ABORT, 'verified lot history cannot be downgraded to legacy'); END;
--> statement-breakpoint
CREATE TRIGGER `sealed_inventory_lot_events_no_update`
BEFORE UPDATE ON `sealed_inventory_lot_events`
BEGIN SELECT RAISE(ABORT, 'sealed inventory lot events are append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `sealed_inventory_lot_events_rejected_terminal`
BEFORE INSERT ON `sealed_inventory_lot_events`
WHEN COALESCE(
  (SELECT verification_status FROM sealed_inventory_lot_events WHERE lot_id = NEW.lot_id ORDER BY sequence DESC LIMIT 1),
  (SELECT verification_status FROM sealed_inventory_lots WHERE id = NEW.lot_id)
) = 'REJECTED' AND NEW.verification_status <> 'REJECTED'
BEGIN SELECT RAISE(ABORT, 'rejected lot verification is terminal'); END;
--> statement-breakpoint
CREATE TRIGGER `sealed_inventory_lot_events_time_order`
BEFORE INSERT ON `sealed_inventory_lot_events`
WHEN NEW.occurred_at < (SELECT received_at FROM sealed_inventory_lots WHERE id = NEW.lot_id)
BEGIN SELECT RAISE(ABORT, 'lot verification event predates receipt'); END;
--> statement-breakpoint
CREATE TRIGGER `sealed_inventory_lots_no_delete`
BEFORE DELETE ON `sealed_inventory_lots`
BEGIN SELECT RAISE(ABORT, 'sealed inventory lots are append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `sealed_inventory_lots_no_update`
BEFORE UPDATE ON `sealed_inventory_lots`
BEGIN SELECT RAISE(ABORT, 'sealed inventory lots are append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `sealed_inventory_lots_pack_match`
BEFORE INSERT ON `sealed_inventory_lots`
WHEN NOT EXISTS (
  SELECT 1 FROM `products` p
  WHERE p.id = NEW.product_id AND p.pack_size = NEW.rounds_per_box
)
BEGIN SELECT RAISE(ABORT, 'sealed inventory lot pack identity mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER `team_members_platform_user_length_insert`
BEFORE INSERT ON `team_members`
WHEN NEW.platform_user_id IS NOT NULL
  AND length(NEW.platform_user_id) NOT BETWEEN 1 AND 255
BEGIN SELECT RAISE(ABORT, 'platform user id length is invalid'); END;
--> statement-breakpoint
CREATE TRIGGER `team_members_platform_user_length_update`
BEFORE UPDATE OF `platform_user_id` ON `team_members`
WHEN NEW.platform_user_id IS NOT NULL
  AND length(NEW.platform_user_id) NOT BETWEEN 1 AND 255
BEGIN SELECT RAISE(ABORT, 'platform user id length is invalid'); END;
--> statement-breakpoint
CREATE TRIGGER `tervory_enrichment_events_no_delete`
BEFORE DELETE ON `tervory_enrichment_events`
BEGIN SELECT RAISE(ABORT, 'TERVORY_ENRICHMENT_EVENT_DELETE_BLOCKED'); END;
--> statement-breakpoint
CREATE TRIGGER `tervory_enrichment_events_no_update`
BEFORE UPDATE ON `tervory_enrichment_events`
BEGIN SELECT RAISE(ABORT, 'TERVORY_ENRICHMENT_EVENT_IMMUTABLE'); END;
--> statement-breakpoint
CREATE TRIGGER `tervory_enrichment_fact_evidence_immutable`
BEFORE UPDATE OF license_id, snapshot_id, state_code, field_name, normalized_value,
  display_value, evidence_url, evidence_sha256, confidence_bps, observed_at,
  submitted_by_user_id, created_at ON `tervory_enrichment_facts`
BEGIN SELECT RAISE(ABORT, 'TERVORY_ENRICHMENT_EVIDENCE_IMMUTABLE'); END;
--> statement-breakpoint
CREATE TRIGGER `tervory_enrichment_status_guard`
BEFORE UPDATE OF status ON `tervory_enrichment_facts`
WHEN NOT (
  (OLD.status = 'CANDIDATE' AND NEW.status IN ('VERIFIED', 'REJECTED'))
  OR (OLD.status = 'VERIFIED' AND NEW.status = 'STALE')
)
BEGIN SELECT RAISE(ABORT, 'TERVORY_ENRICHMENT_TRANSITION_BLOCKED'); END;
--> statement-breakpoint
CREATE TRIGGER `tervory_job_events_no_delete`
BEFORE DELETE ON `tervory_job_events`
BEGIN SELECT RAISE(ABORT, 'TERVORY_JOB_EVENT_DELETE_BLOCKED'); END;
--> statement-breakpoint
CREATE TRIGGER `tervory_job_events_no_update`
BEFORE UPDATE ON `tervory_job_events`
BEGIN SELECT RAISE(ABORT, 'TERVORY_JOB_EVENT_IMMUTABLE'); END;
--> statement-breakpoint
CREATE TRIGGER tervory_job_write_guard
BEFORE INSERT ON tervory_job_write_guards
WHEN NOT EXISTS (
  SELECT 1 FROM tervory_processing_jobs j
  WHERE j.id = NEW.job_id AND j.status = 'RUNNING'
    AND j.lease_token = NEW.lease_token
    AND j.lease_expires_at > NEW.checked_at
    AND j.cursor_record = NEW.cursor_record
)
BEGIN
  SELECT RAISE(ABORT, 'TERVORY_JOB_LEASE_LOST');
END;
--> statement-breakpoint
CREATE TRIGGER `tervory_observation_source_guard`
BEFORE INSERT ON `tervory_license_observations`
WHEN NOT EXISTS (
  SELECT 1
  FROM `tervory_source_files` source
  JOIN `tervory_source_records` source_record ON source_record.id = NEW.source_record_id
  WHERE source.id = NEW.source_file_id
    AND source.status IN ('RECEIVED', 'PROCESSING', 'INGESTED')
    AND source.source_period = NEW.source_period
    AND source_record.source_file_id = NEW.source_file_id
    AND source_record.license_id = NEW.license_id
    AND source_record.disposition = 'ACCEPTED'
    AND source_record.canonical_sha256 = NEW.canonical_sha256
    AND json_extract(NEW.identity_json, '$.licenseNumber') = NEW.license_number
    AND json_extract(NEW.identity_json, '$.licenseType') = NEW.license_type
    AND json_extract(NEW.identity_json, '$.premiseState') = NEW.state_code
    AND EXISTS (
      SELECT 1 FROM `tervory_processing_jobs` job
      WHERE job.source_file_id = source.id AND job.status = 'RUNNING'
    )
    AND (
      (source.dataset_kind = 'ATF_FFL_COMPLETE' AND source.scope_code = 'US' AND source.state_code IS NULL AND NEW.scope_code = 'US')
      OR (source.dataset_kind = 'ATF_FFL_STATE' AND source.scope_code = NEW.state_code AND source.state_code = NEW.state_code AND NEW.scope_code = NEW.state_code)
    )
)
BEGIN SELECT RAISE(ABORT, 'TERVORY_OBSERVATION_SOURCE_GUARD'); END;
--> statement-breakpoint
CREATE TRIGGER `tervory_observations_no_delete`
BEFORE DELETE ON `tervory_license_observations`
BEGIN SELECT RAISE(ABORT, 'TERVORY_OBSERVATION_DELETE_BLOCKED'); END;
--> statement-breakpoint
CREATE TRIGGER `tervory_observations_no_update`
BEFORE UPDATE ON `tervory_license_observations`
BEGIN SELECT RAISE(ABORT, 'TERVORY_OBSERVATION_IMMUTABLE'); END;
--> statement-breakpoint
CREATE TRIGGER `tervory_snapshot_clean_guard`
BEFORE INSERT ON `tervory_monthly_snapshots`
WHEN NOT EXISTS (
  SELECT 1 FROM `tervory_reconciliations` reconciliation
  WHERE reconciliation.id = NEW.reconciliation_id
    AND reconciliation.status = 'CLEAN'
    AND reconciliation.source_period = NEW.source_period
    AND reconciliation.state_code = NEW.state_code
    AND reconciliation.national_source_file_id = NEW.national_source_file_id
    AND reconciliation.state_source_file_id = NEW.state_source_file_id
    AND reconciliation.state_record_count = NEW.record_count
    AND reconciliation.evidence_sha256 = NEW.evidence_sha256
    AND reconciliation.exception_count = 0
    AND reconciliation.type_mismatch_count = 0
    AND reconciliation.accounting_imbalance_count = 0
    AND NOT EXISTS (
      SELECT 1 FROM `tervory_reconciliation_type_totals` total
      WHERE total.reconciliation_id = reconciliation.id AND total.status <> 'MATCH'
    )
    AND NOT EXISTS (
      SELECT 1 FROM `tervory_reconciliation_exceptions` exception
      WHERE exception.reconciliation_id = reconciliation.id
    )
    AND COALESCE((
      SELECT SUM(total.state_count) FROM `tervory_reconciliation_type_totals` total
      WHERE total.reconciliation_id = reconciliation.id
    ), 0) = NEW.record_count
    AND (SELECT COUNT(*) FROM `tervory_license_observations` observation
      WHERE observation.source_file_id = NEW.national_source_file_id
        AND observation.state_code = NEW.state_code) = NEW.record_count
    AND (SELECT COUNT(*) FROM `tervory_license_observations` observation
      WHERE observation.source_file_id = NEW.state_source_file_id) = NEW.record_count
    AND NOT EXISTS (
      SELECT 1
      FROM `tervory_license_observations` national_observation
      LEFT JOIN `tervory_license_observations` state_observation
        ON state_observation.source_file_id = NEW.state_source_file_id
        AND state_observation.license_id = national_observation.license_id
        AND state_observation.license_number = national_observation.license_number
        AND state_observation.license_type = national_observation.license_type
        AND state_observation.canonical_sha256 = national_observation.canonical_sha256
      WHERE national_observation.source_file_id = NEW.national_source_file_id
        AND national_observation.state_code = NEW.state_code
        AND state_observation.id IS NULL
    )
    AND NOT EXISTS (
      SELECT 1
      FROM `tervory_license_observations` state_observation
      LEFT JOIN `tervory_license_observations` national_observation
        ON national_observation.source_file_id = NEW.national_source_file_id
        AND national_observation.state_code = NEW.state_code
        AND national_observation.license_id = state_observation.license_id
        AND national_observation.license_number = state_observation.license_number
        AND national_observation.license_type = state_observation.license_type
        AND national_observation.canonical_sha256 = state_observation.canonical_sha256
      WHERE state_observation.source_file_id = NEW.state_source_file_id
        AND national_observation.id IS NULL
    )
)
BEGIN SELECT RAISE(ABORT, 'TERVORY_UNCLEAN_SNAPSHOT_BLOCKED'); END;
--> statement-breakpoint
CREATE TRIGGER `tervory_snapshots_no_delete`
BEFORE DELETE ON `tervory_monthly_snapshots`
BEGIN SELECT RAISE(ABORT, 'TERVORY_SNAPSHOT_DELETE_BLOCKED'); END;
--> statement-breakpoint
CREATE TRIGGER `tervory_snapshots_no_update`
BEFORE UPDATE ON `tervory_monthly_snapshots`
BEGIN SELECT RAISE(ABORT, 'TERVORY_SNAPSHOT_IMMUTABLE'); END;
--> statement-breakpoint
CREATE TRIGGER `tervory_jobs_status_guard`
BEFORE UPDATE OF status ON `tervory_processing_jobs`
WHEN OLD.status <> NEW.status AND NOT (
  (OLD.status = 'PENDING' AND NEW.status IN ('RUNNING', 'FAILED'))
  OR (OLD.status = 'RUNNING' AND NEW.status IN ('SUCCEEDED', 'FAILED', 'REVIEW_REQUIRED'))
)
BEGIN SELECT RAISE(ABORT, 'TERVORY_JOB_STATUS_TRANSITION_BLOCKED'); END;
--> statement-breakpoint
CREATE TRIGGER `tervory_reconciliation_exceptions_no_delete`
BEFORE DELETE ON `tervory_reconciliation_exceptions`
BEGIN SELECT RAISE(ABORT, 'TERVORY_RECONCILIATION_EXCEPTION_DELETE_BLOCKED'); END;
--> statement-breakpoint
CREATE TRIGGER `tervory_reconciliation_exceptions_no_update`
BEFORE UPDATE ON `tervory_reconciliation_exceptions`
BEGIN SELECT RAISE(ABORT, 'TERVORY_RECONCILIATION_EXCEPTION_IMMUTABLE'); END;
--> statement-breakpoint
CREATE TRIGGER `tervory_reconciliation_totals_no_delete`
BEFORE DELETE ON `tervory_reconciliation_type_totals`
BEGIN SELECT RAISE(ABORT, 'TERVORY_RECONCILIATION_TOTAL_DELETE_BLOCKED'); END;
--> statement-breakpoint
CREATE TRIGGER `tervory_reconciliation_totals_no_update`
BEFORE UPDATE ON `tervory_reconciliation_type_totals`
BEGIN SELECT RAISE(ABORT, 'TERVORY_RECONCILIATION_TOTAL_IMMUTABLE'); END;
--> statement-breakpoint
CREATE TRIGGER `tervory_reconciliation_source_guard`
BEFORE INSERT ON `tervory_reconciliations`
WHEN NEW.state_code NOT IN ('AZ', 'NV', 'TX', 'GA', 'FL', 'CA') OR NOT EXISTS (
  SELECT 1
  FROM `tervory_source_files` national
  JOIN `tervory_source_files` state_control ON state_control.id = NEW.state_source_file_id
  WHERE national.id = NEW.national_source_file_id
    AND national.dataset_kind = 'ATF_FFL_COMPLETE'
    AND national.scope_code = 'US'
    AND national.state_code IS NULL
    AND national.status = 'INGESTED'
    AND state_control.dataset_kind = 'ATF_FFL_STATE'
    AND state_control.scope_code = NEW.state_code
    AND state_control.state_code = NEW.state_code
    AND state_control.status = 'INGESTED'
    AND national.source_period = NEW.source_period
    AND state_control.source_period = NEW.source_period
)
BEGIN SELECT RAISE(ABORT, 'TERVORY_RECONCILIATION_SOURCE_GUARD'); END;
--> statement-breakpoint
CREATE TRIGGER `tervory_reconciliations_no_delete`
BEFORE DELETE ON `tervory_reconciliations`
BEGIN SELECT RAISE(ABORT, 'TERVORY_RECONCILIATION_DELETE_BLOCKED'); END;
--> statement-breakpoint
CREATE TRIGGER `tervory_reconciliations_no_update`
BEFORE UPDATE ON `tervory_reconciliations`
BEGIN SELECT RAISE(ABORT, 'TERVORY_RECONCILIATION_IMMUTABLE'); END;
--> statement-breakpoint
CREATE TRIGGER `tervory_source_evidence_no_delete`
BEFORE DELETE ON `tervory_source_evidence`
BEGIN SELECT RAISE(ABORT, 'TERVORY_EVIDENCE_DELETE_BLOCKED'); END;
--> statement-breakpoint
CREATE TRIGGER `tervory_source_evidence_no_update`
BEFORE UPDATE ON `tervory_source_evidence`
BEGIN SELECT RAISE(ABORT, 'TERVORY_EVIDENCE_IMMUTABLE'); END;
--> statement-breakpoint
CREATE TRIGGER `tervory_source_files_immutable_identity_update`
BEFORE UPDATE OF authority, dataset_kind, source_period, scope_code, state_code,
  source_url, original_filename, media_type, object_key, sha256, byte_size,
  received_by_user_id, received_at ON `tervory_source_files`
BEGIN SELECT RAISE(ABORT, 'TERVORY_SOURCE_IDENTITY_IMMUTABLE'); END;
--> statement-breakpoint
CREATE TRIGGER `tervory_source_files_no_delete`
BEFORE DELETE ON `tervory_source_files`
BEGIN SELECT RAISE(ABORT, 'TERVORY_SOURCE_DELETE_BLOCKED'); END;
--> statement-breakpoint
CREATE TRIGGER `tervory_source_files_status_guard`
BEFORE UPDATE OF status ON `tervory_source_files`
WHEN OLD.status <> NEW.status AND NOT (
  (OLD.status = 'RECEIVED' AND NEW.status IN ('PROCESSING', 'INGESTED', 'REJECTED'))
  OR (OLD.status = 'PROCESSING' AND NEW.status IN ('INGESTED', 'REJECTED'))
)
BEGIN SELECT RAISE(ABORT, 'TERVORY_SOURCE_STATUS_TRANSITION_BLOCKED'); END;
--> statement-breakpoint
CREATE TRIGGER `tervory_source_records_no_delete`
BEFORE DELETE ON `tervory_source_records`
BEGIN SELECT RAISE(ABORT, 'TERVORY_SOURCE_RECORD_DELETE_BLOCKED'); END;
--> statement-breakpoint
CREATE TRIGGER `tervory_source_records_no_update`
BEFORE UPDATE ON `tervory_source_records`
BEGIN SELECT RAISE(ABORT, 'TERVORY_SOURCE_RECORD_IMMUTABLE'); END;
--> statement-breakpoint
CREATE TRIGGER `value_ledger_entries_no_delete`
BEFORE DELETE ON `value_ledger_entries`
BEGIN SELECT RAISE(ABORT, 'value ledger entries are append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `value_ledger_entries_no_update`
BEFORE UPDATE ON `value_ledger_entries`
BEGIN SELECT RAISE(ABORT, 'value ledger entries are append-only'); END;
--> statement-breakpoint
CREATE TRIGGER workflow_command_attempt_events_binding
BEFORE INSERT ON workflow_command_attempt_events
WHEN NOT EXISTS (
  SELECT 1 FROM workflow_commands command
  WHERE command.id = NEW.command_id
    AND command.status = NEW.to_status
    AND command.claim_count = NEW.claim_count
    AND command.attempt_count = NEW.attempt_count
    AND command.updated_at = NEW.occurred_at
    AND NEW.evidence_sha256 = COALESCE(
      command.last_attempt_evidence_sha256,
      command.result_sha256,
      command.payload_sha256
    )
    AND (
      (NEW.event_type = 'QUEUED'
        AND NEW.from_status = 'NONE' AND NEW.to_status = 'PENDING'
        AND NEW.claim_count = 0 AND NEW.attempt_count = 0)
      OR (NEW.event_type = 'CLAIMED'
        AND NEW.from_status IN ('PENDING', 'RETRY_WAIT')
        AND NEW.to_status = 'IN_FLIGHT')
      OR (NEW.event_type = 'LEASE_RECLAIMED'
        AND NEW.from_status = 'IN_FLIGHT' AND NEW.to_status = 'IN_FLIGHT')
      OR (NEW.event_type = 'DISPATCH_STARTED'
        AND NEW.from_status = 'IN_FLIGHT' AND NEW.to_status = 'IN_FLIGHT'
        AND NEW.attempt_count >= 1)
      OR (NEW.event_type = 'LEASE_RENEWED'
        AND NEW.from_status = 'IN_FLIGHT' AND NEW.to_status = 'IN_FLIGHT')
      OR (NEW.event_type = 'RETRY_SCHEDULED'
        AND NEW.from_status IN ('IN_FLIGHT', 'RECONCILIATION_REQUIRED')
        AND NEW.to_status = 'RETRY_WAIT')
      OR (NEW.event_type = 'WAITING_PROVIDER'
        AND NEW.from_status = 'IN_FLIGHT'
        AND NEW.to_status = 'WAITING_PROVIDER')
      OR (NEW.event_type = 'RECONCILIATION_REQUIRED'
        AND NEW.from_status IN ('IN_FLIGHT', 'WAITING_PROVIDER')
        AND NEW.to_status = 'RECONCILIATION_REQUIRED')
      OR (NEW.event_type = 'SUCCEEDED'
        AND NEW.from_status IN (
          'IN_FLIGHT', 'WAITING_PROVIDER', 'RECONCILIATION_REQUIRED'
        ) AND NEW.to_status = 'SUCCEEDED')
      OR (NEW.event_type = 'REJECTED'
        AND NEW.from_status IN (
          'IN_FLIGHT', 'WAITING_PROVIDER', 'RECONCILIATION_REQUIRED'
        ) AND NEW.to_status = 'REJECTED')
      OR (NEW.event_type = 'DEAD_LETTER'
        AND NEW.from_status IN (
          'IN_FLIGHT', 'WAITING_PROVIDER', 'RECONCILIATION_REQUIRED'
        ) AND NEW.to_status = 'DEAD_LETTER')
      OR (NEW.event_type = 'CANCELLED'
        AND NEW.from_status IN ('PENDING', 'RETRY_WAIT')
        AND NEW.to_status = 'CANCELLED')
    )
)
BEGIN SELECT RAISE(ABORT, 'workflow attempt event does not match command transition'); END;
--> statement-breakpoint
CREATE TRIGGER workflow_command_attempt_events_monotonic
BEFORE INSERT ON workflow_command_attempt_events
WHEN
  NEW.claim_count < COALESCE((
    SELECT MAX(claim_count) FROM workflow_command_attempt_events
    WHERE command_id = NEW.command_id
  ), 0)
  OR NEW.attempt_count < COALESCE((
    SELECT MAX(attempt_count) FROM workflow_command_attempt_events
    WHERE command_id = NEW.command_id
  ), 0)
  OR NEW.occurred_at < COALESCE((
    SELECT MAX(occurred_at) FROM workflow_command_attempt_events
    WHERE command_id = NEW.command_id
  ), 0)
BEGIN SELECT RAISE(ABORT, 'workflow attempt evidence is not monotonic'); END;
--> statement-breakpoint
CREATE TRIGGER workflow_command_attempt_events_no_delete
BEFORE DELETE ON workflow_command_attempt_events
BEGIN SELECT RAISE(ABORT, 'workflow command attempt events are append-only'); END;
--> statement-breakpoint
CREATE TRIGGER workflow_command_attempt_events_no_update
BEFORE UPDATE ON workflow_command_attempt_events
BEGIN SELECT RAISE(ABORT, 'workflow command attempt events are append-only'); END;
--> statement-breakpoint
CREATE TRIGGER workflow_command_attempt_events_sensitive
BEFORE INSERT ON workflow_command_attempt_events
WHEN EXISTS (
  SELECT 1 FROM json_tree(NEW.detail_json)
  WHERE key IS NOT NULL
    AND lower(replace(replace(replace(key, '_', ''), '-', ''), ' ', '')) IN (
      'pan', 'primaryaccountnumber', 'cardnumber', 'cvv', 'cvc', 'securitycode',
      'ssn', 'socialsecuritynumber', 'dob', 'dateofbirth', 'birthdate',
      'document', 'documentnumber', 'documentimage', 'identitydocument',
      'biometric', 'biometrics', 'address', 'streetaddress',
      'rawbody', 'rawpayload', 'rawwebhook', 'apikey', 'secret',
      'webhooksecret', 'password', 'token', 'paymentmethodtoken',
      'bankaccount', 'routingnumber'
    )
)
BEGIN SELECT RAISE(ABORT, 'workflow attempt detail contains forbidden sensitive data'); END;
--> statement-breakpoint
CREATE TRIGGER workflow_commands_attempt_queued
AFTER INSERT ON workflow_commands
BEGIN
  INSERT INTO workflow_command_attempt_events (
    id, command_id, dedupe_key, event_type, from_status, to_status,
    claim_count, attempt_count, lease_owner, lease_token_sha256,
    provider_reference, error_code, evidence_sha256, detail_json, occurred_at
  ) VALUES (
    'workflow-attempt:' || NEW.id || ':queued',
    NEW.id,
    'workflow-attempt:' || NEW.id || ':queued',
    'QUEUED', 'NONE', 'PENDING', 0, 0, NULL, NULL, NULL, NULL,
    NEW.payload_sha256,
    json_object(
      'commandType', NEW.command_type,
      'providerKey', NEW.provider_key,
      'providerIdempotencyKey', NEW.provider_idempotency_key,
      'runtimeMode', NEW.runtime_mode,
      'payloadSha256', NEW.payload_sha256
    ),
    NEW.updated_at
  );
END;
--> statement-breakpoint
CREATE TRIGGER workflow_commands_attempt_transition
AFTER UPDATE ON workflow_commands
WHEN
  OLD.status IS NOT NEW.status
  OR OLD.claim_count IS NOT NEW.claim_count
  OR OLD.attempt_count IS NOT NEW.attempt_count
  OR OLD.lease_expires_at IS NOT NEW.lease_expires_at
BEGIN
  INSERT INTO workflow_command_attempt_events (
    id, command_id, dedupe_key, event_type, from_status, to_status,
    claim_count, attempt_count, lease_owner, lease_token_sha256,
    provider_reference, error_code, evidence_sha256, detail_json, occurred_at
  ) VALUES (
    'workflow-attempt:' || NEW.id || ':' ||
      lower(CASE
        WHEN NEW.status = 'IN_FLIGHT'
          AND OLD.status IN ('PENDING', 'RETRY_WAIT') THEN 'CLAIMED'
        WHEN NEW.status = 'IN_FLIGHT' AND OLD.status = 'IN_FLIGHT'
          AND NEW.claim_count = OLD.claim_count + 1 THEN 'LEASE_RECLAIMED'
        WHEN NEW.status = 'IN_FLIGHT' AND OLD.status = 'IN_FLIGHT'
          AND NEW.attempt_count = OLD.attempt_count + 1 THEN 'DISPATCH_STARTED'
        WHEN NEW.status = 'IN_FLIGHT' AND OLD.status = 'IN_FLIGHT'
          THEN 'LEASE_RENEWED'
        WHEN NEW.status = 'RETRY_WAIT' THEN 'RETRY_SCHEDULED'
        WHEN NEW.status = 'WAITING_PROVIDER' THEN 'WAITING_PROVIDER'
        WHEN NEW.status = 'RECONCILIATION_REQUIRED'
          THEN 'RECONCILIATION_REQUIRED'
        WHEN NEW.status = 'SUCCEEDED' THEN 'SUCCEEDED'
        WHEN NEW.status = 'REJECTED' THEN 'REJECTED'
        WHEN NEW.status = 'DEAD_LETTER' THEN 'DEAD_LETTER'
        WHEN NEW.status = 'CANCELLED' THEN 'CANCELLED'
      END) ||
      ':c' || NEW.claim_count || ':a' || NEW.attempt_count ||
      ':t' || NEW.updated_at ||
      CASE WHEN NEW.status = 'IN_FLIGHT'
        THEN ':e' || NEW.lease_expires_at ELSE '' END,
    NEW.id,
    'workflow-attempt:' || NEW.id || ':' ||
      lower(CASE
        WHEN NEW.status = 'IN_FLIGHT'
          AND OLD.status IN ('PENDING', 'RETRY_WAIT') THEN 'CLAIMED'
        WHEN NEW.status = 'IN_FLIGHT' AND OLD.status = 'IN_FLIGHT'
          AND NEW.claim_count = OLD.claim_count + 1 THEN 'LEASE_RECLAIMED'
        WHEN NEW.status = 'IN_FLIGHT' AND OLD.status = 'IN_FLIGHT'
          AND NEW.attempt_count = OLD.attempt_count + 1 THEN 'DISPATCH_STARTED'
        WHEN NEW.status = 'IN_FLIGHT' AND OLD.status = 'IN_FLIGHT'
          THEN 'LEASE_RENEWED'
        WHEN NEW.status = 'RETRY_WAIT' THEN 'RETRY_SCHEDULED'
        WHEN NEW.status = 'WAITING_PROVIDER' THEN 'WAITING_PROVIDER'
        WHEN NEW.status = 'RECONCILIATION_REQUIRED'
          THEN 'RECONCILIATION_REQUIRED'
        WHEN NEW.status = 'SUCCEEDED' THEN 'SUCCEEDED'
        WHEN NEW.status = 'REJECTED' THEN 'REJECTED'
        WHEN NEW.status = 'DEAD_LETTER' THEN 'DEAD_LETTER'
        WHEN NEW.status = 'CANCELLED' THEN 'CANCELLED'
      END) ||
      ':c' || NEW.claim_count || ':a' || NEW.attempt_count ||
      ':t' || NEW.updated_at ||
      CASE WHEN NEW.status = 'IN_FLIGHT'
        THEN ':e' || NEW.lease_expires_at ELSE '' END,
    CASE
      WHEN NEW.status = 'IN_FLIGHT'
        AND OLD.status IN ('PENDING', 'RETRY_WAIT') THEN 'CLAIMED'
      WHEN NEW.status = 'IN_FLIGHT' AND OLD.status = 'IN_FLIGHT'
        AND NEW.claim_count = OLD.claim_count + 1 THEN 'LEASE_RECLAIMED'
      WHEN NEW.status = 'IN_FLIGHT' AND OLD.status = 'IN_FLIGHT'
        AND NEW.attempt_count = OLD.attempt_count + 1 THEN 'DISPATCH_STARTED'
      WHEN NEW.status = 'IN_FLIGHT' AND OLD.status = 'IN_FLIGHT'
        THEN 'LEASE_RENEWED'
      WHEN NEW.status = 'RETRY_WAIT' THEN 'RETRY_SCHEDULED'
      WHEN NEW.status = 'WAITING_PROVIDER' THEN 'WAITING_PROVIDER'
      WHEN NEW.status = 'RECONCILIATION_REQUIRED'
        THEN 'RECONCILIATION_REQUIRED'
      WHEN NEW.status = 'SUCCEEDED' THEN 'SUCCEEDED'
      WHEN NEW.status = 'REJECTED' THEN 'REJECTED'
      WHEN NEW.status = 'DEAD_LETTER' THEN 'DEAD_LETTER'
      WHEN NEW.status = 'CANCELLED' THEN 'CANCELLED'
    END,
    OLD.status,
    NEW.status,
    NEW.claim_count,
    NEW.attempt_count,
    CASE WHEN OLD.status = 'IN_FLIGHT'
      THEN OLD.lease_owner ELSE NEW.lease_owner END,
    CASE WHEN OLD.status = 'IN_FLIGHT'
      THEN OLD.lease_token_sha256 ELSE NEW.lease_token_sha256 END,
    NEW.provider_reference,
    NEW.last_error_code,
    COALESCE(
      NEW.last_attempt_evidence_sha256,
      NEW.result_sha256,
      NEW.payload_sha256
    ),
    json_object(
      'commandType', NEW.command_type,
      'providerKey', NEW.provider_key,
      'providerIdempotencyKey', NEW.provider_idempotency_key,
      'runtimeMode', NEW.runtime_mode,
      'claimCount', NEW.claim_count,
      'attemptCount', NEW.attempt_count,
      'payloadSha256', NEW.payload_sha256,
      'resultSha256', NEW.result_sha256,
      'previousDispatchStartedAt', OLD.dispatch_started_at,
      'providerReference', NEW.provider_reference,
      'errorCode', NEW.last_error_code
    ),
    NEW.updated_at
  );
END;
--> statement-breakpoint
CREATE TRIGGER `workflow_commands_buyback_settlement_aggregate_binding`
BEFORE INSERT ON `workflow_commands`
WHEN NEW.command_type = 'BUYBACK_CASH_RELEASE' AND NOT EXISTS (
  SELECT 1
  FROM buyback_requests buyback
  JOIN buyback_settlements settlement
    ON settlement.buyback_id = buyback.id
    AND settlement.member_id = buyback.member_id
  JOIN member_balances balance ON balance.member_id = buyback.member_id
  JOIN value_ledger_entries scheduled
    ON scheduled.buyback_id = buyback.id
    AND scheduled.settlement_id = settlement.id
    AND scheduled.member_id = buyback.member_id
    AND scheduled.entry_type = 'CASH_SCHEDULED'
    AND scheduled.bucket = 'CASH_PENDING'
  WHERE buyback.id = NEW.aggregate_id
    AND NEW.workflow_type = 'BUYBACK_SETTLEMENT'
    AND buyback.member_id IS NEW.actor_member_id
    AND buyback.status = 'PAYOUT_SCHEDULED'
    AND buyback.settlement_method = 'CASH_PAYOUT'
    AND buyback.offer_total_cents = settlement.amount_cents
    AND settlement.settlement_method = 'CASH_PAYOUT'
    AND settlement.status = 'CASH_PENDING'
    AND settlement.provider = 'SIMULATION'
    AND settlement.scheduled_release_at IS NOT NULL
    AND settlement.scheduled_release_at <= NEW.available_at
    AND balance.cash_pending_cents >= settlement.amount_cents
    AND scheduled.amount_delta_cents = settlement.amount_cents
    AND NEW.runtime_mode = 'DEMO'
    AND NEW.predecessor_command_id IS NULL
    AND NEW.compensates_command_id IS NULL
    AND NEW.payload_version = 1
    AND NEW.sensitive_input_ref IS NULL
    AND NEW.expected_state = 'CASH_PENDING'
    AND NEW.success_state = 'PAYOUT_LIABILITY_RECORDED'
    AND NEW.rejection_state = 'MANUAL_REVIEW'
    AND NEW.amount_cents = settlement.amount_cents
    AND NEW.currency = 'USD'
    AND json_extract(NEW.payload_json, '$.buybackId') = buyback.id
    AND json_extract(NEW.payload_json, '$.settlementId') = settlement.id
    AND json_extract(NEW.payload_json, '$.beneficiaryMemberId') = buyback.member_id
    AND json_extract(NEW.payload_json, '$.amountCents') = settlement.amount_cents
    AND json_extract(NEW.payload_json, '$.currency') = 'USD'
    AND json_extract(NEW.payload_json, '$.scheduledReleaseAt') = settlement.scheduled_release_at
)
BEGIN SELECT RAISE(ABORT, 'workflow buyback settlement binding mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER `workflow_commands_compensation_binding`
BEFORE INSERT ON `workflow_commands`
WHEN
  (NEW.command_type IN ('PAYMENT_VOID', 'PAYMENT_REFUND', 'WAREHOUSE_HOLD_RELEASE')
    AND NEW.compensates_command_id IS NULL)
  OR (NEW.command_type NOT IN ('PAYMENT_VOID', 'PAYMENT_REFUND', 'WAREHOUSE_HOLD_RELEASE')
    AND NEW.compensates_command_id IS NOT NULL)
  OR (NEW.compensates_command_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM workflow_commands original
    WHERE original.id = NEW.compensates_command_id
      AND original.id <> NEW.id
      AND original.workflow_type = NEW.workflow_type
      AND original.aggregate_id = NEW.aggregate_id
      AND original.runtime_mode = NEW.runtime_mode
      AND original.business_date = NEW.business_date
      AND original.status = 'SUCCEEDED'
      AND original.compensates_command_id IS NULL
      AND (
        (NEW.command_type = 'PAYMENT_VOID'
          AND original.command_type = 'PAYMENT_AUTHORIZE'
          AND NEW.amount_cents IS NULL AND NEW.currency IS NULL)
        OR (NEW.command_type = 'PAYMENT_REFUND'
          AND original.command_type = 'PAYMENT_CAPTURE'
          AND NEW.amount_cents = original.amount_cents
          AND NEW.currency = original.currency)
        OR (NEW.command_type = 'WAREHOUSE_HOLD_RELEASE'
          AND original.command_type = 'WAREHOUSE_HOLD_CREATE'
          AND NEW.amount_cents IS NULL AND NEW.currency IS NULL)
      )
  ))
BEGIN SELECT RAISE(ABORT, 'workflow command compensation binding mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER `workflow_commands_exchange_trade_aggregate_binding`
BEFORE INSERT ON `workflow_commands`
WHEN NEW.runtime_mode <> 'DEMO' AND NEW.workflow_type = 'EXCHANGE_TRADE' AND NOT EXISTS (
  SELECT 1
  FROM exchange_trades trade
  JOIN custody_accounts escrow ON escrow.account_type = 'EXCHANGE_TRADE_ESCROW'
    AND escrow.entity_type = 'exchange_trade' AND escrow.entity_id = trade.id
    AND escrow.warehouse_code = trade.warehouse_code
  LEFT JOIN exchange_settlement_states settlement ON settlement.trade_id = trade.id
  WHERE trade.id = NEW.aggregate_id
    AND trade.buyer_member_id IS NEW.actor_member_id
    AND trade.runtime_mode = NEW.runtime_mode
    AND trade.business_date = NEW.business_date
    AND trade.status = 'PROCESSING'
    AND json_extract(NEW.payload_json, '$.tradeId') = trade.id
    AND COALESCE((
      SELECT SUM(balance.sealed_boxes)
      FROM custody_lot_balances balance
      WHERE balance.account_id = escrow.id
    ), 0) = trade.quantity
    AND (NEW.command_type IN ('PAYMENT_VOID', 'PAYMENT_REFUND') OR NOT EXISTS (
      SELECT 1
      FROM custody_lot_balances balance
      JOIN sealed_inventory_lots lot ON lot.id = balance.lot_id
      WHERE balance.account_id = escrow.id AND balance.sealed_boxes > 0
        AND COALESCE((
          SELECT event.verification_status
          FROM sealed_inventory_lot_events event
          WHERE event.lot_id = lot.id
          ORDER BY event.sequence DESC LIMIT 1
        ), lot.verification_status) <> 'VERIFIED'
    ))
    AND (
      (NEW.command_type = 'PAYMENT_AUTHORIZE'
        AND settlement.trade_id IS NULL
        AND NEW.predecessor_command_id IS NULL
        AND NEW.compensates_command_id IS NULL
        AND NEW.client_request_id = trade.client_request_id
        AND NEW.expected_state = 'PAYMENT_AUTHORIZATION_PENDING'
        AND NEW.success_state = 'PAYMENT_AUTHORIZED'
        AND NEW.rejection_state = 'PAYMENT_AUTHORIZATION_REJECTED'
        AND NEW.amount_cents = trade.total_cents AND NEW.currency = 'USD'
        AND NEW.sensitive_input_ref IS NOT NULL)
      OR (NEW.command_type = 'PAYMENT_CAPTURE'
        AND settlement.state = 'AUTHORIZED'
        AND NEW.compensates_command_id IS NULL
        AND NEW.expected_state = 'PAYMENT_CAPTURE_PENDING'
        AND NEW.success_state = 'PAYMENT_CAPTURED'
        AND NEW.rejection_state = 'PAYMENT_CAPTURE_REJECTED'
        AND NEW.amount_cents = trade.total_cents AND NEW.currency = 'USD'
        AND EXISTS (
          SELECT 1 FROM workflow_commands predecessor
          WHERE predecessor.id = NEW.predecessor_command_id
            AND predecessor.id = settlement.authorization_command_id
            AND predecessor.command_type = 'PAYMENT_AUTHORIZE'
            AND predecessor.status = 'SUCCEEDED'
            AND predecessor.provider_reference = settlement.authorization_reference
        ))
      OR (NEW.command_type = 'PAYMENT_VOID'
        AND settlement.state = 'CAPTURE_PENDING'
        AND NEW.expected_state = 'PAYMENT_VOID_PENDING'
        AND NEW.success_state = 'PAYMENT_VOIDED'
        AND NEW.rejection_state = 'PAYMENT_VOID_REJECTED'
        AND NEW.amount_cents IS NULL AND NEW.currency IS NULL
        AND NEW.compensates_command_id = settlement.authorization_command_id
        AND EXISTS (
          SELECT 1 FROM workflow_commands predecessor
          WHERE predecessor.id = NEW.predecessor_command_id
            AND predecessor.id = settlement.capture_command_id
            AND predecessor.command_type = 'PAYMENT_CAPTURE'
            AND predecessor.status = 'REJECTED'
        ))
      OR (NEW.command_type = 'PAYMENT_REFUND'
        AND settlement.state = 'CAPTURED'
        AND NEW.expected_state = 'PAYMENT_REFUND_PENDING'
        AND NEW.success_state = 'PAYMENT_REFUNDED'
        AND NEW.rejection_state = 'PAYMENT_REFUND_REJECTED'
        AND NEW.amount_cents = trade.total_cents AND NEW.currency = 'USD'
        AND NEW.predecessor_command_id = settlement.capture_command_id
        AND NEW.compensates_command_id = settlement.capture_command_id)
    )
)
BEGIN SELECT RAISE(ABORT, 'workflow command Exchange trade binding mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER workflow_commands_immutable_identity
BEFORE UPDATE ON workflow_commands
WHEN
  NEW.id IS NOT OLD.id
  OR NEW.workflow_type IS NOT OLD.workflow_type
  OR NEW.aggregate_id IS NOT OLD.aggregate_id
  OR NEW.actor_member_id IS NOT OLD.actor_member_id
  OR NEW.client_request_id IS NOT OLD.client_request_id
  OR NEW.request_id IS NOT OLD.request_id
  OR NEW.runtime_mode IS NOT OLD.runtime_mode
  OR NEW.business_date IS NOT OLD.business_date
  OR NEW.dedupe_key IS NOT OLD.dedupe_key
  OR NEW.predecessor_command_id IS NOT OLD.predecessor_command_id
  OR NEW.compensates_command_id IS NOT OLD.compensates_command_id
  OR NEW.command_type IS NOT OLD.command_type
  OR NEW.provider_key IS NOT OLD.provider_key
  OR NEW.provider_idempotency_key IS NOT OLD.provider_idempotency_key
  OR NEW.payload_version IS NOT OLD.payload_version
  OR NEW.payload_json IS NOT OLD.payload_json
  OR NEW.payload_sha256 IS NOT OLD.payload_sha256
  OR NEW.sensitive_input_ref IS NOT OLD.sensitive_input_ref
  OR NEW.expected_state IS NOT OLD.expected_state
  OR NEW.success_state IS NOT OLD.success_state
  OR NEW.rejection_state IS NOT OLD.rejection_state
  OR NEW.amount_cents IS NOT OLD.amount_cents
  OR NEW.currency IS NOT OLD.currency
  OR NEW.max_attempts IS NOT OLD.max_attempts
  OR NEW.created_at IS NOT OLD.created_at
BEGIN SELECT RAISE(ABORT, 'workflow command identity is immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `workflow_commands_member_payout_aggregate_binding`
BEFORE INSERT ON `workflow_commands`
WHEN NEW.command_type = 'PAYOUT_CREATE' AND NOT EXISTS (
  SELECT 1
  FROM payout_liabilities liability
  JOIN workflow_commands origin ON origin.id = liability.originating_command_id
  JOIN workflow_domain_projections origin_projection
    ON origin_projection.command_id = origin.id
    AND origin_projection.command_status = 'SUCCEEDED'
    AND origin_projection.evidence_sha256 = liability.evidence_sha256
  WHERE liability.id = NEW.aggregate_id
    AND NEW.workflow_type = 'MEMBER_PAYOUT'
    AND liability.status = 'APPROVED'
    AND liability.payout_command_id IS NULL
    AND NEW.actor_member_id IS liability.beneficiary_member_id
    AND NEW.runtime_mode = liability.runtime_mode
    AND NEW.business_date = origin.business_date
    AND NEW.predecessor_command_id IS NULL
    AND NEW.compensates_command_id IS NULL
    AND NEW.payload_version = 1
    AND NEW.sensitive_input_ref IS NOT NULL
    AND NEW.expected_state = 'PAYOUT_APPROVED'
    AND NEW.success_state = 'RELEASED'
    AND NEW.rejection_state = 'MANUAL_REVIEW'
    AND NEW.amount_cents = liability.amount_cents
    AND NEW.currency = liability.currency
    AND json_extract(NEW.payload_json, '$.liabilityId') = liability.id
    AND json_extract(NEW.payload_json, '$.sourceType') = liability.source_type
    AND json_extract(NEW.payload_json, '$.sourceId') = liability.source_id
    AND json_extract(NEW.payload_json, '$.beneficiaryKind') = liability.beneficiary_kind
    AND json_extract(NEW.payload_json, '$.beneficiaryMemberId') IS liability.beneficiary_member_id
    AND json_extract(NEW.payload_json, '$.beneficiaryReference') = liability.beneficiary_reference
    AND json_extract(NEW.payload_json, '$.amountCents') = liability.amount_cents
    AND json_extract(NEW.payload_json, '$.currency') = liability.currency
    AND json_extract(NEW.payload_json, '$.liabilityEvidenceSha256') = liability.evidence_sha256
)
BEGIN SELECT RAISE(ABORT, 'workflow member payout binding mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER workflow_commands_no_delete
BEFORE DELETE ON workflow_commands
BEGIN SELECT RAISE(ABORT, 'workflow commands cannot be deleted'); END;
--> statement-breakpoint
CREATE TRIGGER `workflow_commands_order_aggregate_binding`
BEFORE INSERT ON `workflow_commands`
WHEN NEW.runtime_mode <> 'DEMO' AND NEW.workflow_type = 'ORDER' AND NOT EXISTS (
  SELECT 1
  FROM commerce_orders orders
  JOIN order_allocations allocation ON allocation.order_id = orders.id
  JOIN custody_accounts escrow ON escrow.account_type = 'ORDER_ESCROW'
    AND escrow.entity_type = 'order' AND escrow.entity_id = orders.id
    AND escrow.warehouse_code = allocation.warehouse_code
  WHERE orders.id = NEW.aggregate_id
    AND orders.member_id IS NEW.actor_member_id
    AND orders.runtime_mode = NEW.runtime_mode
    AND orders.business_date = NEW.business_date
    AND allocation.state = 'ESCROWED'
    AND json_extract(NEW.payload_json, '$.orderId') = orders.id
    AND COALESCE((
      SELECT SUM(balance.sealed_boxes)
      FROM custody_lot_balances balance
      WHERE balance.account_id = escrow.id
    ), 0) = orders.quantity
    AND (NEW.command_type IN ('PAYMENT_VOID', 'PAYMENT_REFUND') OR NOT EXISTS (
      SELECT 1
      FROM custody_lot_balances balance
      JOIN sealed_inventory_lots lot ON lot.id = balance.lot_id
      WHERE balance.account_id = escrow.id AND balance.sealed_boxes > 0
        AND COALESCE((
          SELECT event.verification_status
          FROM sealed_inventory_lot_events event
          WHERE event.lot_id = lot.id
          ORDER BY event.sequence DESC LIMIT 1
        ), lot.verification_status) <> 'VERIFIED'
    ))
    AND (
      (NEW.command_type = 'PAYMENT_AUTHORIZE'
        AND orders.status = 'PAYMENT_AUTHORIZATION_PENDING'
        AND NEW.predecessor_command_id IS NULL
        AND NEW.compensates_command_id IS NULL
        AND NEW.expected_state = 'PAYMENT_AUTHORIZATION_PENDING'
        AND NEW.success_state = 'AUTHORIZED'
        AND NEW.rejection_state = 'DECLINED'
        AND NEW.amount_cents = orders.amount_cents AND NEW.currency = 'USD'
        AND NEW.client_request_id = orders.client_request_id
        AND NEW.sensitive_input_ref IS NOT NULL)
      OR (NEW.command_type = 'WAREHOUSE_HOLD_CREATE'
        AND orders.status = 'AUTHORIZED'
        AND NEW.compensates_command_id IS NULL
        AND orders.payment_authorization_expires_at IS NOT NULL
        AND orders.payment_authorization_expires_at > NEW.available_at
        AND NEW.expected_state = 'WAREHOUSE_HOLD_PENDING'
        AND NEW.success_state = 'WAREHOUSE_HELD'
        AND NEW.rejection_state = 'VOID_REQUIRED'
        AND NEW.amount_cents IS NULL AND NEW.currency IS NULL
        AND EXISTS (
          SELECT 1 FROM workflow_commands predecessor
          WHERE predecessor.id = NEW.predecessor_command_id
            AND predecessor.command_type = 'PAYMENT_AUTHORIZE'
            AND predecessor.status = 'SUCCEEDED'
            AND predecessor.provider_reference = orders.payment_authorization_ref
        ))
      OR (NEW.command_type = 'PAYMENT_CAPTURE'
        AND orders.status = 'WAREHOUSE_HELD'
        AND NEW.compensates_command_id IS NULL
        AND NEW.expected_state = 'PAYMENT_CAPTURE_PENDING'
        AND NEW.success_state = 'PAYMENT_CAPTURED'
        AND NEW.rejection_state = 'HOLD_RELEASE_REQUIRED'
        AND NEW.amount_cents = orders.amount_cents AND NEW.currency = 'USD'
        AND EXISTS (
          SELECT 1 FROM workflow_commands predecessor
          WHERE predecessor.id = NEW.predecessor_command_id
            AND predecessor.command_type = 'WAREHOUSE_HOLD_CREATE'
            AND predecessor.status = 'SUCCEEDED'
            AND predecessor.provider_reference = orders.warehouse_hold_ref
        ))
      OR (NEW.command_type = 'WAREHOUSE_CUSTODY_CONFIRM'
        AND orders.status = 'PAYMENT_CAPTURED'
        AND NEW.compensates_command_id IS NULL
        AND NEW.expected_state = 'CUSTODY_CONFIRM_PENDING'
        AND NEW.success_state = CASE orders.fulfillment WHEN 'STORAGE' THEN 'ALLOCATED' WHEN 'SHIP' THEN 'SHIP_RESERVED' ELSE 'PICKUP_RESERVED' END
        AND NEW.rejection_state = 'REFUND_REQUIRED'
        AND NEW.amount_cents IS NULL AND NEW.currency IS NULL
        AND EXISTS (
          SELECT 1 FROM workflow_commands predecessor
          WHERE predecessor.id = NEW.predecessor_command_id
            AND predecessor.command_type = 'PAYMENT_CAPTURE'
            AND predecessor.status = 'SUCCEEDED'
            AND predecessor.provider_reference = orders.payment_capture_ref
        ))
      OR (NEW.command_type = 'PAYMENT_VOID'
        AND orders.status = 'VOID_REQUIRED'
        AND NEW.expected_state = 'VOID_PENDING'
        AND NEW.success_state = 'CANCELLED'
        AND NEW.rejection_state = 'MANUAL_REVIEW'
        AND NEW.amount_cents IS NULL AND NEW.currency IS NULL
        AND EXISTS (
          SELECT 1 FROM workflow_commands original
          WHERE original.id = NEW.compensates_command_id
            AND original.command_type = 'PAYMENT_AUTHORIZE'
            AND original.status = 'SUCCEEDED'
            AND original.provider_reference = orders.payment_authorization_ref
        ))
      OR (NEW.command_type = 'WAREHOUSE_HOLD_RELEASE'
        AND orders.status = 'HOLD_RELEASE_REQUIRED'
        AND NEW.expected_state = 'HOLD_RELEASE_PENDING'
        AND NEW.success_state IN ('VOID_REQUIRED', 'CANCELLED')
        AND NEW.rejection_state = 'MANUAL_REVIEW'
        AND NEW.amount_cents IS NULL AND NEW.currency IS NULL
        AND EXISTS (
          SELECT 1 FROM workflow_commands original
          WHERE original.id = NEW.compensates_command_id
            AND original.command_type = 'WAREHOUSE_HOLD_CREATE'
            AND original.status = 'SUCCEEDED'
            AND original.provider_reference = orders.warehouse_hold_ref
        ))
      OR (NEW.command_type = 'PAYMENT_REFUND'
        AND orders.status = 'REFUND_REQUIRED'
        AND NEW.expected_state = 'REFUND_PENDING'
        AND NEW.success_state = 'HOLD_RELEASE_REQUIRED'
        AND NEW.rejection_state = 'MANUAL_REVIEW'
        AND NEW.amount_cents = orders.amount_cents AND NEW.currency = 'USD'
        AND EXISTS (
          SELECT 1 FROM workflow_commands original
          WHERE original.id = NEW.compensates_command_id
            AND original.command_type = 'PAYMENT_CAPTURE'
            AND original.status = 'SUCCEEDED'
            AND original.provider_reference = orders.payment_capture_ref
        ))
    )
)
BEGIN SELECT RAISE(ABORT, 'workflow command order binding mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER `workflow_commands_payout_foundation_type_binding`
BEFORE INSERT ON `workflow_commands`
WHEN (
  NEW.workflow_type IN ('BUYBACK_SETTLEMENT', 'MEMBER_PAYOUT')
  OR NEW.command_type IN ('BUYBACK_CASH_RELEASE', 'PAYOUT_CREATE')
) AND NOT (
  (NEW.workflow_type = 'BUYBACK_SETTLEMENT' AND NEW.command_type = 'BUYBACK_CASH_RELEASE')
  OR (NEW.workflow_type = 'MEMBER_PAYOUT' AND NEW.command_type = 'PAYOUT_CREATE')
)
BEGIN SELECT RAISE(ABORT, 'workflow payout foundation type mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER `workflow_commands_predecessor_binding`
BEFORE INSERT ON `workflow_commands`
WHEN NEW.predecessor_command_id IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM workflow_commands predecessor
  WHERE predecessor.id = NEW.predecessor_command_id
    AND predecessor.id <> NEW.id
    AND predecessor.workflow_type = NEW.workflow_type
    AND predecessor.aggregate_id = NEW.aggregate_id
    AND predecessor.runtime_mode = NEW.runtime_mode
    AND predecessor.business_date = NEW.business_date
    AND (
      predecessor.status = 'SUCCEEDED'
      OR (NEW.compensates_command_id IS NOT NULL AND predecessor.status = 'REJECTED')
      OR (NEW.command_type = 'PAYMENT_VOID'
        AND NEW.compensates_command_id IS NOT NULL
        AND predecessor.command_type = 'WAREHOUSE_HOLD_CREATE'
        AND predecessor.status = 'CANCELLED'
        AND predecessor.last_error_code = 'AUTHORIZATION_EXPIRED_BEFORE_HOLD_DISPATCH'
        AND predecessor.attempt_count = 0
        AND predecessor.dispatch_started_at IS NULL)
    )
)
BEGIN SELECT RAISE(ABORT, 'workflow command predecessor binding mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER workflow_commands_provider_result_set_once
BEFORE UPDATE ON workflow_commands
WHEN
  (OLD.provider_reference IS NOT NULL
    AND NEW.provider_reference IS NOT OLD.provider_reference)
  OR (OLD.result_json IS NOT NULL AND NEW.result_json IS NOT OLD.result_json)
  OR (OLD.result_sha256 IS NOT NULL
    AND NEW.result_sha256 IS NOT OLD.result_sha256)
BEGIN SELECT RAISE(ABORT, 'workflow command provider result is set-once'); END;
--> statement-breakpoint
CREATE TRIGGER workflow_commands_retry_exhaustion
BEFORE UPDATE ON workflow_commands
WHEN NEW.status = 'RETRY_WAIT' AND NEW.attempt_count >= NEW.max_attempts
BEGIN SELECT RAISE(ABORT, 'exhausted workflow command must dead-letter'); END;
--> statement-breakpoint
CREATE TRIGGER workflow_commands_sensitive_insert
BEFORE INSERT ON workflow_commands
WHEN EXISTS (
  SELECT 1 FROM json_tree(NEW.payload_json)
  WHERE key IS NOT NULL
    AND lower(replace(replace(replace(key, '_', ''), '-', ''), ' ', '')) IN (
      'pan', 'primaryaccountnumber', 'cardnumber', 'cvv', 'cvc', 'securitycode',
      'ssn', 'socialsecuritynumber', 'dob', 'dateofbirth', 'birthdate',
      'document', 'documentnumber', 'documentimage', 'identitydocument',
      'biometric', 'biometrics', 'address', 'streetaddress',
      'rawbody', 'rawpayload', 'rawwebhook', 'apikey', 'secret',
      'webhooksecret', 'password', 'token', 'paymentmethodtoken',
      'bankaccount', 'routingnumber'
    )
)
BEGIN SELECT RAISE(ABORT, 'workflow command payload contains forbidden sensitive data'); END;
--> statement-breakpoint
CREATE TRIGGER workflow_commands_sensitive_update
BEFORE UPDATE ON workflow_commands
WHEN EXISTS (
  SELECT 1 FROM json_tree(NEW.payload_json)
  WHERE key IS NOT NULL
    AND lower(replace(replace(replace(key, '_', ''), '-', ''), ' ', '')) IN (
      'pan', 'primaryaccountnumber', 'cardnumber', 'cvv', 'cvc', 'securitycode',
      'ssn', 'socialsecuritynumber', 'dob', 'dateofbirth', 'birthdate',
      'document', 'documentnumber', 'documentimage', 'identitydocument',
      'biometric', 'biometrics', 'address', 'streetaddress',
      'rawbody', 'rawpayload', 'rawwebhook', 'apikey', 'secret',
      'webhooksecret', 'password', 'token', 'paymentmethodtoken',
      'bankaccount', 'routingnumber'
    )
) OR (
  NEW.result_json IS NOT NULL AND EXISTS (
    SELECT 1 FROM json_tree(NEW.result_json)
    WHERE key IS NOT NULL
      AND lower(replace(replace(replace(key, '_', ''), '-', ''), ' ', '')) IN (
        'pan', 'primaryaccountnumber', 'cardnumber', 'cvv', 'cvc', 'securitycode',
        'ssn', 'socialsecuritynumber', 'dob', 'dateofbirth', 'birthdate',
        'document', 'documentnumber', 'documentimage', 'identitydocument',
        'biometric', 'biometrics', 'address', 'streetaddress',
        'rawbody', 'rawpayload', 'rawwebhook', 'apikey', 'secret',
        'webhooksecret', 'password', 'token', 'paymentmethodtoken',
        'bankaccount', 'routingnumber'
      )
  )
)
BEGIN SELECT RAISE(ABORT, 'workflow command result contains forbidden sensitive data'); END;
--> statement-breakpoint
CREATE TRIGGER workflow_commands_status_transition
BEFORE UPDATE ON workflow_commands
WHEN NOT (
  (OLD.status = 'PENDING' AND NEW.status IN ('IN_FLIGHT', 'CANCELLED'))
  OR (OLD.status = 'RETRY_WAIT' AND NEW.status IN ('IN_FLIGHT', 'CANCELLED'))
  OR (OLD.status = 'IN_FLIGHT' AND NEW.status IN (
    'IN_FLIGHT', 'WAITING_PROVIDER', 'RETRY_WAIT',
    'RECONCILIATION_REQUIRED', 'SUCCEEDED', 'REJECTED', 'DEAD_LETTER'
  ))
  OR (OLD.status = 'WAITING_PROVIDER' AND NEW.status IN (
    'SUCCEEDED', 'REJECTED', 'RECONCILIATION_REQUIRED', 'DEAD_LETTER'
  ))
  OR (OLD.status = 'RECONCILIATION_REQUIRED' AND NEW.status IN (
    'RETRY_WAIT', 'SUCCEEDED', 'REJECTED', 'DEAD_LETTER'
  ))
)
BEGIN SELECT RAISE(ABORT, 'illegal workflow command status transition'); END;
--> statement-breakpoint
CREATE TRIGGER workflow_commands_terminal_immutable
BEFORE UPDATE ON workflow_commands
WHEN OLD.status IN ('SUCCEEDED', 'REJECTED', 'DEAD_LETTER', 'CANCELLED')
BEGIN SELECT RAISE(ABORT, 'terminal workflow commands are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER workflow_commands_transition_shape
BEFORE UPDATE ON workflow_commands
WHEN
  NEW.updated_at < OLD.updated_at
  OR (
    OLD.status IN ('PENDING', 'RETRY_WAIT') AND NEW.status = 'IN_FLIGHT'
    AND NOT (
      NEW.claim_count = OLD.claim_count + 1
      AND NEW.attempt_count = OLD.attempt_count
      AND OLD.attempt_count < OLD.max_attempts
      AND OLD.available_at <= NEW.updated_at
      AND NEW.dispatch_started_at IS NULL
    )
  )
  OR (
    OLD.status IN ('PENDING', 'RETRY_WAIT') AND NEW.status = 'CANCELLED'
    AND NOT (
      NEW.claim_count = OLD.claim_count
      AND NEW.attempt_count = OLD.attempt_count
    )
  )
  OR (
    OLD.status = 'IN_FLIGHT' AND NEW.status = 'IN_FLIGHT'
    AND NOT (
      (
        OLD.lease_expires_at <= NEW.updated_at
        AND OLD.dispatch_started_at IS NULL
        AND NEW.claim_count = OLD.claim_count + 1
        AND NEW.attempt_count = OLD.attempt_count
        AND NEW.lease_token <> OLD.lease_token
        AND NEW.dispatch_started_at IS NULL
      )
      OR (
        NEW.claim_count = OLD.claim_count
        AND NEW.attempt_count = OLD.attempt_count + 1
        AND OLD.attempt_count < OLD.max_attempts
        AND OLD.dispatch_started_at IS NULL
        AND NEW.dispatch_started_at = NEW.updated_at
        AND NEW.lease_owner = OLD.lease_owner
        AND NEW.lease_token = OLD.lease_token
        AND NEW.lease_token_sha256 = OLD.lease_token_sha256
        AND NEW.lease_expires_at >= OLD.lease_expires_at
      )
      OR (
        NEW.claim_count = OLD.claim_count
        AND NEW.attempt_count = OLD.attempt_count
        AND NEW.dispatch_started_at IS OLD.dispatch_started_at
        AND NEW.lease_owner = OLD.lease_owner
        AND NEW.lease_token = OLD.lease_token
        AND NEW.lease_token_sha256 = OLD.lease_token_sha256
        AND NEW.lease_expires_at > OLD.lease_expires_at
      )
    )
  )
  OR (
    OLD.status = 'IN_FLIGHT' AND NEW.status <> 'IN_FLIGHT'
    AND NOT (
      NEW.claim_count = OLD.claim_count
      AND NEW.attempt_count = OLD.attempt_count
      AND (
        (OLD.lease_expires_at > NEW.updated_at
          AND (OLD.dispatch_started_at IS NOT NULL OR NEW.status = 'RETRY_WAIT'))
        OR (OLD.lease_expires_at <= NEW.updated_at
          AND OLD.dispatch_started_at IS NULL
          AND NEW.status = 'RETRY_WAIT')
        OR (OLD.lease_expires_at <= NEW.updated_at
          AND OLD.dispatch_started_at IS NOT NULL
          AND NEW.status = 'RECONCILIATION_REQUIRED')
      )
    )
  )
  OR (
    OLD.status IN ('WAITING_PROVIDER', 'RECONCILIATION_REQUIRED')
    AND NOT (
      NEW.claim_count = OLD.claim_count
      AND NEW.attempt_count = OLD.attempt_count
    )
  )
BEGIN SELECT RAISE(ABORT, 'workflow command transition counters or lease fence mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER `workflow_domain_projections_binding`
BEFORE INSERT ON `workflow_domain_projections`
WHEN NOT EXISTS (
  SELECT 1 FROM workflow_commands command
  WHERE command.id = NEW.command_id
    AND (
      command.runtime_mode <> 'DEMO'
      OR (command.workflow_type = 'BUYBACK_SETTLEMENT'
        AND command.command_type = 'BUYBACK_CASH_RELEASE')
      OR (command.workflow_type = 'MEMBER_PAYOUT'
        AND command.command_type = 'PAYOUT_CREATE')
    )
    AND command.workflow_type = NEW.workflow_type
    AND command.aggregate_id = NEW.aggregate_id
    AND command.status = NEW.command_status
    AND command.status IN ('SUCCEEDED', 'REJECTED', 'RECONCILIATION_REQUIRED', 'DEAD_LETTER')
    AND command.last_attempt_evidence_sha256 = NEW.evidence_sha256
    AND command.updated_at = NEW.projected_at
)
BEGIN SELECT RAISE(ABORT, 'workflow domain projection does not match its terminal command'); END;
--> statement-breakpoint
CREATE TRIGGER `workflow_domain_projections_no_delete`
BEFORE DELETE ON `workflow_domain_projections`
BEGIN SELECT RAISE(ABORT, 'workflow domain projections cannot be deleted'); END;
--> statement-breakpoint
CREATE TRIGGER `workflow_domain_projections_no_update`
BEFORE UPDATE ON `workflow_domain_projections`
BEGIN SELECT RAISE(ABORT, 'workflow domain projections are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `workflow_provider_outcomes_binding`
BEFORE INSERT ON `workflow_provider_outcomes`
WHEN NOT (
  (
    NEW.source_type = 'DISPATCH'
    AND NEW.webhook_delivery_id IS NULL
    AND EXISTS (
      SELECT 1 FROM workflow_commands command
      JOIN workflow_command_attempt_events dispatch
        ON dispatch.command_id = command.id
        AND dispatch.event_type = 'DISPATCH_STARTED'
        AND dispatch.claim_count = NEW.claim_count
        AND dispatch.attempt_count = NEW.attempt_count
        AND dispatch.lease_token_sha256 = NEW.lease_token_sha256
      WHERE command.id = NEW.command_id
        AND command.provider_key = NEW.provider_key
        AND command.provider_key <> 'INTERNAL'
        AND NEW.received_at >= dispatch.occurred_at
    )
  )
  OR (
    NEW.source_type = 'WEBHOOK'
    AND EXISTS (
      SELECT 1
      FROM workflow_webhook_deliveries delivery
      JOIN provider_webhook_raw_evidence raw ON raw.id = delivery.raw_evidence_id
      JOIN integration_webhook_inbox inbox ON inbox.id = delivery.inbox_id
      JOIN workflow_commands command ON command.id = delivery.command_id
      JOIN workflow_command_attempt_events dispatch
        ON dispatch.command_id = command.id
        AND dispatch.event_type = 'DISPATCH_STARTED'
        AND dispatch.claim_count = NEW.claim_count
        AND dispatch.attempt_count = NEW.attempt_count
        AND dispatch.lease_token_sha256 = NEW.lease_token_sha256
      WHERE delivery.id = NEW.webhook_delivery_id
        AND command.id = NEW.command_id
        AND command.provider_key = NEW.provider_key
        AND command.provider_key = inbox.provider_key
        AND delivery.incoming_correlation_key = command.provider_idempotency_key
        AND delivery.outcome_evidence_sha256 = NEW.outcome_evidence_sha256
        AND raw.inbox_id = inbox.id
        AND raw.provider_key = inbox.provider_key
        AND NEW.received_at >= raw.received_at
        AND NEW.received_at >= dispatch.occurred_at
    )
  )
)
OR NOT (
  (NEW.outcome_kind = 'SUCCEEDED'
    AND NEW.provider_reference IS NOT NULL
    AND NEW.error_code IS NULL AND NEW.reason_code IS NOT NULL)
  OR (NEW.outcome_kind = 'REJECTED'
    AND NEW.provider_reference IS NOT NULL
    AND NEW.error_code IS NOT NULL AND NEW.reason_code IS NOT NULL)
  OR (NEW.outcome_kind = 'PENDING'
    AND NEW.provider_reference IS NOT NULL
    AND NEW.error_code IS NULL)
  OR (NEW.outcome_kind = 'RETRYABLE_FAILURE'
    AND NEW.provider_reference IS NULL
    AND NEW.error_code IS NOT NULL)
  OR (NEW.outcome_kind = 'UNKNOWN'
    AND NEW.error_code IS NOT NULL)
)
BEGIN SELECT RAISE(ABORT, 'provider outcome is not bound to its dispatched command fence'); END;
--> statement-breakpoint
CREATE TRIGGER `workflow_provider_outcomes_no_delete`
BEFORE DELETE ON `workflow_provider_outcomes`
BEGIN SELECT RAISE(ABORT, 'provider outcomes are append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `workflow_provider_outcomes_no_update`
BEFORE UPDATE ON `workflow_provider_outcomes`
BEGIN SELECT RAISE(ABORT, 'provider outcomes are append-only'); END;
--> statement-breakpoint
CREATE TRIGGER workflow_state_events_command_binding
BEFORE INSERT ON workflow_state_events
WHEN NEW.command_id IS NULL OR NOT EXISTS (
  SELECT 1 FROM workflow_commands command
  WHERE command.id = NEW.command_id
    AND command.workflow_type = NEW.workflow_type
    AND command.aggregate_id = NEW.aggregate_id
    AND command.created_at <= NEW.occurred_at
)
BEGIN SELECT RAISE(ABORT, 'workflow state command binding mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER `workflow_state_events_exchange_projection_binding`
BEFORE INSERT ON `workflow_state_events`
WHEN NEW.workflow_type = 'EXCHANGE_TRADE'
  AND NEW.event_type IN ('COMMAND_SUCCEEDED', 'COMMAND_REJECTED', 'MANUAL_REVIEW_REQUIRED')
  AND EXISTS (
    SELECT 1 FROM workflow_commands command
    WHERE command.id = NEW.command_id AND command.runtime_mode <> 'DEMO'
  )
  AND NOT EXISTS (
    SELECT 1
    FROM workflow_commands command
    JOIN workflow_domain_projections projection ON projection.command_id = command.id
    JOIN exchange_trades trade ON trade.id = command.aggregate_id
    JOIN exchange_settlement_states settlement ON settlement.trade_id = trade.id
    WHERE command.id = NEW.command_id
      AND projection.command_status = command.status
      AND projection.evidence_sha256 = NEW.evidence_sha256
      AND (
        (command.command_type = 'PAYMENT_AUTHORIZE'
          AND NEW.event_type = 'COMMAND_SUCCEEDED'
          AND command.status = 'SUCCEEDED' AND trade.status = 'PROCESSING'
          AND settlement.state = 'AUTHORIZED'
          AND settlement.authorization_command_id = command.id
          AND settlement.authorization_reference = command.provider_reference)
        OR (command.command_type = 'PAYMENT_AUTHORIZE'
          AND NEW.event_type = 'COMMAND_REJECTED'
          AND command.status = 'REJECTED' AND trade.status = 'FAILED_RELEASED'
          AND settlement.state = 'FAILED_RELEASED')
        OR (command.command_type = 'PAYMENT_CAPTURE'
          AND NEW.event_type = 'COMMAND_SUCCEEDED'
          AND command.status = 'SUCCEEDED'
          AND settlement.capture_command_id = command.id
          AND settlement.capture_reference = command.provider_reference
          AND EXISTS (
            SELECT 1 FROM exchange_payment_events payment
            WHERE payment.command_id = command.id
              AND payment.trade_id = trade.id
              AND payment.event_type = 'CAPTURED'
              AND payment.provider_reference = command.provider_reference
          )
          AND (
            (trade.status = 'ALLOCATED' AND settlement.state = 'SETTLED')
            OR (trade.status = 'PROCESSING' AND settlement.state = 'REFUND_PENDING'
              AND EXISTS (
                SELECT 1 FROM workflow_commands refund
                WHERE refund.id = settlement.compensation_command_id
                  AND refund.workflow_type = 'EXCHANGE_TRADE'
                  AND refund.aggregate_id = trade.id
                  AND refund.command_type = 'PAYMENT_REFUND'
                  AND refund.status = 'PENDING'
                  AND refund.predecessor_command_id = command.id
                  AND refund.compensates_command_id = command.id
                  AND json_extract(refund.payload_json, '$.reasonCode') = settlement.failure_code
              ))
          ))
        OR (command.command_type = 'PAYMENT_CAPTURE'
          AND NEW.event_type = 'COMMAND_REJECTED'
          AND command.status = 'REJECTED' AND trade.status = 'PROCESSING'
          AND settlement.state = 'CAPTURE_PENDING'
          AND settlement.capture_command_id = command.id
          AND settlement.failure_code = command.last_error_code)
        OR (command.command_type IN ('PAYMENT_VOID', 'PAYMENT_REFUND')
          AND NEW.event_type = 'COMMAND_SUCCEEDED'
          AND command.status = 'SUCCEEDED'
          AND trade.status IN ('FAILED_RELEASED', 'CANCELLED')
          AND (
            (command.command_type = 'PAYMENT_VOID'
              AND settlement.state = 'FAILED_RELEASED'
              AND settlement.compensation_command_id = command.id
              AND EXISTS (
                SELECT 1 FROM exchange_payment_events payment
                WHERE payment.command_id = command.id
                  AND payment.trade_id = trade.id
                  AND payment.event_type = 'VOIDED'
                  AND payment.provider_reference = command.provider_reference
              ))
            OR (command.command_type = 'PAYMENT_REFUND'
              AND settlement.state = 'FAILED_RELEASED'
              AND settlement.compensation_command_id = command.id
              AND settlement.capture_reference IS NOT NULL
              AND settlement.captured_at IS NOT NULL
              AND settlement.settled_at IS NULL
              AND EXISTS (
                SELECT 1 FROM exchange_payment_events payment
                WHERE payment.command_id = command.id
                  AND payment.trade_id = trade.id
                  AND payment.event_type = 'REFUNDED'
                  AND payment.provider_reference = command.provider_reference
              ))
          ))
        OR (command.command_type IN ('PAYMENT_VOID', 'PAYMENT_REFUND')
          AND NEW.event_type = 'COMMAND_REJECTED'
          AND command.status = 'REJECTED'
          AND trade.status = 'MANUAL_REVIEW'
          AND settlement.state = 'MANUAL_REVIEW'
          AND settlement.failure_code = command.last_error_code)
        OR (NEW.event_type = 'MANUAL_REVIEW_REQUIRED'
          AND command.status IN ('RECONCILIATION_REQUIRED', 'DEAD_LETTER')
          AND trade.status = 'MANUAL_REVIEW'
          AND settlement.state = 'MANUAL_REVIEW')
      )
  )
BEGIN SELECT RAISE(ABORT, 'Exchange state event lacks its canonical settlement projection'); END;
--> statement-breakpoint
CREATE TRIGGER workflow_state_events_no_delete
BEFORE DELETE ON workflow_state_events
BEGIN SELECT RAISE(ABORT, 'workflow state events are append-only'); END;
--> statement-breakpoint
CREATE TRIGGER workflow_state_events_no_update
BEFORE UPDATE ON workflow_state_events
BEGIN SELECT RAISE(ABORT, 'workflow state events are append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `workflow_state_events_order_projection_binding`
BEFORE INSERT ON `workflow_state_events`
WHEN NEW.workflow_type = 'ORDER'
  AND NEW.event_type IN ('COMMAND_SUCCEEDED', 'COMMAND_REJECTED', 'COMMAND_CANCELLED', 'MANUAL_REVIEW_REQUIRED')
  AND EXISTS (
    SELECT 1 FROM workflow_commands command
    WHERE command.id = NEW.command_id AND command.runtime_mode <> 'DEMO'
  )
  AND NOT EXISTS (
    SELECT 1
    FROM workflow_commands command
    JOIN workflow_domain_projections projection ON projection.command_id = command.id
    JOIN commerce_orders orders ON orders.id = command.aggregate_id
    JOIN order_allocations allocation ON allocation.order_id = orders.id
    WHERE command.id = NEW.command_id
      AND projection.command_status = command.status
      AND projection.evidence_sha256 = NEW.evidence_sha256
      AND (
        (NEW.event_type = 'COMMAND_SUCCEEDED'
          AND command.status = 'SUCCEEDED' AND orders.status = command.success_state)
        OR (NEW.event_type = 'COMMAND_REJECTED'
          AND command.status = 'REJECTED' AND orders.status = command.rejection_state
          AND orders.failure_code = command.last_error_code)
        OR (NEW.event_type = 'MANUAL_REVIEW_REQUIRED'
          AND command.status IN ('RECONCILIATION_REQUIRED', 'DEAD_LETTER')
          AND orders.status = 'MANUAL_REVIEW'
          AND orders.failure_code = command.last_error_code)
      )
      AND (
        orders.status NOT IN ('DECLINED', 'CANCELLED')
        OR allocation.state = 'RELEASED'
      )
  )
  AND NOT (
    NEW.event_type = 'COMMAND_CANCELLED'
    AND EXISTS (
      SELECT 1
      FROM workflow_commands command
      JOIN commerce_orders orders ON orders.id = command.aggregate_id
      JOIN order_allocations allocation ON allocation.order_id = orders.id
      WHERE command.id = NEW.command_id
        AND command.command_type = 'WAREHOUSE_HOLD_CREATE'
        AND command.status = 'CANCELLED'
        AND command.last_error_code = 'AUTHORIZATION_EXPIRED_BEFORE_HOLD_DISPATCH'
        AND command.attempt_count = 0
        AND command.dispatch_started_at IS NULL
        AND orders.status = command.rejection_state
        AND orders.failure_code = command.last_error_code
        AND allocation.state = 'ESCROWED'
        AND NEW.evidence_sha256 = command.payload_sha256
    )
  )
BEGIN SELECT RAISE(ABORT, 'order state event lacks its canonical phase projection'); END;
--> statement-breakpoint
CREATE TRIGGER workflow_state_events_predecessor
BEFORE INSERT ON workflow_state_events
WHEN
  NEW.workflow_sequence <> COALESCE((
    SELECT MAX(workflow_sequence) + 1
    FROM workflow_state_events
    WHERE workflow_type = NEW.workflow_type
      AND aggregate_id = NEW.aggregate_id
  ), 1)
  OR NEW.from_state <> COALESCE((
    SELECT to_state
    FROM workflow_state_events
    WHERE workflow_type = NEW.workflow_type
      AND aggregate_id = NEW.aggregate_id
    ORDER BY workflow_sequence DESC
    LIMIT 1
  ), 'NONE')
  OR NEW.occurred_at < COALESCE((
    SELECT occurred_at
    FROM workflow_state_events
    WHERE workflow_type = NEW.workflow_type
      AND aggregate_id = NEW.aggregate_id
    ORDER BY workflow_sequence DESC
    LIMIT 1
  ), 0)
BEGIN SELECT RAISE(ABORT, 'workflow state predecessor or time mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER `workflow_state_events_result_binding`
BEFORE INSERT ON `workflow_state_events`
WHEN NOT EXISTS (
  SELECT 1 FROM workflow_commands command
  WHERE command.id = NEW.command_id
    AND NEW.request_id = command.request_id
    AND (
      (NEW.event_type = 'COMMAND_REQUESTED'
        AND command.status = 'PENDING'
        AND NEW.to_state = command.expected_state
        AND NEW.evidence_sha256 = command.payload_sha256
        AND NEW.provider_reference IS NULL)
      OR (NEW.event_type = 'COMMAND_SUCCEEDED'
        AND command.status = 'SUCCEEDED'
        AND (NEW.from_state = command.expected_state
          OR (NEW.from_state = 'MANUAL_REVIEW'
            AND NEW.source_type = 'PROVIDER'
            AND EXISTS (
              SELECT 1 FROM workflow_state_events prior
              WHERE prior.command_id = command.id
                AND prior.event_type = 'MANUAL_REVIEW_REQUIRED'
                AND prior.to_state = 'MANUAL_REVIEW'
            )))
        AND NEW.to_state = command.success_state
        AND NEW.evidence_sha256 = command.result_sha256
        AND NEW.provider_reference IS command.provider_reference
        AND (NEW.source_type <> 'PROVIDER' OR NEW.from_state = command.expected_state OR EXISTS (
          SELECT 1 FROM workflow_provider_outcomes outcome
          WHERE outcome.command_id = command.id
            AND outcome.source_type = 'DISPATCH'
            AND outcome.claim_count = command.claim_count
            AND outcome.attempt_count = command.attempt_count
            AND outcome.outcome_kind = 'SUCCEEDED'
            AND outcome.provider_reference IS command.provider_reference
            AND outcome.result_sha256 = command.result_sha256
        )))
      OR (NEW.event_type = 'COMMAND_REJECTED'
        AND command.status = 'REJECTED'
        AND (NEW.from_state = command.expected_state
          OR (NEW.from_state = 'MANUAL_REVIEW'
            AND NEW.source_type = 'PROVIDER'
            AND EXISTS (
              SELECT 1 FROM workflow_state_events prior
              WHERE prior.command_id = command.id
                AND prior.event_type = 'MANUAL_REVIEW_REQUIRED'
                AND prior.to_state = 'MANUAL_REVIEW'
            )))
        AND NEW.to_state = command.rejection_state
        AND NEW.evidence_sha256 = command.result_sha256
        AND NEW.provider_reference IS command.provider_reference
        AND (NEW.source_type <> 'PROVIDER' OR NEW.from_state = command.expected_state OR EXISTS (
          SELECT 1 FROM workflow_provider_outcomes outcome
          WHERE outcome.command_id = command.id
            AND outcome.source_type = 'DISPATCH'
            AND outcome.claim_count = command.claim_count
            AND outcome.attempt_count = command.attempt_count
            AND outcome.outcome_kind = 'REJECTED'
            AND outcome.provider_reference IS command.provider_reference
            AND outcome.result_sha256 = command.result_sha256
            AND outcome.error_code IS command.last_error_code
        )))
      OR (NEW.event_type = 'COMMAND_CANCELLED'
        AND command.status = 'CANCELLED'
        AND NEW.from_state = command.expected_state
        AND NEW.to_state = command.rejection_state
        AND NEW.evidence_sha256 = command.payload_sha256)
      OR (NEW.event_type = 'MANUAL_REVIEW_REQUIRED'
        AND command.status IN ('RECONCILIATION_REQUIRED', 'DEAD_LETTER')
        AND NEW.from_state = command.expected_state
        AND NEW.to_state = 'MANUAL_REVIEW'
        AND NEW.evidence_sha256 = command.last_attempt_evidence_sha256)
    )
)
BEGIN SELECT RAISE(ABORT, 'workflow state event does not match command result'); END;
--> statement-breakpoint
CREATE TRIGGER workflow_state_events_sensitive
BEFORE INSERT ON workflow_state_events
WHEN EXISTS (
  SELECT 1 FROM json_tree(NEW.detail_json)
  WHERE key IS NOT NULL
    AND lower(replace(replace(replace(key, '_', ''), '-', ''), ' ', '')) IN (
      'pan', 'primaryaccountnumber', 'cardnumber', 'cvv', 'cvc', 'securitycode',
      'ssn', 'socialsecuritynumber', 'dob', 'dateofbirth', 'birthdate',
      'document', 'documentnumber', 'documentimage', 'identitydocument',
      'biometric', 'biometrics', 'address', 'streetaddress',
      'rawbody', 'rawpayload', 'rawwebhook', 'apikey', 'secret',
      'webhooksecret', 'password', 'token', 'paymentmethodtoken',
      'bankaccount', 'routingnumber'
    )
)
BEGIN SELECT RAISE(ABORT, 'workflow state detail contains forbidden sensitive data'); END;
--> statement-breakpoint
CREATE TRIGGER workflow_state_events_source_binding
BEFORE INSERT ON workflow_state_events
WHEN NOT (
  (NEW.source_type = 'MEMBER'
    AND NEW.actor_member_id IS NOT NULL
    AND NEW.webhook_inbox_id IS NULL
    AND NEW.provider_reference IS NULL)
  OR (NEW.source_type = 'OPERATIONS'
    AND NEW.actor_member_id IS NOT NULL
    AND NEW.webhook_inbox_id IS NULL)
  OR (NEW.source_type = 'SYSTEM'
    AND NEW.actor_member_id IS NULL
    AND NEW.webhook_inbox_id IS NULL)
  OR (NEW.source_type = 'PROVIDER'
    AND NEW.actor_member_id IS NULL
    AND NEW.webhook_inbox_id IS NULL
    AND NEW.command_id IS NOT NULL
    AND NEW.provider_reference IS NOT NULL)
  OR (NEW.source_type = 'WEBHOOK'
    AND NEW.actor_member_id IS NULL
    AND NEW.webhook_inbox_id IS NOT NULL
    AND NEW.command_id IS NOT NULL
    AND NEW.provider_reference IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM integration_webhook_inbox webhook
      JOIN workflow_commands command ON command.id = NEW.command_id
      WHERE webhook.id = NEW.webhook_inbox_id
        AND webhook.provider_key = command.provider_key
        AND webhook.verification_evidence_sha256 IS NOT NULL
        AND webhook.signature_verified_at IS NOT NULL
    ))
)
BEGIN SELECT RAISE(ABORT, 'workflow state source binding mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER `workflow_state_events_webhook_v18_binding`
BEFORE INSERT ON `workflow_state_events`
WHEN NEW.source_type = 'WEBHOOK' AND NOT EXISTS (
  SELECT 1
  FROM integration_webhook_inbox inbox
  JOIN workflow_webhook_deliveries delivery ON delivery.inbox_id = inbox.id
  JOIN workflow_provider_outcomes outcome
    ON outcome.webhook_delivery_id = delivery.id
    AND outcome.source_type = 'WEBHOOK'
  JOIN workflow_commands command ON command.id = delivery.command_id
  WHERE inbox.id = NEW.webhook_inbox_id
    AND command.id = NEW.command_id
    AND delivery.incoming_correlation_key = command.provider_idempotency_key
    AND outcome.outcome_kind IN ('SUCCEEDED', 'REJECTED')
    AND outcome.result_sha256 = NEW.evidence_sha256
    AND outcome.provider_reference IS NEW.provider_reference
    AND command.result_sha256 = outcome.result_sha256
)
BEGIN SELECT RAISE(ABORT, 'webhook state event lacks V18 signed outcome evidence'); END;
--> statement-breakpoint
CREATE TRIGGER `workflow_webhook_deliveries_binding`
BEFORE INSERT ON `workflow_webhook_deliveries`
WHEN NOT EXISTS (
  SELECT 1
  FROM provider_webhook_raw_evidence raw
  JOIN integration_webhook_inbox inbox ON inbox.id = raw.inbox_id
  LEFT JOIN workflow_commands command ON command.id = NEW.command_id
  WHERE raw.id = NEW.raw_evidence_id
    AND raw.inbox_id = NEW.inbox_id
    AND inbox.id = NEW.inbox_id
    AND raw.provider_key = inbox.provider_key
    AND raw.external_event_id = inbox.external_event_id
    AND NEW.created_at >= raw.received_at
    AND (NEW.command_id IS NULL OR (
      command.id IS NOT NULL
      AND command.provider_key = inbox.provider_key
      AND NEW.incoming_correlation_key = command.provider_idempotency_key
    ))
    AND (
      (NEW.resolution = 'CONFLICT' AND (
        NEW.incoming_event_type <> inbox.event_type
        OR NEW.incoming_correlation_key IS NOT inbox.correlation_key
        OR NEW.incoming_payload_sha256 <> inbox.payload_sha256
        OR EXISTS (
          SELECT 1 FROM workflow_webhook_deliveries prior
          WHERE (
              (prior.command_id = NEW.command_id
                AND prior.delivery_sequence IS NEW.delivery_sequence)
              OR prior.inbox_id = NEW.inbox_id
            )
            AND prior.outcome_evidence_sha256 <> NEW.outcome_evidence_sha256
        )
      ))
      OR (NEW.resolution <> 'CONFLICT'
        AND NEW.incoming_event_type = inbox.event_type
        AND NEW.incoming_correlation_key IS inbox.correlation_key
        AND NEW.incoming_payload_sha256 = inbox.payload_sha256)
    )
    AND (NEW.resolution <> 'DUPLICATE' OR EXISTS (
      SELECT 1 FROM workflow_webhook_deliveries prior
      WHERE prior.id <> NEW.id
        AND (
          (prior.inbox_id = NEW.inbox_id
            AND prior.outcome_evidence_sha256 = NEW.outcome_evidence_sha256)
          OR (prior.command_id = NEW.command_id
            AND prior.delivery_sequence IS NEW.delivery_sequence
            AND prior.outcome_evidence_sha256 = NEW.outcome_evidence_sha256)
        )
    ))
    AND (NEW.resolution NOT IN ('READY', 'WAITING_PREDECESSOR') OR NEW.command_id IS NOT NULL)
)
BEGIN SELECT RAISE(ABORT, 'workflow webhook delivery is not bound to its raw evidence or command'); END;
--> statement-breakpoint
CREATE TRIGGER `workflow_webhook_deliveries_no_delete`
BEFORE DELETE ON `workflow_webhook_deliveries`
BEGIN SELECT RAISE(ABORT, 'workflow webhook deliveries are append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `workflow_webhook_deliveries_no_update`
BEFORE UPDATE ON `workflow_webhook_deliveries`
BEGIN SELECT RAISE(ABORT, 'workflow webhook deliveries are append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `workflow_webhook_resolution_events_binding`
BEFORE INSERT ON `workflow_webhook_resolution_events`
WHEN NOT EXISTS (
  SELECT 1
  FROM workflow_webhook_deliveries delivery
  JOIN integration_webhook_inbox inbox ON inbox.id = delivery.inbox_id
  LEFT JOIN workflow_provider_outcomes outcome
    ON outcome.id = NEW.provider_outcome_id
    AND outcome.webhook_delivery_id = delivery.id
    AND outcome.source_type = 'WEBHOOK'
  LEFT JOIN workflow_commands command ON command.id = delivery.command_id
  WHERE delivery.id = NEW.delivery_id
    AND delivery.inbox_id = NEW.inbox_id
    AND delivery.command_id IS NEW.command_id
    AND delivery.delivery_sequence IS NEW.delivery_sequence
    AND delivery.outcome_evidence_sha256 = NEW.outcome_evidence_sha256
    AND NEW.occurred_at >= delivery.created_at
    AND (outcome.id IS NULL OR NEW.occurred_at >= outcome.received_at)
    AND (
      (NEW.resolution = 'OBSERVED'
        AND outcome.id IS NOT NULL
        AND outcome.outcome_kind = 'PENDING'
        AND NEW.projection_token IS NULL)
      OR (NEW.resolution = 'APPLIED'
        AND outcome.id IS NOT NULL
        AND outcome.outcome_kind IN ('SUCCEEDED', 'REJECTED')
        AND command.status = outcome.outcome_kind
        AND command.result_sha256 = outcome.result_sha256
        AND command.provider_reference IS outcome.provider_reference
        AND EXISTS (
          SELECT 1 FROM workflow_domain_projections projection
          WHERE projection.command_id = command.id
            AND projection.command_status = command.status
            AND projection.evidence_sha256 = outcome.result_sha256
            AND projection.projection_token = NEW.projection_token
        )
        AND EXISTS (
          SELECT 1 FROM workflow_state_events state_event
          WHERE state_event.command_id = command.id
            AND state_event.webhook_inbox_id = inbox.id
            AND state_event.source_type = 'WEBHOOK'
            AND state_event.evidence_sha256 = outcome.result_sha256
        ))
      OR (NEW.resolution = 'DUPLICATE' AND (
        delivery.resolution = 'DUPLICATE'
        OR EXISTS (
          SELECT 1 FROM workflow_webhook_resolution_events prior
          WHERE prior.command_id = delivery.command_id
            AND prior.outcome_evidence_sha256 = delivery.outcome_evidence_sha256
            AND prior.resolution IN ('OBSERVED', 'APPLIED')
        )
        OR (outcome.id IS NOT NULL
          AND outcome.outcome_kind IN ('SUCCEEDED', 'REJECTED')
          AND command.status = outcome.outcome_kind
          AND command.result_sha256 = outcome.result_sha256
          AND command.provider_reference IS outcome.provider_reference
          AND EXISTS (
            SELECT 1 FROM workflow_domain_projections projection
            WHERE projection.command_id = command.id
              AND projection.command_status = command.status
              AND projection.evidence_sha256 = outcome.result_sha256
          ))
      ))
      OR (NEW.resolution = 'CONFLICT' AND (
        delivery.resolution = 'CONFLICT'
        OR (delivery.resolution = 'WAITING_PREDECESSOR'
          AND outcome.id IS NOT NULL
          AND outcome.outcome_kind IN ('SUCCEEDED', 'REJECTED')
          AND command.status IN ('SUCCEEDED', 'REJECTED')
          AND (command.status <> outcome.outcome_kind
            OR command.result_sha256 IS NOT outcome.result_sha256
            OR command.provider_reference IS NOT outcome.provider_reference))
      ))
      OR (NEW.resolution = 'RECONCILIATION_REQUIRED'
        AND delivery.resolution = 'RECONCILIATION_REQUIRED')
    )
    AND (NEW.resolution NOT IN ('OBSERVED', 'APPLIED')
      OR NEW.delivery_sequence IS NULL
      OR NEW.delivery_sequence = 1
      OR EXISTS (
        SELECT 1 FROM workflow_webhook_resolution_events predecessor
        WHERE predecessor.command_id = NEW.command_id
          AND predecessor.delivery_sequence = NEW.delivery_sequence - 1
          AND predecessor.resolution IN ('OBSERVED', 'APPLIED')
      ))
)
BEGIN SELECT RAISE(ABORT, 'webhook resolution evidence is not bound to its delivery and projection'); END;
--> statement-breakpoint
CREATE TRIGGER `workflow_webhook_resolution_events_no_delete`
BEFORE DELETE ON `workflow_webhook_resolution_events`
BEGIN SELECT RAISE(ABORT, 'webhook resolution evidence is append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `workflow_webhook_resolution_events_no_update`
BEFORE UPDATE ON `workflow_webhook_resolution_events`
BEGIN SELECT RAISE(ABORT, 'webhook resolution evidence is append-only'); END;
