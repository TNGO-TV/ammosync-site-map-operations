export type OutstandingPayoutLiabilityTotal = {
  status: string;
  currency: string;
  liabilityCount: number;
  amountCents: number;
};

export type ReconciliationCompleteness = {
  moneyImbalanceCents: number;
  buybackPayoutLiabilityMismatchCount: number;
  exchangeSellerLiabilityMismatchCount: number;
  payoutLiabilityMismatchCount: number;
  buybackSourceLedgerMismatchCount: number;
  purchaseDebitSourceLedgerMismatchCount: number;
  sourceLedgerMismatchCount: number;
  orderWorkflowCoverageMismatchCount: number;
  exchangeWorkflowCoverageMismatchCount: number;
  buybackWorkflowCoverageMismatchCount: number;
  domainWorkflowCoverageMismatchCount: number;
  outstandingPayoutLiabilityTotals: OutstandingPayoutLiabilityTotal[];
};

type CountRow = { count: number };
type MoneyRow = { imbalanceCents: number };
type LiabilityTotalRow = {
  status: string;
  currency: string;
  liabilityCount: number;
  amountCents: number;
};

function count(value: unknown): number {
  return Number(value ?? 0);
}

/**
 * Read-only internal evidence. It never schedules, executes or replays a
 * provider command; absent or substituted durable foundations stay visible so
 * a daily close fails closed.
 */
