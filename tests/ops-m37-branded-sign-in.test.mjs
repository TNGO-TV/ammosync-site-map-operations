import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);

async function readRel(rel) {
  return readFile(new URL(rel, root), "utf8");
}

test("branded /auth/sign-in returns HTML CTA; google path starts OAuth", async () => {
  const signIn = await readRel("app/auth/sign-in/route.ts");
  const google = await readRel("app/auth/sign-in/google/route.ts");

  assert.match(signIn, /Continue with Google/);
  assert.match(signIn, /google-g\.svg/);
  assert.match(signIn, /#c4845a/);
  assert.match(signIn, /Continue to AmmoSync/);
  assert.match(signIn, /get\("error"\) === "google"/);
  assert.match(signIn, /Google sign-in failed/);
  assert.match(signIn, /\/auth\/sign-in\/google/);
  assert.match(signIn, /status:\s*200/);
  assert.doesNotMatch(signIn, /ammosync-mark\.svg/);
  assert.doesNotMatch(signIn, /#ffb800/);
  assert.doesNotMatch(signIn, /beginGoogleOwnerSignIn/);

  assert.match(google, /beginGoogleOwnerSignIn/);
  assert.match(google, /return_to/);
  assert.doesNotMatch(google, /oauthCallbackUrl|GOOGLE_AUTH_URL/);
});

test("ownerGoogleSignInPath helper restored in owner-auth-paths", async () => {
  const paths = await readRel("lib/owner-auth-paths.ts");
  assert.match(paths, /SIGN_IN_GOOGLE_PATH = "\/auth\/sign-in\/google"/);
  assert.match(paths, /export function ownerGoogleSignInPath/);
  assert.match(paths, /pathname === SIGN_IN_GOOGLE_PATH/);
});

test("smoke matrix expects branded 200 + google CTA redirect", async () => {
  const smoke = await readRel("scripts/staging-anonymous-smoke.mjs");
  assert.match(smoke, /200-branded-sign-in/);
  assert.match(smoke, /\/auth\/sign-in\/google/);
  assert.match(smoke, /Continue with Google/);
  assert.match(smoke, /google-g\.svg/);
  assert.match(smoke, /accounts\.google\.com/);
  assert.doesNotMatch(
    smoke,
    /path:\s*"\/auth\/sign-in",\s*expect:\s*"auth-google"/,
  );
});
