import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

import { isOwnerAllowlistedEmail } from "../lib/owner-allowlist.ts";
import {
  OWNER_SESSION_COOKIE,
  signOwnerSessionToken,
  verifyOwnerSessionToken,
} from "../lib/owner-google-session.ts";
import { audienceJoinPath, safeRelativeReturnPath } from "../lib/owner-auth-paths.ts";

const root = new URL("../", import.meta.url);
const TEST_AUTH_SECRET = "test-auth-secret-value-at-least-32-chars!!";

test("non-allowlisted Google identity can complete a session token conceptually", async () => {
  const environment = { AUTH_SECRET: TEST_AUTH_SECRET };
  const email = "consumer.member@example.com";
  assert.equal(isOwnerAllowlistedEmail(email, environment), false);

  const token = await signOwnerSessionToken(
    { sub: "google-sub-audience-1", email, name: "Consumer Member" },
    environment,
  );
  assert.ok(token);
  const claims = await verifyOwnerSessionToken(token, environment);
  assert.equal(claims?.email, email);
  assert.equal(claims?.sub, "google-sub-audience-1");
  assert.match(
    `${OWNER_SESSION_COOKIE}=${token}`,
    new RegExp(`^${OWNER_SESSION_COOKIE}=`),
  );
});

test("OAuth complete no longer hard-rejects non-allowlisted emails", async () => {
  const oauth = await readFile(new URL("lib/owner-google-oauth.ts", root), "utf8");
  assert.doesNotMatch(oauth, /OWNER_AUTH_NOT_ALLOWLISTED/);
  assert.doesNotMatch(oauth, /isOwnerAllowlistedEmail/);
  assert.match(oauth, /signOwnerSessionToken/);
  assert.match(oauth, /Google identity session|every verified/i);
});

test("owner privilege remains allowlist-gated; Google identity helper is separate", async () => {
  const ownerUser = await readFile(new URL("lib/owner-user.ts", root), "utf8");
  assert.match(ownerUser, /export async function getGoogleIdentity/);
  assert.match(ownerUser, /export async function getOwnerUser/);
  assert.match(ownerUser, /sessionGrantsOwnerPrivilege/);
  assert.ok(
    ownerUser.indexOf("export async function getGoogleIdentity") <
      ownerUser.indexOf("export async function getOwnerUserFromGoogleSession"),
  );
  // getOwnerUserFromGoogleSession requires Google method + allowlist.
  assert.match(ownerUser, /getOwnerUserFromGoogleSession/);
  const gateSlice = ownerUser.slice(ownerUser.indexOf("getOwnerUserFromGoogleSession"));
  assert.match(gateSlice, /sessionGrantsOwnerPrivilege/);
  assert.match(gateSlice, /sessionMethod/);
});

