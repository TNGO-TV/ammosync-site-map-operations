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
  assert.match(signIn, /Magic link/);
  assert.match(signIn, /Email \+ Password/);
  assert.match(signIn, /#c4845a/);
  assert.match(signIn, /data-logo-slot/);
  assert.match(signIn, /\/auth\/sign-in\/google/);
  assert.match(signIn, /status:\s*200/);
  assert.doesNotMatch(signIn, /beginGoogleOwnerSignIn/);
  assert.doesNotMatch(signIn, /Scoop yours/i);
  assert.doesNotMatch(signIn, /CONSUMER audience/);
  assert.doesNotMatch(signIn, /LOGO TBD/);
  assert.doesNotMatch(signIn, /ammosync-mark\.svg/);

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
  assert.match(smoke, /accounts\.google\.com/);
  assert.doesNotMatch(
    smoke,
    /path:\s*"\/auth\/sign-in",\s*expect:\s*"auth-google"/,
  );
});
