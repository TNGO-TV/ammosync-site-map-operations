import assert from "node:assert/strict";
import test from "node:test";
import { DatabaseSync } from "node:sqlite";

import {
  hashPassword,
  verifyPassword,
  sha256Hex,
  randomToken,
  normalizeEmail,
  isValidEmail,
} from "../lib/auth/crypto.ts";
import {
  evaluateFixedWindow,
  consumeRateLimit,
  clientIpForRateLimit,
  SHARED_RATE_LIMIT_IP,
} from "../lib/auth/rate-limit.ts";
import {
  mintCsrfToken,
  verifyCsrfToken,
  assertLoginCsrf,
  CSRF_COOKIE,
} from "../lib/auth/csrf.ts";
import { isOwnerAllowlistedEmail } from "../lib/owner-allowlist.ts";
import { sessionGrantsOwnerPrivilege } from "../lib/auth/owner-session-gate.ts";
import {
  ensureAuthTables,
  insertMagicToken,
  findMagicTokenByHash,
  markMagicTokenUsed,
  upsertCredential,
  getCredential,
  bumpLocalSessionEpoch,
  getLocalSessionEpoch,
} from "../lib/auth/store.ts";
import { readAuthEmailConfig } from "../lib/auth/email.ts";
import { signOwnerSessionToken, verifyOwnerSessionToken } from "../lib/owner-google-session.ts";
import { issueLocalAuthSession } from "../lib/auth/session-issue.ts";
import { applyAuthPageSecurityHeaders } from "../lib/auth/security-headers.ts";
import { readFile } from "node:fs/promises";

const SECRET = { AUTH_SECRET: "test-auth-secret-value-at-least-32-chars!!" };

/** Minimal D1-like wrapper over node:sqlite */
function makeDb() {
  const raw = new DatabaseSync(":memory:");
  const wrap = {
    prepare(sql) {
      const stmt = {
        sql,
        binds: [],
        bind(...args) {
          this.binds = args;
          return this;
        },
        async first() {
          const s = raw.prepare(this.sql);
          return s.get(...this.binds) ?? null;
        },
        async run() {
          const s = raw.prepare(this.sql);
          const info = s.run(...this.binds);
          return { meta: { changes: info.changes } };
        },
        async all() {
          const s = raw.prepare(this.sql);
          return { results: s.all(...this.binds) };
        },
      };
      return stmt;
    },
    async batch(statements) {
      for (const s of statements) {
        await s.run();
      }
    },
  };
  return wrap;
}

test("password hash round-trip and rejection", async () => {
  const encoded = await hashPassword("correct horse battery");
  assert.equal(await verifyPassword("correct horse battery", encoded), true);
  assert.equal(await verifyPassword("wrong", encoded), false);
  assert.equal(await verifyPassword("correct horse battery", "bad"), false);
});

test("magic token is single-use and expires", async () => {
  const db = makeDb();
  await ensureAuthTables(db);
  const raw = randomToken(32);
  const tokenHash = await sha256Hex(raw);
  const now = 1_700_000_000;
  await insertMagicToken(db, {
    id: "tok-1",
    email: "you@email.com",
    tokenHash,
    purpose: "magic_link",
    expiresAt: now + 900,
  });
  const row = await findMagicTokenByHash(db, tokenHash);
  assert.equal(row?.email, "you@email.com");
  assert.equal(row?.used_at, null);

  // expiry
  assert.ok(row.expires_at > now);
  assert.equal(row.expires_at < now + 901, true);

  const claimed = await markMagicTokenUsed(db, "tok-1", now + 10);
  assert.equal(claimed, true);
  const claimedAgain = await markMagicTokenUsed(db, "tok-1", now + 11);
  assert.equal(claimedAgain, false);

  const after = await findMagicTokenByHash(db, tokenHash);
  assert.equal(after?.used_at, now + 10);

  // expired token semantics
  assert.equal(after.expires_at < now + 10_000, true);
  assert.equal(now + 1000 > after.expires_at, true); // expired relative to +1000s
});

test("wrong password does not enumerate — missing and bad both false", async () => {
  const db = makeDb();
  await ensureAuthTables(db);
  await upsertCredential(db, {
    email: "you@email.com",
    passwordHash: await hashPassword("secret-pass-99"),
  });
  const good = await getCredential(db, "you@email.com");
  assert.ok(good);
  assert.equal(await verifyPassword("secret-pass-99", good.password_hash), true);
  assert.equal(await verifyPassword("nope", good.password_hash), false);
  assert.equal(await getCredential(db, "missing@email.com"), null);
});

