import { getGoogleIdentity, getOwnerUser, type GoogleIdentity, type OwnerUser } from "@/lib/owner-user";
import { isOwnerAllowlistedEmail } from "@/lib/owner-allowlist";
import { sessionGrantsOwnerPrivilege } from "@/lib/auth/owner-session-gate";
import { getD1 } from "@/db";
import { activeMemberNeedsSync } from "@/lib/active-member-sync";
import { ensureLockersOnce } from "@/lib/locker-once";
import { IntegrationConfigurationError } from "@/lib/integrations/readiness";
import { getServerEnvironment } from "@/lib/integrations/server-environment";
import {
  isPublicPreviewVisitor,
  publicPreviewRestrictionForRequest,
} from "@/lib/public-preview";
import { ReviewHttpError } from "@/lib/review-error";
import { OwnerCaptureHttpError } from "@/lib/owner-research-capture-error";

export { ReviewHttpError } from "@/lib/review-error";

export type MemberRole = "CUSTOMER" | "OPERATIONS";
export type ActiveMember = { id: string; platformUserId: string; displayName: string; role: MemberRole };

/** Defaults for owner/ops; also mirrored by lib/owner-allowlist.ts (+ AMMOSYNC_OWNER_EMAILS). */
export const PERMANENT_OPERATIONS_EMAILS = new Set(["zenas.capetown@gmail.com"]);

function asBookError(error: unknown): ReviewHttpError | null {
  const text = error instanceof Error ? error.message : String(error ?? "");
  if (/no such table|no such column|SQLITE_ERROR/i.test(text)) {
    return new ReviewHttpError(
      503,
      "ACCOUNT_BOOK_BUILDING",
      text.slice(0, 180),
    );
  }
  return null;
}

