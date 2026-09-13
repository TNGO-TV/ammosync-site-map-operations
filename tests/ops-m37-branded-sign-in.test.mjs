import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
  ownerGoogleSignInPath,
  ownerSignInPath,
  safeRelativeReturnPath,
} from "../lib/owner-auth-paths.ts";

const root = new URL("../", import.meta.url);

test("branded /auth/sign-in returns HTML CTA; google path starts OAuth", async () => {
  const signIn = await readFile(new URL("app/auth/sign-in/route.ts", root), "utf8");
  const google = await readFile(
    new URL("app/auth/sign-in/google/route.ts", root),
    "utf8",
  );

  assert.match(signIn, /Continue with Google/);
  assert.match(signIn, /ammosync-mark\.svg/);
  assert.match(signIn, /\/auth\/sign-in\/google/);
  assert.match(signIn, /status:\s*200/);
  assert.doesNotMatch(signIn, /beginGoogleOwnerSignIn/);

  assert.match(google, /beginGoogleOwnerSignIn/);
  assert.match(google, /return_to/);
  assert.doesNotMatch(google, /oauthCallbackUrl|GOOGLE_AUTH_URL/);
});

test("ownerGoogleSignInPath preserves return_to; reserved auth paths stay safe", () => {
  assert.equal(
    ownerSignInPath("/app"),
    "/auth/sign-in?return_to=%2Fapp",
  );
  assert.equal(
    ownerGoogleSignInPath("/dealer"),
    "/auth/sign-in/google?return_to=%2Fdealer",
  );
  assert.equal(safeRelativeReturnPath("/auth/sign-in/google"), "/");
  assert.equal(safeRelativeReturnPath("/auth/sign-in"), "/");
});

test("smoke matrix expects branded 200 + google CTA redirect", async () => {
  const smoke = await readFile(
    new URL("scripts/staging-anonymous-smoke.mjs", root),
    "utf8",
  );
  assert.match(smoke, /200-branded-sign-in/);
  assert.match(smoke, /\/auth\/sign-in\/google/);
  assert.match(smoke, /Continue with Google/);
  assert.match(smoke, /ammosync-mark\.svg/);
  assert.match(smoke, /accounts\.google\.com/);
  assert.doesNotMatch(
    smoke,
    /path:\s*"\/auth\/sign-in",\s*expect:\s*"auth-google"/,
  );
});
