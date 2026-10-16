import assert from "node:assert/strict";
import test from "node:test";

import {
  DEFAULT_OWNER_AUTH_EMAILS,
  isOwnerAllowlistedEmail,
  resolveOwnerEmailAllowlist,
} from "../lib/owner-allowlist.ts";
import {
  isOwnerAuthOaiFallbackEnabled,
  resolveAuthenticatedEmailFromRequest,
} from "../lib/owner-auth-request.ts";
import {
  OWNER_SESSION_COOKIE,
  buildOwnerSessionSetCookie,
  readCookieValue,
  signOAuthState,
  signOwnerSessionToken,
  verifyOAuthState,
  verifyOwnerSessionToken,
} from "../lib/owner-google-session.ts";
import { safeRelativeReturnPath } from "../lib/owner-auth-paths.ts";

const TEST_AUTH_SECRET = "test-auth-secret-value-at-least-32-chars!!";

test("owner allowlist defaults and AMMOSYNC_OWNER_EMAILS extension", () => {
  const defaults = resolveOwnerEmailAllowlist({});
  assert.equal(defaults.has("zenas.capetown@gmail.com"), true);
  assert.equal(isOwnerAllowlistedEmail(" ZENAS.CAPETOWN@GMAIL.COM "), true);
  assert.equal(isOwnerAllowlistedEmail("stranger@example.com"), false);
  assert.ok(DEFAULT_OWNER_AUTH_EMAILS.includes("zenas.capetown@gmail.com"));

  const extended = resolveOwnerEmailAllowlist({
    AMMOSYNC_OWNER_EMAILS: "ops@example.com, other@example.org",
  });
  assert.equal(extended.has("ops@example.com"), true);
  assert.equal(extended.has("other@example.org"), true);
  assert.equal(extended.has("zenas.capetown@gmail.com"), true);
});

test("HMAC owner session round-trip and rejection of tampering", async () => {
  const environment = { AUTH_SECRET: TEST_AUTH_SECRET };
  const token = await signOwnerSessionToken(
    {
      sub: "google-sub-1",
      email: "zenas.capetown@gmail.com",
      name: "Zenas",
      now: 1_700_000_000,
    },
    environment,
  );
  assert.ok(token);
  const claims = await verifyOwnerSessionToken(token, environment, 1_700_000_100);
  assert.equal(claims?.email, "zenas.capetown@gmail.com");
  assert.equal(claims?.sub, "google-sub-1");

  const tampered = token.slice(0, -4) + "xxxx";
  assert.equal(await verifyOwnerSessionToken(tampered, environment, 1_700_000_100), null);
  assert.equal(await verifyOwnerSessionToken(token, { AUTH_SECRET: "x".repeat(32) }, 1_700_000_100), null);
  assert.equal(await verifyOwnerSessionToken(token, {}, 1_700_000_100), null);

  const setCookie = buildOwnerSessionSetCookie(token);
  assert.match(setCookie, new RegExp(`^${OWNER_SESSION_COOKIE}=`));
  assert.match(setCookie, /HttpOnly/);
  assert.match(setCookie, /Secure/);
  assert.match(setCookie, /SameSite=Lax/);
});

test("OAuth state HMAC and return_to safety", async () => {
  const environment = { AUTH_SECRET: TEST_AUTH_SECRET };
  const state = await signOAuthState(
    {
      returnTo: "/operations/provider-tests",
      nonce: "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee",
      iat: 1_700_000_000,
    },
    environment,
  );
  assert.ok(state);
  const verified = await verifyOAuthState(state, environment, 1_700_000_030);
  assert.equal(verified?.returnTo, "/operations/provider-tests");
  assert.equal(await verifyOAuthState(state, environment, 1_700_001_000), null);

  assert.equal(safeRelativeReturnPath("/tervory"), "/tervory");
  assert.equal(safeRelativeReturnPath("https://evil.example/"), "/");
  assert.equal(safeRelativeReturnPath("//evil.example"), "/");
  assert.equal(safeRelativeReturnPath("/auth/sign-in"), "/");
  assert.equal(safeRelativeReturnPath("/signin-with-chatgpt"), "/signin-with-chatgpt");
});

test("email resolution prefers Google cookie; OAI fallback disabled unless ENABLED", async () => {
  const environment = {
    AUTH_SECRET: TEST_AUTH_SECRET,
  };
  const token = await signOwnerSessionToken(
    { sub: "sub", email: "zenas.capetown@gmail.com", name: "Z" },
    environment,
  );
  const cookieHeader = `${OWNER_SESSION_COOKIE}=${token}`;
  assert.equal(readCookieValue(cookieHeader, OWNER_SESSION_COOKIE), token);

  const withCookie = await resolveAuthenticatedEmailFromRequest(
    new Request("https://ammosync.co.za/api/model", {
      headers: {
        cookie: cookieHeader,
        "oai-authenticated-user-email": "other@example.com",
      },
    }),
    environment,
  );
  assert.equal(withCookie, "zenas.capetown@gmail.com");

  // Unset / default: ChatGPT Sites + OAI dual-read retired — no live OAI path
  assert.equal(isOwnerAuthOaiFallbackEnabled({}), false);
  assert.equal(isOwnerAuthOaiFallbackEnabled({ AMMOSYNC_OWNER_AUTH_OAI_FALLBACK: "DISABLED" }), false);
  assert.equal(isOwnerAuthOaiFallbackEnabled({ AMMOSYNC_OWNER_AUTH_OAI_FALLBACK: "enabled" }), false);
  assert.equal(isOwnerAuthOaiFallbackEnabled({ AMMOSYNC_OWNER_AUTH_OAI_FALLBACK: "ENABLED" }), true);
  assert.equal(isOwnerAuthOaiFallbackEnabled({ AMMOSYNC_OWNER_AUTH_OAI_FALLBACK: " ENABLED " }), false);
  assert.equal(isOwnerAuthOaiFallbackEnabled({ AMMOSYNC_OWNER_AUTH_OAI_FALLBACK: "ENABLED", AMMOSYNC_RUNTIME_MODE: "PRODUCTION" }), true);

  const oaiOnlyDefault = await resolveAuthenticatedEmailFromRequest(
    new Request("https://ammosync.co.za/api/model", {
      headers: { "oai-authenticated-user-email": "zenas.capetown@gmail.com" },
    }),
    environment,
  );
  assert.equal(oaiOnlyDefault, null);

  const oaiOnlyEnabled = await resolveAuthenticatedEmailFromRequest(
    new Request("https://ammosync.co.za/api/model", {
      headers: { "oai-authenticated-user-email": "zenas.capetown@gmail.com" },
    }),
    { ...environment, AMMOSYNC_OWNER_AUTH_OAI_FALLBACK: "ENABLED" },
  );
  assert.equal(oaiOnlyEnabled, "zenas.capetown@gmail.com");

  const disabled = await resolveAuthenticatedEmailFromRequest(
    new Request("https://ammosync.co.za/api/model", {
      headers: { "oai-authenticated-user-email": "zenas.capetown@gmail.com" },
    }),
    { ...environment, AMMOSYNC_OWNER_AUTH_OAI_FALLBACK: "DISABLED" },
  );
  assert.equal(disabled, null);
});