export async function requireActiveMember(
  authenticatedUser?: OwnerUser | GoogleIdentity,
): Promise<ActiveMember> {
  const user = authenticatedUser ?? await getOwnerUser() ?? await getGoogleIdentity();
  const environment = getServerEnvironment();
  if (!authenticatedUser && isPublicPreviewVisitor(environment, user?.email)) {
    throw new ReviewHttpError(
      403,
      "PUBLIC_PREVIEW_ISOLATED",
      "The public AmmoSync experience cannot access member or transaction data.",
    );
  }
  if (!user) {
    throw new ReviewHttpError(
      401,
      "AUTHENTICATION_REQUIRED",
      "AmmoSync transaction activity requires an authenticated customer identity.",
    );
  }

  const platformUserId = user.userId.trim();
  const email = user.email.trim().toLowerCase();
  const displayName = user.displayName.trim().slice(0, 120) || email;
  if (platformUserId.length < 1 || platformUserId.length > 255) {
    throw new ReviewHttpError(401, "INVALID_IDENTITY", "The authenticated identity is invalid.");
  }
  if (email.length < 3 || email.length > 254) {
    throw new ReviewHttpError(401, "INVALID_IDENTITY", "The authenticated identity is invalid.");
  }

  await ensureLockersOnce();

  const db = getD1();
  const id = crypto.randomUUID();
  // Ops/owner role only for Google-method sessions on the allowlist.
  // Magic-link / password identities stay CUSTOMER even if the email is listed.
  const sessionMethod = "sessionMethod" in user ? user.sessionMethod : null;
  const initialRole: MemberRole = (
    sessionMethod != null
    && sessionGrantsOwnerPrivilege({ method: sessionMethod, email }, environment)
  ) ? "OPERATIONS" : "CUSTOMER";
  const existingByUserId = await db.prepare(`
    SELECT id, email, display_name AS displayName,
      CAST(strftime('%s', last_seen_at) AS INTEGER) AS lastSeenAtEpoch
    FROM team_members WHERE platform_user_id = ? LIMIT 1
  `).bind(platformUserId).first<{
    id: string;
    email: string;
    displayName: string;
    lastSeenAtEpoch: number | null;
  }>();
  if (existingByUserId) {
    if (activeMemberNeedsSync(
      existingByUserId,
      { email, displayName },
      Math.floor(Date.now() / 1000),
    )) {
      await db.prepare(`
        UPDATE team_members
        SET email = ?, display_name = ?, last_seen_at = CURRENT_TIMESTAMP
        WHERE id = ? AND platform_user_id = ?
      `).bind(email, displayName, existingByUserId.id, platformUserId).run();
    }
  } else {
    const existingByEmail = await db.prepare(`
      SELECT id, platform_user_id AS platformUserId
      FROM team_members WHERE email = ? LIMIT 1
    `).bind(email).first<{ id: string; platformUserId: string | null }>();
    if (existingByEmail?.platformUserId && existingByEmail.platformUserId !== platformUserId) {
      await db.prepare(`
        UPDATE team_members
        SET platform_user_id = ?, display_name = ?, last_seen_at = CURRENT_TIMESTAMP
        WHERE id = ? AND email = ?
      `).bind(platformUserId, displayName, existingByEmail.id, email).run();
    } else if (existingByEmail) {
      await db.batch([
        db.prepare(`
          UPDATE team_members
          SET platform_user_id = ?, display_name = ?, last_seen_at = CURRENT_TIMESTAMP
          WHERE id = ? AND (platform_user_id IS NULL OR platform_user_id = ?)
        `).bind(platformUserId, displayName, existingByEmail.id, platformUserId),
        db.prepare(`
          INSERT OR IGNORE INTO member_balances (
            member_id, store_credit_available_cents, cash_pending_cents, cash_available_cents
          ) VALUES (?, 0, 0, 0)
        `).bind(existingByEmail.id),
      ]);
    } else {
      await db.batch([
        db.prepare(`
          INSERT INTO team_members (
            id, platform_user_id, email, display_name, role, status, created_at, last_seen_at
          ) VALUES (?, ?, ?, ?, ?, 'ACTIVE', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
        `).bind(id, platformUserId, email, displayName, initialRole),
        db.prepare(`
          INSERT INTO member_balances (
            member_id, store_credit_available_cents, cash_pending_cents, cash_available_cents
          ) VALUES (?, 0, 0, 0)
        `).bind(id),
      ]);
    }
  }

  const member = await db.prepare(`
    SELECT id, platform_user_id AS platformUserId, display_name AS displayName, role, status
    FROM team_members
    WHERE platform_user_id = ?
    LIMIT 1
  `).bind(platformUserId).first<{
    id: string;
    platformUserId: string;
    displayName: string;
    role: MemberRole;
    status: string;
  }>();

  if (!member) throw new ReviewHttpError(503, "MEMBER_UNAVAILABLE", "The review workspace is unavailable.");
  if (member.status !== "ACTIVE") throw new ReviewHttpError(403, "MEMBER_DISABLED", "This reviewer is disabled.");
  const role: MemberRole =
    sessionMethod === "google" ? member.role : "CUSTOMER";
  return {
    id: member.id,
    platformUserId: member.platformUserId,
    displayName: member.displayName,
    role,
  };
}

export async function requireOperationsMember(): Promise<ActiveMember> {
  const owner = await getOwnerUser();
  if (!owner) {
    throw new ReviewHttpError(403, "OPERATIONS_REQUIRED", "This test operation requires an internal operations reviewer.");
  }
  const member = await requireActiveMember(owner);
  if (member.role !== "OPERATIONS") {
    throw new ReviewHttpError(403, "OPERATIONS_REQUIRED", "This test operation requires an internal operations reviewer.");
  }
  return member;
}

export async function requireOwnerResearchMember(): Promise<ActiveMember> {
  const user = await getOwnerUser();
  const environment = getServerEnvironment();
  if (!user || !(
    PERMANENT_OPERATIONS_EMAILS.has(user.email.trim().toLowerCase())
    || isOwnerAllowlistedEmail(user.email, environment)
  )) {
    throw new ReviewHttpError(
      403,
      "OWNER_RESEARCH_REQUIRED",
      "This private research operation requires the AmmoSync owner.",
    );
  }
  const member = await requireActiveMember();
  if (member.role !== "OPERATIONS") {
    throw new ReviewHttpError(403, "OWNER_RESEARCH_REQUIRED", "This private research operation requires the AmmoSync owner.");
  }
  return member;
}