export async function getReconciliationCompleteness(
  db: D1Database,
  input: { now?: number } = {},
): Promise<ReconciliationCompleteness> {
  const now = input.now ?? Math.floor(Date.now() / 1000);
  const [
    moneyRow,
    buybackLiabilityRow,
    exchangeLiabilityRow,
    liabilityTotalsResult,
    buybackLedgerRow,
    purchaseLedgerRow,
    orderWorkflowRow,
    exchangeWorkflowRow,
    buybackWorkflowRow,
  ] = await Promise.all([
    db.prepare(`
      WITH ledger AS (
        SELECT member_id,
          SUM(CASE WHEN bucket = 'STORE_CREDIT_AVAILABLE' THEN amount_delta_cents ELSE 0 END) AS store_credit_cents,
          SUM(CASE WHEN bucket = 'CASH_PENDING' THEN amount_delta_cents ELSE 0 END) AS cash_pending_cents,
          SUM(CASE WHEN bucket = 'CASH_AVAILABLE' THEN amount_delta_cents ELSE 0 END) AS cash_available_cents
        FROM value_ledger_entries
        GROUP BY member_id
      ), member_keys AS (
        SELECT member_id FROM member_balances
        UNION
        SELECT member_id FROM value_ledger_entries
      )
      SELECT COALESCE(SUM(
        ABS(COALESCE(balance.store_credit_available_cents, 0) - COALESCE(ledger.store_credit_cents, 0))
        + ABS(COALESCE(balance.cash_pending_cents, 0) - COALESCE(ledger.cash_pending_cents, 0))
        + ABS(COALESCE(balance.cash_available_cents, 0) - COALESCE(ledger.cash_available_cents, 0))
      ), 0) AS imbalanceCents
      FROM member_keys member
      LEFT JOIN member_balances balance ON balance.member_id = member.member_id
      LEFT JOIN ledger ON ledger.member_id = member.member_id
    `).first<MoneyRow>(),
    db.prepare(`
      SELECT COUNT(*) AS count
      FROM buyback_requests buyback
      JOIN buyback_settlements settlement
        ON settlement.buyback_id = buyback.id
        AND settlement.member_id = buyback.member_id
      WHERE NOT EXISTS (
          SELECT 1 FROM demo_accounts demo WHERE demo.member_id = buyback.member_id
        )
        AND buyback.status = 'PAYOUT_SCHEDULED'
        AND buyback.settlement_method = 'CASH_PAYOUT'
        AND settlement.settlement_method = 'CASH_PAYOUT'
        AND settlement.status = 'CASH_PENDING'
        AND settlement.scheduled_release_at IS NOT NULL
        AND settlement.scheduled_release_at <= ?
        AND NOT EXISTS (
          SELECT 1
          FROM payout_liabilities liability
          JOIN workflow_commands command
            ON command.id = liability.originating_command_id
          JOIN workflow_domain_projections projection
            ON projection.command_id = command.id
          JOIN value_ledger_entries scheduled
            ON scheduled.buyback_id = buyback.id
            AND scheduled.settlement_id = settlement.id
            AND scheduled.member_id = buyback.member_id
            AND scheduled.entry_type = 'CASH_SCHEDULED'
            AND scheduled.bucket = 'CASH_PENDING'
            AND scheduled.amount_delta_cents = settlement.amount_cents
          WHERE liability.source_type = 'BUYBACK'
            AND liability.source_id = buyback.id
            AND liability.status <> 'CANCELLED'
            AND liability.runtime_mode = command.runtime_mode
            AND liability.runtime_mode <> 'DEMO'
            AND liability.beneficiary_kind = 'MEMBER'
            AND liability.beneficiary_member_id = buyback.member_id
            AND liability.beneficiary_reference = buyback.member_id
            AND liability.buyer_amount_cents IS NULL
            AND liability.gross_amount_cents = settlement.amount_cents
            AND liability.commission_cents = 0
            AND liability.payment_cost_cents = 0
            AND liability.tax_cents = 0
            AND liability.handling_cents = 0
            AND liability.amount_cents = settlement.amount_cents
            AND liability.currency = 'USD'
            AND liability.evidence_sha256 = command.result_sha256
            AND command.workflow_type = 'BUYBACK_SETTLEMENT'
            AND command.aggregate_id = buyback.id
            AND command.actor_member_id = buyback.member_id
            AND command.command_type = 'BUYBACK_CASH_RELEASE'
            AND command.provider_key = 'INTERNAL'
            AND command.status = 'SUCCEEDED'
            AND command.expected_state = 'CASH_PENDING'
            AND command.success_state = 'PAYOUT_LIABILITY_RECORDED'
            AND command.rejection_state = 'MANUAL_REVIEW'
            AND command.amount_cents = settlement.amount_cents
            AND command.currency = 'USD'
            AND command.available_at >= settlement.scheduled_release_at
            AND json_extract(command.payload_json, '$.buybackId') = buyback.id
            AND json_extract(command.payload_json, '$.settlementId') = settlement.id
            AND json_extract(command.payload_json, '$.beneficiaryMemberId') = buyback.member_id
            AND json_extract(command.payload_json, '$.amountCents') = settlement.amount_cents
            AND json_extract(command.payload_json, '$.currency') = 'USD'
            AND json_extract(command.payload_json, '$.scheduledReleaseAt') = settlement.scheduled_release_at
            AND projection.command_status = 'SUCCEEDED'
            AND projection.evidence_sha256 = command.result_sha256
        )
    `).bind(now).first<CountRow>(),
    db.prepare(`
      SELECT COUNT(*) AS count
      FROM exchange_trades trade
      JOIN exchange_listings listing ON listing.id = trade.listing_id
      JOIN exchange_settlement_states settlement ON settlement.trade_id = trade.id
      WHERE trade.runtime_mode <> 'DEMO'
        AND trade.status = 'ALLOCATED'
        AND settlement.state = 'SETTLED'
        AND NOT EXISTS (
          SELECT 1
          FROM payout_liabilities liability
          JOIN workflow_commands command
            ON command.id = liability.originating_command_id
          JOIN workflow_domain_projections projection
            ON projection.command_id = command.id
          JOIN exchange_payment_events payment
            ON payment.trade_id = trade.id
            AND payment.command_id = command.id
            AND payment.event_type = 'CAPTURED'
          WHERE liability.source_type = 'EXCHANGE_TRADE'
            AND liability.source_id = trade.id
            AND liability.status <> 'CANCELLED'
            AND liability.runtime_mode = trade.runtime_mode
            AND liability.buyer_amount_cents = trade.total_cents
            AND liability.gross_amount_cents = trade.merchandise_subtotal_cents
            AND liability.commission_cents = trade.commission_cents
            AND liability.payment_cost_cents = trade.payment_cost_cents
            AND liability.tax_cents = trade.tax_cents
            AND liability.handling_cents = trade.handling_cents
            AND liability.amount_cents = trade.seller_proceeds_cents
            AND liability.currency = 'USD'
            AND liability.beneficiary_kind = listing.seller_kind
            AND liability.beneficiary_member_id IS listing.seller_member_id
            AND liability.beneficiary_reference = CASE listing.seller_kind
              WHEN 'MEMBER' THEN listing.seller_member_id
              ELSE 'dealer:' || COALESCE(listing.source_consignment_id, listing.seller_label)
            END
            AND liability.evidence_sha256 = command.result_sha256
            AND command.workflow_type = 'EXCHANGE_TRADE'
            AND command.aggregate_id = trade.id
            AND command.runtime_mode = trade.runtime_mode
            AND command.command_type = 'PAYMENT_CAPTURE'
            AND command.provider_key = 'PAYMENTS'
            AND command.status = 'SUCCEEDED'
            AND command.amount_cents = trade.total_cents
            AND command.currency = 'USD'
            AND settlement.capture_command_id = command.id
            AND settlement.capture_reference = command.provider_reference
            AND projection.command_status = 'SUCCEEDED'
            AND projection.evidence_sha256 = command.result_sha256
            AND payment.provider_reference = command.provider_reference
            AND payment.evidence_sha256 = command.result_sha256
            AND payment.amount_cents = trade.total_cents
        )
    `).first<CountRow>(),
    db.prepare(`
      SELECT status, currency, COUNT(*) AS liabilityCount,
        COALESCE(SUM(amount_cents), 0) AS amountCents
      FROM payout_liabilities
      WHERE runtime_mode <> 'DEMO'
        AND status NOT IN ('RELEASED', 'CANCELLED')
      GROUP BY status, currency
      ORDER BY currency, status
    `).all<LiabilityTotalRow>(),
    db.prepare(`
      SELECT COUNT(*) AS count
      FROM buyback_requests buyback
      JOIN buyback_settlements settlement
        ON settlement.buyback_id = buyback.id
        AND settlement.member_id = buyback.member_id
      WHERE NOT EXISTS (
          SELECT 1 FROM demo_accounts demo WHERE demo.member_id = buyback.member_id
        )
        AND NOT (
          (
            settlement.settlement_method = 'AMMOSYNC_CREDIT'
            AND settlement.status = 'CREDIT_AVAILABLE'
            AND (SELECT COUNT(*) FROM value_ledger_entries entry
              WHERE entry.buyback_id = buyback.id OR entry.settlement_id = settlement.id) = 1
            AND (SELECT COUNT(*) FROM value_ledger_entries entry
              WHERE entry.buyback_id = buyback.id
                AND entry.settlement_id = settlement.id
                AND entry.member_id = buyback.member_id
                AND entry.entry_type = 'BUYBACK_CREDIT'
                AND entry.bucket = 'STORE_CREDIT_AVAILABLE'
                AND entry.amount_delta_cents = settlement.amount_cents) = 1
          )
          OR (
            settlement.settlement_method = 'CASH_PAYOUT'
            AND settlement.status = 'CASH_PENDING'
            AND (SELECT COUNT(*) FROM value_ledger_entries entry
              WHERE entry.buyback_id = buyback.id OR entry.settlement_id = settlement.id) = 1
            AND (SELECT COUNT(*) FROM value_ledger_entries entry
              WHERE entry.buyback_id = buyback.id
                AND entry.settlement_id = settlement.id
                AND entry.member_id = buyback.member_id
                AND entry.entry_type = 'CASH_SCHEDULED'
                AND entry.bucket = 'CASH_PENDING'
                AND entry.amount_delta_cents = settlement.amount_cents) = 1
          )
          OR (
            settlement.settlement_method = 'CASH_PAYOUT'
            AND settlement.status = 'CASH_AVAILABLE'
            AND (SELECT COUNT(*) FROM value_ledger_entries entry
              WHERE entry.buyback_id = buyback.id OR entry.settlement_id = settlement.id) = 3
            AND (SELECT COUNT(*) FROM value_ledger_entries entry
              WHERE entry.buyback_id = buyback.id
                AND entry.settlement_id = settlement.id
                AND entry.member_id = buyback.member_id
                AND entry.entry_type = 'CASH_SCHEDULED'
                AND entry.bucket = 'CASH_PENDING'
                AND entry.amount_delta_cents = settlement.amount_cents) = 1
            AND (SELECT COUNT(*) FROM value_ledger_entries entry
              WHERE entry.buyback_id = buyback.id
                AND entry.settlement_id = settlement.id
                AND entry.member_id = buyback.member_id
                AND entry.entry_type = 'CASH_PENDING_RELEASED'
                AND entry.bucket = 'CASH_PENDING'
                AND entry.amount_delta_cents = -settlement.amount_cents) = 1
            AND (SELECT COUNT(*) FROM value_ledger_entries entry
              WHERE entry.buyback_id = buyback.id
                AND entry.settlement_id = settlement.id
                AND entry.member_id = buyback.member_id
                AND entry.entry_type = 'CASH_AVAILABLE'
                AND entry.bucket = 'CASH_AVAILABLE'
                AND entry.amount_delta_cents = settlement.amount_cents) = 1
          )
        )
    `).first<CountRow>(),
    db.prepare(`
      SELECT COUNT(*) AS count
      FROM commerce_orders orders
      WHERE orders.runtime_mode <> 'DEMO'
        AND orders.payment_method = 'AMMOSYNC_CREDIT'
        AND orders.status IN ('ALLOCATED', 'PICKUP_RESERVED')
        AND NOT (
          (SELECT COUNT(*) FROM value_ledger_entries entry
            WHERE entry.order_id = orders.id) = 1
          AND (SELECT COUNT(*) FROM value_ledger_entries entry
            WHERE entry.order_id = orders.id
              AND entry.member_id = orders.member_id
              AND entry.buyback_id IS NULL
              AND entry.settlement_id IS NULL
              AND entry.entry_type = 'PURCHASE_DEBIT'
              AND entry.bucket = 'STORE_CREDIT_AVAILABLE'
              AND entry.amount_delta_cents = -orders.amount_cents) = 1
        )
    `).first<CountRow>(),
    db.prepare(`
      SELECT COUNT(*) AS count
      FROM commerce_orders orders
      WHERE orders.runtime_mode <> 'DEMO'
        AND (
          NOT EXISTS (
            SELECT 1
            FROM workflow_commands command
            JOIN workflow_state_events requested
              ON requested.command_id = command.id
              AND requested.event_type = 'COMMAND_REQUESTED'
              AND requested.from_state = 'NONE'
              AND requested.to_state = 'PAYMENT_AUTHORIZATION_PENDING'
            WHERE command.workflow_type = 'ORDER'
              AND command.aggregate_id = orders.id
              AND command.actor_member_id = orders.member_id
              AND command.client_request_id = orders.client_request_id
              AND command.runtime_mode = orders.runtime_mode
              AND command.business_date = orders.business_date
              AND command.predecessor_command_id IS NULL
              AND command.compensates_command_id IS NULL
              AND command.command_type = 'PAYMENT_AUTHORIZE'
              AND command.provider_key = 'PAYMENTS'
              AND command.expected_state = 'PAYMENT_AUTHORIZATION_PENDING'
              AND command.success_state = 'AUTHORIZED'
              AND command.rejection_state = 'DECLINED'
              AND command.amount_cents = orders.amount_cents
              AND command.currency = 'USD'
              AND command.sensitive_input_ref IS NOT NULL
              AND json_extract(command.payload_json, '$.orderId') = orders.id
              AND json_extract(command.payload_json, '$.quoteId') = orders.quote_id
              AND json_extract(command.payload_json, '$.merchantAccountId') = orders.merchant_id
              AND json_extract(command.payload_json, '$.customerReference') = orders.member_id
              AND json_extract(command.payload_json, '$.amountCents') = orders.amount_cents
              AND json_extract(command.payload_json, '$.currency') = 'USD'
          )
          OR NOT EXISTS (
            SELECT 1
            FROM workflow_state_events current
            JOIN workflow_commands command ON command.id = current.command_id
            WHERE current.workflow_type = 'ORDER'
              AND current.aggregate_id = orders.id
              AND current.to_state = orders.status
              AND current.workflow_sequence = (
                SELECT MAX(latest.workflow_sequence)
                FROM workflow_state_events latest
                WHERE latest.workflow_type = 'ORDER'
                  AND latest.aggregate_id = orders.id
              )
              AND command.workflow_type = 'ORDER'
              AND command.aggregate_id = orders.id
              AND command.runtime_mode = orders.runtime_mode
              AND command.business_date = orders.business_date
          )
        )
    `).first<CountRow>(),
    db.prepare(`
      SELECT COUNT(*) AS count
      FROM exchange_trades trade
      WHERE trade.runtime_mode <> 'DEMO'
        AND NOT EXISTS (
          SELECT 1
          FROM exchange_settlement_states settlement
          JOIN workflow_commands authorization
            ON authorization.id = settlement.authorization_command_id
          JOIN workflow_state_events requested
            ON requested.command_id = authorization.id
            AND requested.event_type = 'COMMAND_REQUESTED'
            AND requested.from_state = 'NONE'
            AND requested.to_state = 'PAYMENT_AUTHORIZATION_PENDING'
          WHERE settlement.trade_id = trade.id
            AND settlement.legacy_imported = 0
            AND authorization.workflow_type = 'EXCHANGE_TRADE'
            AND authorization.aggregate_id = trade.id
            AND authorization.actor_member_id = trade.buyer_member_id
            AND authorization.client_request_id = trade.client_request_id
            AND authorization.runtime_mode = trade.runtime_mode
            AND authorization.business_date = trade.business_date
            AND authorization.predecessor_command_id IS NULL
            AND authorization.compensates_command_id IS NULL
            AND authorization.command_type = 'PAYMENT_AUTHORIZE'
            AND authorization.provider_key = 'PAYMENTS'
            AND authorization.expected_state = 'PAYMENT_AUTHORIZATION_PENDING'
            AND authorization.success_state = 'PAYMENT_AUTHORIZED'
            AND authorization.rejection_state = 'PAYMENT_AUTHORIZATION_REJECTED'
            AND authorization.amount_cents = trade.total_cents
            AND authorization.currency = 'USD'
            AND authorization.sensitive_input_ref IS NOT NULL
            AND json_extract(authorization.payload_json, '$.tradeId') = trade.id
            AND json_extract(authorization.payload_json, '$.listingId') = trade.listing_id
            AND json_extract(authorization.payload_json, '$.buyerMemberId') = trade.buyer_member_id
            AND json_extract(authorization.payload_json, '$.quantity') = trade.quantity
            AND json_extract(authorization.payload_json, '$.amountCents') = trade.total_cents
            AND json_extract(authorization.payload_json, '$.currency') = 'USD'
            AND json_extract(authorization.payload_json, '$.purpose') = 'EXCHANGE_TRADE'
            AND (
              (trade.status = 'PROCESSING' AND (
                (settlement.state = 'AUTHORIZATION_PENDING'
                  AND authorization.status IN ('PENDING', 'IN_FLIGHT', 'WAITING_PROVIDER', 'RETRY_WAIT', 'RECONCILIATION_REQUIRED'))
                OR (settlement.state = 'AUTHORIZED' AND authorization.status = 'SUCCEEDED')
                OR (settlement.state IN ('CAPTURE_PENDING', 'CAPTURED') AND EXISTS (
                  SELECT 1 FROM workflow_commands current
                  WHERE current.id = settlement.capture_command_id
                    AND current.workflow_type = 'EXCHANGE_TRADE'
                    AND current.aggregate_id = trade.id
                    AND current.runtime_mode = trade.runtime_mode
                    AND current.business_date = trade.business_date
                    AND current.command_type = 'PAYMENT_CAPTURE'
                    AND current.provider_key = 'PAYMENTS'
                    AND current.expected_state = 'PAYMENT_CAPTURE_PENDING'
                    AND current.success_state = 'PAYMENT_CAPTURED'
                    AND current.rejection_state = 'PAYMENT_CAPTURE_REJECTED'
                    AND current.amount_cents = trade.total_cents
                    AND current.currency = 'USD'
                    AND ((settlement.state = 'CAPTURE_PENDING' AND current.status IN (
                      'PENDING', 'IN_FLIGHT', 'WAITING_PROVIDER', 'RETRY_WAIT', 'RECONCILIATION_REQUIRED'
                    )) OR (settlement.state = 'CAPTURED' AND current.status = 'SUCCEEDED'))
                ))
                OR (settlement.state = 'VOID_PENDING' AND EXISTS (
                  SELECT 1 FROM workflow_commands current
                  WHERE current.id = settlement.compensation_command_id
                    AND current.workflow_type = 'EXCHANGE_TRADE'
                    AND current.aggregate_id = trade.id
                    AND current.runtime_mode = trade.runtime_mode
                    AND current.command_type = 'PAYMENT_VOID'
                    AND current.status IN ('PENDING', 'IN_FLIGHT', 'WAITING_PROVIDER', 'RETRY_WAIT', 'RECONCILIATION_REQUIRED')
                ))
                OR (settlement.state = 'REFUND_PENDING' AND EXISTS (
                  SELECT 1 FROM workflow_commands current
                  WHERE current.id = settlement.compensation_command_id
                    AND current.workflow_type = 'EXCHANGE_TRADE'
                    AND current.aggregate_id = trade.id
                    AND current.runtime_mode = trade.runtime_mode
                    AND current.command_type = 'PAYMENT_REFUND'
                    AND current.amount_cents = trade.total_cents
                    AND current.currency = 'USD'
                    AND current.status IN ('PENDING', 'IN_FLIGHT', 'WAITING_PROVIDER', 'RETRY_WAIT', 'RECONCILIATION_REQUIRED')
                ))
              ))
              OR (trade.status = 'ALLOCATED' AND settlement.state = 'SETTLED' AND EXISTS (
                SELECT 1 FROM workflow_commands current
                WHERE current.id = settlement.capture_command_id
                  AND current.workflow_type = 'EXCHANGE_TRADE'
                  AND current.aggregate_id = trade.id
                  AND current.runtime_mode = trade.runtime_mode
                  AND current.command_type = 'PAYMENT_CAPTURE'
                  AND current.status = 'SUCCEEDED'
              ))
              OR (trade.status = 'FAILED_RELEASED' AND settlement.state = 'FAILED_RELEASED' AND (
                authorization.status = 'REJECTED'
                OR EXISTS (
                  SELECT 1 FROM workflow_commands current
                  WHERE current.id = settlement.compensation_command_id
                    AND current.workflow_type = 'EXCHANGE_TRADE'
                    AND current.aggregate_id = trade.id
                    AND current.runtime_mode = trade.runtime_mode
                    AND current.command_type IN ('PAYMENT_VOID', 'PAYMENT_REFUND')
                    AND current.status = 'SUCCEEDED'
                )
              ))
              OR (trade.status = 'MANUAL_REVIEW' AND settlement.state = 'MANUAL_REVIEW' AND EXISTS (
                SELECT 1 FROM workflow_commands current
                WHERE current.id IN (
                    settlement.authorization_command_id,
                    settlement.capture_command_id,
                    settlement.compensation_command_id
                  )
                  AND current.workflow_type = 'EXCHANGE_TRADE'
                  AND current.aggregate_id = trade.id
                  AND current.runtime_mode = trade.runtime_mode
                  AND current.status IN ('RECONCILIATION_REQUIRED', 'DEAD_LETTER', 'REJECTED')
              ))
            )
        )
    `).first<CountRow>(),
    db.prepare(`
      SELECT COUNT(*) AS count
      FROM buyback_requests buyback
      LEFT JOIN buyback_settlements settlement
        ON settlement.buyback_id = buyback.id
        AND settlement.member_id = buyback.member_id
      WHERE NOT EXISTS (
          SELECT 1 FROM demo_accounts demo WHERE demo.member_id = buyback.member_id
        )
        AND buyback.status = 'PAYOUT_SCHEDULED'
        AND buyback.settlement_method = 'CASH_PAYOUT'
        AND settlement.settlement_method = 'CASH_PAYOUT'
        AND settlement.status = 'CASH_PENDING'
        AND settlement.scheduled_release_at IS NOT NULL
        AND settlement.scheduled_release_at <= ?
        AND NOT EXISTS (
          SELECT 1
          FROM workflow_commands command
          JOIN workflow_state_events requested
            ON requested.command_id = command.id
            AND requested.event_type = 'COMMAND_REQUESTED'
            AND requested.to_state = 'CASH_PENDING'
          WHERE command.workflow_type = 'BUYBACK_SETTLEMENT'
            AND command.aggregate_id = buyback.id
            AND command.actor_member_id = buyback.member_id
            AND command.runtime_mode <> 'DEMO'
            AND command.command_type = 'BUYBACK_CASH_RELEASE'
            AND command.provider_key = 'INTERNAL'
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
        )
    `).bind(now).first<CountRow>(),
  ]);

  const buybackPayoutLiabilityMismatchCount = count(buybackLiabilityRow?.count);
  const exchangeSellerLiabilityMismatchCount = count(exchangeLiabilityRow?.count);
  const buybackSourceLedgerMismatchCount = count(buybackLedgerRow?.count);
  const purchaseDebitSourceLedgerMismatchCount = count(purchaseLedgerRow?.count);
  const orderWorkflowCoverageMismatchCount = count(orderWorkflowRow?.count);
  const exchangeWorkflowCoverageMismatchCount = count(exchangeWorkflowRow?.count);
  const buybackWorkflowCoverageMismatchCount = count(buybackWorkflowRow?.count);

  return {
    moneyImbalanceCents: count(moneyRow?.imbalanceCents),
    buybackPayoutLiabilityMismatchCount,
    exchangeSellerLiabilityMismatchCount,
    payoutLiabilityMismatchCount:
      buybackPayoutLiabilityMismatchCount + exchangeSellerLiabilityMismatchCount,
    buybackSourceLedgerMismatchCount,
    purchaseDebitSourceLedgerMismatchCount,
    sourceLedgerMismatchCount:
      buybackSourceLedgerMismatchCount + purchaseDebitSourceLedgerMismatchCount,
    orderWorkflowCoverageMismatchCount,
    exchangeWorkflowCoverageMismatchCount,
    buybackWorkflowCoverageMismatchCount,
    domainWorkflowCoverageMismatchCount:
      orderWorkflowCoverageMismatchCount
      + exchangeWorkflowCoverageMismatchCount
      + buybackWorkflowCoverageMismatchCount,
    outstandingPayoutLiabilityTotals: liabilityTotalsResult.results.map((row: LiabilityTotalRow) => ({
      status: row.status,
      currency: row.currency,
      liabilityCount: count(row.liabilityCount),
      amountCents: count(row.amountCents),
    })),
  };
}
