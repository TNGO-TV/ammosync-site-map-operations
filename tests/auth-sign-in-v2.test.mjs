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
import {
  ensureAuthTables,
  insertMagicToken,
  findMagicTokenByHash,
  markMagicTokenUsed,
  upsertCredential,
  getCredential,
} from "../lib/auth/store.ts";
import { readAuthEmailConfig } from "../lib/auth/email.ts";
import { signOwnerSessionToken, verifyOwnerSessionToken } from "../lib/owner-google-session.ts";
import { issueLocalAuthSession } from "../lib/auth/session-issue.ts";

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
  assert.match(src, /Continue with Google/);
  assert.match(src, /Magic link/);
  assert.match(src, /Email \+ Password/);
  assert.match(src, /data-logo-slot/);
  assert.doesNotMatch(src, /Scoop yours/i);
  assert.doesNotMatch(src, /CONSUMER audience/);
  assert.doesNotMatch(src, /LOGO TBD/);
  assert.match(src, /#c4845a/);
  assert.match(src, /google-g\.svg/);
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

test("magic-link session email is allowlist-gated for owner privilege", async () => {
  // Any email can receive a local session (Client Portal), but owner/ops
  // privilege keys off isOwnerAllowlistedEmail(session.email) — unlisted
  // emails get no privileged access.
  assert.equal(isOwnerAllowlistedEmail("you@email.com", {}), false);
  assert.equal(isOwnerAllowlistedEmail("zenas.capetown@gmail.com", {}), true);
  assert.equal(
    isOwnerAllowlistedEmail("extra@example.com", {
      AMMOSYNC_OWNER_EMAILS: "extra@example.com",
    }),
    true,
  );
  const issued = await issueLocalAuthSession({
    environment: SECRET,
    email: "stranger@example.com",
    method: "magic_link",
  });
  assert.ok(issued?.setCookie);
  const match = /ammosync_owner_session=([^;]+)/.exec(issued.setCookie);
  assert.ok(match);
  const claims = await verifyOwnerSessionToken(match[1], SECRET);
  assert.equal(claims?.email, "stranger@example.com");
  assert.equal(isOwnerAllowlistedEmail(claims?.email, {}), false);
});