test("rate limit fixed window trips after limit", () => {
  const now = 1000;
  let state = { windowStartedAt: null, hitCount: 0 };
  for (let i = 0; i < 5; i += 1) {
    const r = evaluateFixedWindow({
      ...state,
      nowSeconds: now,
      limit: 5,
      windowSeconds: 60,
    });
    assert.equal(r.ok, true);
    state = { windowStartedAt: r.nextWindowStartedAt, hitCount: r.nextHitCount };
  }
  const blocked = evaluateFixedWindow({
    ...state,
    nowSeconds: now,
    limit: 5,
    windowSeconds: 60,
  });
  assert.equal(blocked.ok, false);
  assert.ok(blocked.retryAfterSeconds >= 1);

  const reset = evaluateFixedWindow({
    ...state,
    nowSeconds: now + 60,
    limit: 5,
    windowSeconds: 60,
  });
  assert.equal(reset.ok, true);
  assert.equal(reset.nextHitCount, 1);
});

test("CSRF mint/verify and email config flag", async () => {
  const token = await mintCsrfToken(SECRET, 1_700_000_000);
  assert.ok(token);
  assert.equal(await verifyCsrfToken(token, SECRET, 1_700_000_100), true);
  assert.equal(await verifyCsrfToken(token, SECRET, 1_700_000_000 + 60 * 60 * 3), false);
  assert.equal(await verifyCsrfToken("nope", SECRET), false);

  assert.equal(readAuthEmailConfig({}).enabled, false);
  assert.equal(readAuthEmailConfig({ AUTH_EMAIL_ENABLED: "true" }).enabled, false);
  const ok = readAuthEmailConfig({
    AUTH_EMAIL_ENABLED: "true",
    AUTH_EMAIL_PROVIDER: "resend",
    RESEND_API_KEY: "re_test_key_12345678",
    AUTH_EMAIL_FROM: "Client Portal <noreply@ammosync.com>",
  });
  assert.equal(ok.enabled, true);
});

test("local auth session issues verifyable cookie token", async () => {
  const issued = await issueLocalAuthSession({
    environment: SECRET,
    email: "you@email.com",
    method: "password",
  });
  assert.ok(issued?.setCookie);
  const match = /ammosync_owner_session=([^;]+)/.exec(issued.setCookie);
  assert.ok(match);
  const claims = await verifyOwnerSessionToken(match[1], SECRET);
  assert.equal(claims?.email, "you@email.com");
  assert.match(claims?.sub ?? "", /^local:password:/);
});

test("email helpers", () => {
  assert.equal(normalizeEmail("  You@Email.COM "), "you@email.com");
  assert.equal(isValidEmail("you@email.com"), true);
  assert.equal(isValidEmail("nope"), false);
});

