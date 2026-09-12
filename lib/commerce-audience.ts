import { getD1 } from "@/db";
import { ReviewHttpError, type ActiveMember } from "@/lib/review";

export type CommerceAudience = "CONSUMER" | "DEALER";

export type PurchasingContext = {
  accountId: string | null;
  accountType: CommerceAudience;
  accountDisplayName: string;
  accountStatus: "ACTIVE";
  canTransact: boolean;
  operationsPreview: boolean;
};

type StoredPurchasingContext = {
  accountId: string;
  accountType: CommerceAudience;
  accountDisplayName: string;
  accountStatus: "ACTIVE";
};

export function normalizeCommerceAudience(value: unknown): CommerceAudience | null {
  if (value === "CONSUMER" || value === "DEALER") return value;
  return null;
}

export async function ensureDefaultConsumerAccount(member: ActiveMember): Promise<void> {
  const db = getD1();
  const existingMembership = await db.prepare(`
    SELECT 1 AS present
    FROM purchasing_account_members
    WHERE member_id = ? AND status = 'ACTIVE'
    LIMIT 1
  `).bind(member.id).first<{ present: number }>();
  if (existingMembership) return;
  const accountId = `consumer:${member.id}`;
  await db.batch([
    db.prepare(`
      INSERT OR IGNORE INTO purchasing_accounts (
        id, account_type, display_name, state_code, status,
        verification_basis, verified_at, version
      ) VALUES (?, 'CONSUMER', ?, 'AZ', 'ACTIVE', 'SELF_SERVICE', ?, 1)
    `).bind(accountId, member.displayName, Math.floor(Date.now() / 1000)),
    db.prepare(`
      INSERT OR IGNORE INTO purchasing_account_members (
        account_id, account_type, member_id, role, status
      ) VALUES (?, 'CONSUMER', ?, 'OWNER', 'ACTIVE')
    `).bind(accountId, member.id),
  ]);
}

export async function resolvePurchasingContext(
  member: ActiveMember,
  requestedAudience?: CommerceAudience | null,
): Promise<PurchasingContext> {
  await ensureDefaultConsumerAccount(member);
  const db = getD1();
  const result = await db.prepare(`
    SELECT account.id AS accountId, account.account_type AS accountType,
      account.display_name AS accountDisplayName, account.status AS accountStatus
    FROM purchasing_account_members membership
    JOIN purchasing_accounts account ON account.id = membership.account_id
      AND account.account_type = membership.account_type
    WHERE membership.member_id = ? AND membership.status = 'ACTIVE'
      AND account.status = 'ACTIVE'
    ORDER BY CASE account.account_type WHEN 'CONSUMER' THEN 1 ELSE 2 END, account.id
  `).bind(member.id).all<StoredPurchasingContext>();
  const accounts = result.results;
  const dealerAccount = accounts.find((account: StoredPurchasingContext) => account.accountType === "DEALER");

  if (requestedAudience) {
    if (dealerAccount && requestedAudience === "CONSUMER" && member.role !== "OPERATIONS") {
      throw new ReviewHttpError(404, "MARKET_NOT_AVAILABLE", "The requested market is not available to this account.");
    }
    const matched = accounts.find((account: StoredPurchasingContext) => account.accountType === requestedAudience);
    if (matched) return { ...matched, canTransact: true, operationsPreview: false };
    if (member.role === "OPERATIONS") {
      return {
        accountId: null,
        accountType: requestedAudience,
        accountDisplayName: requestedAudience === "DEALER" ? "Dealer market preview" : "Consumer market preview",
        accountStatus: "ACTIVE",
        canTransact: false,
        operationsPreview: true,
      };
    }
    throw new ReviewHttpError(404, "MARKET_NOT_AVAILABLE", "The requested market is not available to this account.");
  }

  const selected = dealerAccount
    ?? accounts.find((account: StoredPurchasingContext) => account.accountType === "CONSUMER")
    ?? accounts[0];
  if (!selected) {
    throw new ReviewHttpError(403, "PURCHASING_ACCOUNT_REQUIRED", "An active AmmoSync purchasing account is required.");
  }
  return { ...selected, canTransact: true, operationsPreview: false };
}

export async function requirePurchasingAccount(
  member: ActiveMember,
  accountId: string,
): Promise<PurchasingContext> {
  if (typeof accountId !== "string" || accountId.length < 8 || accountId.length > 128) {
    throw new ReviewHttpError(404, "PURCHASING_ACCOUNT_NOT_FOUND", "The purchasing account was not found.");
  }
  await ensureDefaultConsumerAccount(member);
  const account = await getD1().prepare(`
    SELECT account.id AS accountId, account.account_type AS accountType,
      account.display_name AS accountDisplayName, account.status AS accountStatus
    FROM purchasing_account_members membership
    JOIN purchasing_accounts account ON account.id = membership.account_id
      AND account.account_type = membership.account_type
    WHERE membership.member_id = ? AND membership.account_id = ?
      AND membership.status = 'ACTIVE' AND account.status = 'ACTIVE'
    LIMIT 1
  `).bind(member.id, accountId).first<StoredPurchasingContext>();
  if (!account) {
    throw new ReviewHttpError(404, "PURCHASING_ACCOUNT_NOT_FOUND", "The purchasing account was not found.");
  }
  if (member.role !== "OPERATIONS" && account.accountType === "CONSUMER") {
    const dealerMembership = await getD1().prepare(`
      SELECT 1 AS present
      FROM purchasing_account_members membership
      JOIN purchasing_accounts dealer ON dealer.id = membership.account_id
        AND dealer.account_type = 'DEALER'
      WHERE membership.member_id = ? AND membership.status = 'ACTIVE'
        AND dealer.status = 'ACTIVE'
      LIMIT 1
    `).bind(member.id).first<{ present: number }>();
    if (dealerMembership) {
      throw new ReviewHttpError(404, "PURCHASING_ACCOUNT_NOT_FOUND", "The purchasing account was not found.");
    }
  }
  return { ...account, canTransact: true, operationsPreview: false };
}

export async function requireAudienceAccount(
  member: ActiveMember,
  accountId: unknown,
  requiredAudience: CommerceAudience,
): Promise<PurchasingContext> {
  if (typeof accountId !== "string") {
    throw new ReviewHttpError(404, "PURCHASING_ACCOUNT_NOT_FOUND", "The purchasing account was not found.");
  }
  const account = await requirePurchasingAccount(member, accountId);
  if (account.accountType !== requiredAudience || !account.accountId) {
    throw new ReviewHttpError(404, "MARKET_NOT_AVAILABLE", "This operation is not available in the selected account market.");
  }
  return account;
}