export function requireSameOriginJson(request: Request): void {
  const publicPreviewRestriction = publicPreviewRestrictionForRequest(
    request,
    getServerEnvironment(),
  );
  if (publicPreviewRestriction) {
    throw new ReviewHttpError(
      publicPreviewRestriction.status,
      publicPreviewRestriction.code,
      publicPreviewRestriction.message,
    );
  }
  const contentType = request.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase();
  if (contentType !== "application/json") {
    throw new ReviewHttpError(415, "UNSUPPORTED_MEDIA_TYPE", "Use application/json.");
  }
  const origin = request.headers.get("origin");
  if (!origin || origin !== new URL(request.url).origin) {
    throw new ReviewHttpError(403, "CROSS_ORIGIN_WRITE_BLOCKED", "Cross-origin writes are not allowed.");
  }
}

export function requireSameOriginMultipart(request: Request, maximumBytes: number): void {
  const publicPreviewRestriction = publicPreviewRestrictionForRequest(
    request,
    getServerEnvironment(),
  );
  if (publicPreviewRestriction) {
    throw new ReviewHttpError(
      publicPreviewRestriction.status,
      publicPreviewRestriction.code,
      publicPreviewRestriction.message,
    );
  }
  const contentType = request.headers.get("content-type")?.trim().toLowerCase() ?? "";
  if (!contentType.startsWith("multipart/form-data;") || !contentType.includes("boundary=")) {
    throw new ReviewHttpError(415, "UNSUPPORTED_MEDIA_TYPE", "Use multipart/form-data for encrypted captures.");
  }
  const origin = request.headers.get("origin");
  if (!origin || origin !== new URL(request.url).origin) {
    throw new ReviewHttpError(403, "CROSS_ORIGIN_WRITE_BLOCKED", "Cross-origin writes are not allowed.");
  }
  const advertisedLength = request.headers.get("content-length");
  if (advertisedLength === null) {
    throw new ReviewHttpError(411, "CONTENT_LENGTH_REQUIRED", "The encrypted capture requires a bounded content length.");
  }
  if (!/^[1-9][0-9]{0,8}$/u.test(advertisedLength)) {
    throw new ReviewHttpError(400, "INVALID_CONTENT_LENGTH", "The encrypted capture length is invalid.");
  }
  const byteLength = Number(advertisedLength);
  if (!Number.isSafeInteger(byteLength) || byteLength > maximumBytes) {
    throw new ReviewHttpError(413, "PAYLOAD_TOO_LARGE", "The encrypted capture is too large.");
  }
}

export async function readJsonObject(request: Request): Promise<Record<string, unknown>> {
  const advertisedLength = Number(request.headers.get("content-length") ?? 0);
  if (Number.isFinite(advertisedLength) && advertisedLength > 16_384) {
    throw new ReviewHttpError(413, "PAYLOAD_TOO_LARGE", "The request is too large.");
  }
  const source = await request.text();
  if (source.length > 16_384) throw new ReviewHttpError(413, "PAYLOAD_TOO_LARGE", "The request is too large.");
  try {
    const value = JSON.parse(source) as unknown;
    if (!value || Array.isArray(value) || typeof value !== "object") throw new Error("not an object");
    return value as Record<string, unknown>;
  } catch {
    throw new ReviewHttpError(400, "INVALID_JSON", "The request body must be a JSON object.");
  }
}

export function assertOnlyKeys(value: Record<string, unknown>, allowed: readonly string[]): void {
  const unexpected = Object.keys(value).find((key) => !allowed.includes(key));
  if (unexpected) throw new ReviewHttpError(400, "UNEXPECTED_FIELD", `Unexpected field: ${unexpected}`);
}

export function errorResponse(error: unknown, requestId: string): Response {
  const bookError = asBookError(error);
  const known = error instanceof ReviewHttpError
    || error instanceof IntegrationConfigurationError
    || error instanceof OwnerCaptureHttpError
    || bookError !== null;
  const resolved = error instanceof ReviewHttpError || error instanceof IntegrationConfigurationError || error instanceof OwnerCaptureHttpError
    ? error
    : bookError;
  const status = known && resolved ? resolved.status : 503;
  return Response.json({
    code: known && resolved ? resolved.code : "REVIEW_SERVICE_UNAVAILABLE",
    message: known && resolved ? resolved.message : "The review workspace is temporarily unavailable.",
    requestId,
  }, { status, headers: { "cache-control": "private, no-store", "x-request-id": requestId } });
}

export function jsonResponse(value: unknown, init: ResponseInit = {}): Response {
  const headers = new Headers(init.headers);
  headers.set("cache-control", "private, no-store");
  return Response.json(value, { ...init, headers });
}