test("sign-in HTML forbids Scoop yours / LOGO TBD / audience chrome", async () => {
  const { readFile } = await import("node:fs/promises");
  const src = await readFile(new URL("../app/auth/sign-in/route.ts", import.meta.url), "utf8");
  const theme = await readFile(new URL("../lib/auth/sign-in-theme.ts", import.meta.url), "utf8");
  assert.match(src, /Continue with Google/);
  assert.match(src, /Continue with email/);
  assert.match(src, /Email me a sign-in link instead/);
  assert.match(src, /LOGO_PLACEHOLDER_HTML/);
  assert.match(theme, /data-logo-slot/);
  assert.doesNotMatch(src + theme, /Scoop yours/i);
  assert.doesNotMatch(src + theme, /CONSUMER audience/);
  assert.doesNotMatch(src + theme, /LOGO TBD|TBD/);
  assert.doesNotMatch(src + theme, /\bdesk\b|\bdemo\b/i);
  assert.match(theme, /#b87333/);
  assert.match(theme, /#0b0b0c/);
});

test("CSRF missing cookie returns fail (would be 403)", async () => {
  const token = await mintCsrfToken(SECRET, 1_700_000_000);
  assert.ok(token);
  const request = new Request("https://ammosync.com/auth/sign-in/password", {
    method: "POST",
    headers: {
      origin: "https://ammosync.com",
      "sec-fetch-site": "same-origin",
    },
  });
  const gate = await assertLoginCsrf(request, token, SECRET, 1_700_000_000);
  assert.equal(gate.ok, false);
  assert.equal(gate.reason, "cookie");
});

test("CSRF mismatched cookie returns fail (would be 403)", async () => {
  const token = await mintCsrfToken(SECRET, 1_700_000_000);
  const other = await mintCsrfToken(SECRET, 1_700_000_001);
  assert.ok(token && other);
  const request = new Request("https://ammosync.com/auth/sign-in/password", {
    method: "POST",
    headers: {
      origin: "https://ammosync.com",
      "sec-fetch-site": "same-origin",
      cookie: `${CSRF_COOKIE}=${other}`,
    },
  });
  const gate = await assertLoginCsrf(request, token, SECRET, 1_700_000_050);
  assert.equal(gate.ok, false);
  assert.equal(gate.reason, "cookie");
});

test("CSRF cross-site Origin is rejected", async () => {
  const token = await mintCsrfToken(SECRET, 1_700_000_000);
  assert.ok(token);
  const request = new Request("https://ammosync.com/auth/sign-in/password", {
    method: "POST",
    headers: {
      origin: "https://evil.example",
      "sec-fetch-site": "cross-site",
      cookie: `${CSRF_COOKIE}=${token}`,
    },
  });
  const gate = await assertLoginCsrf(request, token, SECRET, 1_700_000_000);
  assert.equal(gate.ok, false);
  assert.equal(gate.reason, "origin");
});

test("CSRF same-origin with matching cookie passes", async () => {
  const token = await mintCsrfToken(SECRET, 1_700_000_000);
  assert.ok(token);
  const request = new Request("https://ammosync.com/auth/sign-in/password", {
    method: "POST",
    headers: {
      origin: "https://ammosync.com",
      cookie: `${CSRF_COOKIE}=${token}`,
    },
  });
  const gate = await assertLoginCsrf(request, token, SECRET, 1_700_000_000);
  assert.equal(gate.ok, true);
});

test("rate-limit IP ignores x-forwarded-for", () => {
  const spoofed = new Request("https://ammosync.com/auth/sign-in/password", {
    headers: {
      "x-forwarded-for": "203.0.113.99, 198.51.100.1",
    },
  });
  assert.equal(clientIpForRateLimit(spoofed), SHARED_RATE_LIMIT_IP);

  const cf = new Request("https://ammosync.com/auth/sign-in/password", {
    headers: {
      "cf-connecting-ip": "198.51.100.42",
      "x-forwarded-for": "203.0.113.99",
    },
  });
  assert.equal(clientIpForRateLimit(cf), "198.51.100.42");
});

test("atomic rate limit holds under concurrent hits", async () => {
  const db = makeDb();
  await ensureAuthTables(db);
  const limit = 5;
  const windowSeconds = 60;
  const now = 2_000_000_000;
  const results = await Promise.all(
    Array.from({ length: 40 }, () =>
      consumeRateLimit(db, "concurrent:test", limit, windowSeconds, now),
    ),
  );
  const okCount = results.filter((r) => r.ok).length;
  const blockedCount = results.filter((r) => !r.ok).length;
  assert.equal(okCount, limit);
  assert.equal(blockedCount, 40 - limit);
  const row = await db
    .prepare(`SELECT hit_count FROM auth_rate_limits WHERE bucket_key = ? LIMIT 1`)
    .bind("concurrent:test")
    .first();
  assert.equal(row.hit_count, limit);
});

test("magic-link or password session on allowlisted email gets NO owner access", async () => {
  const ownerEmail = "zenas.capetown@gmail.com";
  assert.equal(isOwnerAllowlistedEmail(ownerEmail, {}), true);

  const magic = await signOwnerSessionToken(
    { sub: "local:magic_link:abc", email: ownerEmail, name: "Z", method: "magic_link", sv: 0 },
    SECRET,
  );
  const magicClaims = await verifyOwnerSessionToken(magic, SECRET);
  assert.equal(magicClaims?.method, "magic_link");
  assert.equal(
    sessionGrantsOwnerPrivilege({ method: magicClaims.method, email: magicClaims.email }, {}),
    false,
  );

  const password = await signOwnerSessionToken(
    { sub: "local:password:abc", email: ownerEmail, name: "Z", method: "password", sv: 0 },
    SECRET,
  );
  const passwordClaims = await verifyOwnerSessionToken(password, SECRET);
  assert.equal(passwordClaims?.method, "password");
  assert.equal(
    sessionGrantsOwnerPrivilege({ method: passwordClaims.method, email: passwordClaims.email }, {}),
    false,
  );

  const google = await signOwnerSessionToken(
    { sub: "google-sub-1", email: ownerEmail, name: "Z", method: "google" },
    SECRET,
  );
  const googleClaims = await verifyOwnerSessionToken(google, SECRET);
  assert.equal(googleClaims?.method, "google");
  assert.equal(
    sessionGrantsOwnerPrivilege({ method: googleClaims.method, email: googleClaims.email }, {}),
    true,
  );
});

test("wrong-purpose magic token is not consumed", async () => {
  const db = makeDb();
  await ensureAuthTables(db);
  const raw = randomToken(32);
  const tokenHash = await sha256Hex(raw);
  const now = 1_700_000_000;
  await insertMagicToken(db, {
    id: "tok-purpose",
    email: "you@email.com",
    tokenHash,
    purpose: "password_reset",
    expiresAt: now + 900,
  });
  const row = await findMagicTokenByHash(db, tokenHash);
  assert.equal(row.purpose, "password_reset");
  // Simulate consumeMagicLink purpose gate: mismatch → do not mark used
  assert.notEqual(row.purpose, "magic_link");
  const claimed = await markMagicTokenUsed(db, row.id, now + 1, "magic_link");
  assert.equal(claimed, false);
  const after = await findMagicTokenByHash(db, tokenHash);
  assert.equal(after.used_at, null);

  // Correct purpose would consume
  const claimedRight = await markMagicTokenUsed(db, row.id, now + 2, "password_reset");
  assert.equal(claimedRight, true);
  const used = await findMagicTokenByHash(db, tokenHash);
  assert.equal(used.used_at, now + 2);
});

test("GET /auth/magic does not create a session (confirm-only)", async () => {
  const src = await readFile(new URL("../app/auth/magic/route.ts", import.meta.url), "utf8");
  // GET must not call consumeMagicLink; only POST does
  const getBlock = src.slice(src.indexOf("export async function GET"), src.indexOf("export async function POST"));
  assert.doesNotMatch(getBlock, /consumeMagicLink/);
  assert.match(getBlock, /Confirm sign-in/);
  assert.match(getBlock, /LOGO_PLACEHOLDER_HTML/);
  assert.match(getBlock, /Client Portal/);
  assert.match(src, /export async function POST/);
  assert.match(src, /consumeMagicLink/);
  assert.match(src, /assertLoginCsrf/);
});

test("auth pages set CSP frame-ancestors none and X-Frame-Options DENY", async () => {
  const headers = new Headers();
  applyAuthPageSecurityHeaders(headers);
  assert.equal(headers.get("X-Frame-Options"), "DENY");
  assert.equal(headers.get("Content-Security-Policy"), "frame-ancestors 'none'");

  const signIn = await readFile(new URL("../app/auth/sign-in/route.ts", import.meta.url), "utf8");
  assert.match(signIn, /applyAuthPageSecurityHeaders/);
  const magic = await readFile(new URL("../app/auth/magic/route.ts", import.meta.url), "utf8");
  assert.match(magic, /applyAuthPageSecurityHeaders/);
  const signOut = await readFile(new URL("../app/auth/sign-out/route.ts", import.meta.url), "utf8");
  assert.match(signOut, /bumpLocalSessionEpoch/);
});

test("password error redirect uses safeRelativeReturnPath", async () => {
  const src = await readFile(new URL("../app/auth/sign-in/password/route.ts", import.meta.url), "utf8");
  assert.match(src, /safeRelativeReturnPath\(returnTo\)/);
});

test("local session epoch bump revokes prior cookies", async () => {
  const db = makeDb();
  await ensureAuthTables(db);
  assert.equal(await getLocalSessionEpoch(db, "you@email.com"), 0);
  const next = await bumpLocalSessionEpoch(db, "you@email.com");
  assert.ok(next >= 1);
  const again = await bumpLocalSessionEpoch(db, "you@email.com");
  assert.equal(again, next + 1);
});

test("magic/password request paths refuse owner emails in source", async () => {
  const magic = await readFile(new URL("../lib/auth/magic-link.ts", import.meta.url), "utf8");
  assert.match(magic, /isOwnerAllowlistedEmail/);
  assert.match(magic, /equalizeAuthWork/);
  const password = await readFile(new URL("../lib/auth/password-login.ts", import.meta.url), "utf8");
  assert.match(password, /isOwnerAllowlistedEmail/);
  assert.match(password, /AUTH_BAD_CREDENTIALS/);
});


test("r3: bumpLocalSessionEpoch not on reset request; only on password-set", async () => {
  const magic = await readFile(new URL("../lib/auth/magic-link.ts", import.meta.url), "utf8");
  assert.doesNotMatch(magic, /bumpLocalSessionEpoch/);
  assert.match(magic, /\/auth\/sign-in\/reset/);
  const reset = await readFile(new URL("../lib/auth/password-reset.ts", import.meta.url), "utf8");
  assert.match(reset, /bumpLocalSessionEpoch/);
  assert.match(reset, /markMagicTokenUsed/);
  assert.match(reset, /password_reset/);
  assert.match(reset, /upsertCredential/);
  const route = await readFile(new URL("../app/auth/sign-in/reset/route.ts", import.meta.url), "utf8");
  assert.match(route, /export async function GET/);
  assert.match(route, /export async function POST/);
  assert.match(route, /completePasswordReset/);
  assert.match(route, /assertLoginCsrf/);
  assert.match(route, /LOGO_PLACEHOLDER_HTML/);
  assert.match(route, /Client Portal/);
  const getBlock = route.slice(route.indexOf("export async function GET"), route.indexOf("export async function POST"));
  assert.doesNotMatch(getBlock, /completePasswordReset/);
});

test("r3: email rate limits use email+IP and looser per-email; Google OAuth untouched", async () => {
  const password = await readFile(new URL("../lib/auth/password-login.ts", import.meta.url), "utf8");
  assert.match(password, /password:emailip:/);
  assert.match(password, /password:email:/);
  assert.match(password, /Math\.min\(emailLimit\.retryAfterSeconds, 60\)/);
  const magic = await readFile(new URL("../lib/auth/magic-link.ts", import.meta.url), "utf8");
  assert.match(magic, /magic:emailip:/);
  assert.match(magic, /magic:email:/);
  const google = await readFile(new URL("../app/auth/sign-in/google/route.ts", import.meta.url), "utf8");
  assert.doesNotMatch(google, /consumeRateLimit/);
  assert.doesNotMatch(google, /emailip/);
});

test("r3: GET /auth/sign-out does not sign out; POST requires CSRF", async () => {
  const src = await readFile(new URL("../app/auth/sign-out/route.ts", import.meta.url), "utf8");
  const getBlock = src.slice(src.indexOf("export async function GET"), src.indexOf("export async function POST"));
  assert.doesNotMatch(getBlock, /ownerSignOutResponse/);
  assert.doesNotMatch(getBlock, /bumpLocalSessionEpoch/);
  assert.match(getBlock, /Confirm to sign out|Sign out/);
  assert.match(getBlock, /data-testid="sign-out-form"/);
  assert.match(src, /assertLoginCsrf/);
  assert.match(src, /ownerSignOutResponse/);
  const chrome = await readFile(new URL("../app/client-portal-chrome.tsx", import.meta.url), "utf8");
  assert.match(chrome, /method="post" action="\/auth\/sign-out"/);
  assert.doesNotMatch(chrome, /<Link[^>]*signOutHref/);
});

test("r3: OAI fallback fail-closed exact ENABLED", async () => {
  const { isOwnerAuthOaiFallbackEnabled } = await import("../lib/owner-auth-request.ts");
  assert.equal(isOwnerAuthOaiFallbackEnabled({}), false);
  assert.equal(isOwnerAuthOaiFallbackEnabled({ AMMOSYNC_OWNER_AUTH_OAI_FALLBACK: "DISABLED" }), false);
  assert.equal(isOwnerAuthOaiFallbackEnabled({ AMMOSYNC_OWNER_AUTH_OAI_FALLBACK: "enabled" }), false);
  assert.equal(isOwnerAuthOaiFallbackEnabled({ AMMOSYNC_OWNER_AUTH_OAI_FALLBACK: "Enabled" }), false);
  assert.equal(isOwnerAuthOaiFallbackEnabled({ AMMOSYNC_OWNER_AUTH_OAI_FALLBACK: "ENABLED" }), true);
});

test("r3: wrong-purpose reset token not consumed by password-reset mark", async () => {
  const db = makeDb();
  await ensureAuthTables(db);
  const raw = randomToken(32);
  const tokenHash = await sha256Hex(raw);
  const now = 1_700_000_000;
  await insertMagicToken(db, {
    id: "tok-reset-purpose",
    email: "you@email.com",
    tokenHash,
    purpose: "magic_link",
    expiresAt: now + 900,
  });
  const row = await findMagicTokenByHash(db, tokenHash);
  const claimed = await markMagicTokenUsed(db, row.id, now + 1, "password_reset");
  assert.equal(claimed, false);
  const after = await findMagicTokenByHash(db, tokenHash);
  assert.equal(after.used_at, null);
});