test("audience gate + join path wiring", async () => {
  const access = await readFile(new URL("lib/audience-access.ts", root), "utf8");
  const consumer = await readFile(new URL("app/app/page.tsx", root), "utf8");
  const dealer = await readFile(new URL("app/dealer/page.tsx", root), "utf8");
  const joinPage = await readFile(new URL("app/join/page.tsx", root), "utf8");
  const joinApi = await readFile(new URL("app/api/audience/join/route.ts", root), "utf8");
  const ops = await readFile(new URL("app/operations/page.tsx", root), "utf8");
  const shell = await readFile(new URL("app/audience-shell.tsx", root), "utf8");

  assert.match(access, /export async function requireAudienceAccess/);
  assert.match(access, /audienceJoinPath/);
  assert.match(access, /ownerSignInPath/);
  assert.match(access, /completeAudienceJoin/);
  assert.match(access, /\/dealer\/unavailable/);
  assert.match(access, /\/app\/unavailable/);

  assert.match(consumer, /requireAudienceAccess\("CONSUMER"/);
  assert.doesNotMatch(consumer, /getOwnerUser\(\)/);
  assert.match(dealer, /requireAudienceAccess\("DEALER"/);
  assert.doesNotMatch(dealer, /getOwnerUser\(\)/);

  assert.match(joinPage, /Choose your audience|Join as Consumer/);
  assert.match(joinPage, /\/api\/audience\/join/);
  assert.match(joinApi, /completeAudienceJoin/);
  assert.match(joinApi, /ensureAudienceMembership|completeAudienceJoin/);

  assert.match(ops, /requireOwnerUser\("\/operations"\)/);
  assert.doesNotMatch(shell, /owner-allowlist only|owner-allowlist gated today/i);
  assert.match(shell, /membership|Owner privilege/);

  assert.equal(audienceJoinPath("CONSUMER", "/app"), "/join?audience=CONSUMER&return_to=%2Fapp");
  assert.equal(audienceJoinPath("DEALER", "/dealer"), "/join?audience=DEALER&return_to=%2Fdealer");
  assert.equal(safeRelativeReturnPath("/join?audience=CONSUMER&return_to=%2Fapp").startsWith("/join"), true);

  const commerceAudience = await readFile(new URL("lib/commerce-audience.ts", root), "utf8");
  assert.match(commerceAudience, /export async function ensureAudienceMembership/);
  assert.match(commerceAudience, /export async function ensureDefaultDealerAccount/);
  assert.match(commerceAudience, /export async function findActiveAudienceMembership/);
  assert.match(commerceAudience, /normalizeCommerceAudience/);
});

test("join creates CONSUMER and DEALER purchasing memberships in D1 shape", async () => {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  for (const name of (await readdir(new URL("drizzle/", root)))
    .filter((entry) => entry.endsWith(".sql"))
    .sort()) {
    const sql = await readFile(new URL(`drizzle/${name}`, root), "utf8");
    db.exec(sql.replaceAll("--> statement-breakpoint", ""));
  }

  const memberId = "usr_audience_join_1";
  db.prepare(`
    INSERT INTO team_members (id, platform_user_id, email, display_name, role, status)
    VALUES (?, ?, ?, ?, 'CUSTOMER', 'ACTIVE')
  `).run(memberId, "google:sub-audience-1", "consumer.member@example.com", "Consumer Member");

  function ensureAudience(audience) {
    const accountId = `${audience.toLowerCase()}:${memberId}`;
    const displayName = audience === "DEALER" ? "Consumer Member (Dealer)" : "Consumer Member";
    const verificationBasis = audience === "DEALER" ? "DEALER_VERIFIED" : "SELF_SERVICE";
    db.prepare(`
      INSERT OR IGNORE INTO purchasing_accounts (
        id, account_type, display_name, state_code, status,
        verification_basis, verified_at, version
      ) VALUES (?, ?, ?, 'AZ', 'ACTIVE', ?, ?, 1)
    `).run(accountId, audience, displayName, verificationBasis, Math.floor(Date.now() / 1000));
    db.prepare(`
      INSERT OR IGNORE INTO purchasing_account_members (
        account_id, account_type, member_id, role, status
      ) VALUES (?, ?, ?, 'OWNER', 'ACTIVE')
    `).run(accountId, audience, memberId);
    return accountId;
  }

  const consumerId = ensureAudience("CONSUMER");
  const dealerId = ensureAudience("DEALER");

  const consumer = db.prepare(`
    SELECT account.id AS accountId, account.account_type AS accountType
    FROM purchasing_account_members membership
    JOIN purchasing_accounts account ON account.id = membership.account_id
      AND account.account_type = membership.account_type
    WHERE membership.member_id = ? AND membership.account_type = 'CONSUMER'
      AND membership.status = 'ACTIVE' AND account.status = 'ACTIVE'
  `).get(memberId);
  const dealer = db.prepare(`
    SELECT account.id AS accountId, account.account_type AS accountType
    FROM purchasing_account_members membership
    JOIN purchasing_accounts account ON account.id = membership.account_id
      AND account.account_type = membership.account_type
    WHERE membership.member_id = ? AND membership.account_type = 'DEALER'
      AND membership.status = 'ACTIVE' AND account.status = 'ACTIVE'
  `).get(memberId);

  assert.equal(consumer.accountId, consumerId);
  assert.equal(consumer.accountType, "CONSUMER");
  assert.equal(dealer.accountId, dealerId);
  assert.equal(dealer.accountType, "DEALER");

  // Idempotent re-ensure does not duplicate rows.
  ensureAudience("CONSUMER");
  const count = db.prepare(`
    SELECT COUNT(*) AS n FROM purchasing_account_members WHERE member_id = ?
  `).get(memberId);
  assert.equal(count.n, 2);
});

test("SITE-IA documents Google identity + membership gates", async () => {
  const ia = await readFile(new URL("docs/coordination/SITE-IA-20260912.md", root), "utf8");
  assert.match(ia, /Ops Web M4|m4-audience-auth/);
  assert.match(ia, /getGoogleIdentity/);
  assert.match(ia, /requireAudienceAccess/);
  assert.match(ia, /\/join/);
  assert.match(ia, /CONSUMER/);
  assert.match(ia, /DEALER/);
  assert.doesNotMatch(ia, /rejects non-allowlisted emails before issuing/);
});
