import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (rel) => readFile(new URL(`../${rel}`, import.meta.url), "utf8");

test("v3 sign-in is email first and wires the existing endpoints", async () => {
  const src = await read("app/auth/sign-in/route.ts");
  assert.match(src, /Sign in to AmmoSync/);
  assert.match(src, /Welcome back to the Client Portal\./);
  assert.match(src, /Enter your password/);
  assert.match(src, /Forgot password\?/);
  assert.match(src, /Check your email/);
  assert.match(src, /action="\/auth\/sign-in\/password"/);
  assert.match(src, /action="\/auth\/sign-in\/magic"/);
  assert.match(src, /action="\/auth\/sign-in\/forgot"/);
  assert.match(src, /\/auth\/sign-in\/google\?return_to=/);
  assert.match(src, /safeRelativeReturnPath/);
  assert.match(src, /applyAuthPageSecurityHeaders/);
  assert.match(src, /buildCsrfSetCookie/);
  // Every POST form in this page carries the CSRF field; step 1 never posts (no account lookup).
  // Frame 10 adds one more POST, built by linkExpiredSection, to the existing magic endpoint.
  const postForms = src.match(/<form method="post"/g) ?? [];
  assert.equal(postForms.length, 4);
  assert.match(src, /linkExpiredSection\(\{/);
  assert.match(src, /const hidden = `\$\{csrfField\}\$\{returnField\}/);
  assert.match(src, /<form id="email-form" novalidate/);
  assert.doesNotMatch(src, /fetch\(/);
});

test("v3 sign-in states from Figma 99:2 exist", async () => {
  const src = await read("app/auth/sign-in/route.ts");
  assert.match(src, /Enter a valid email address, like name@company\.com\./);
  assert.match(src, /Checking…/);
  assert.match(src, /That password doesn’t match\. Try again, or use a sign-in link\./);
  assert.match(src, /Incorrect password\./);
  assert.match(src, /We couldn’t sign you in with Google\. Try again, or continue with email\./);
  assert.match(src, /It expires in 15 minutes\./);
  assert.match(src, /Use a different email/);
  assert.match(src, /New to the Client Portal\?/);
});

test("confirm pages share the v3 look and keep their security gates", async () => {
  for (const rel of ["app/auth/magic/route.ts", "app/auth/sign-in/reset/route.ts", "app/auth/sign-out/route.ts"]) {
    const src = await read(rel);
    assert.match(src, /signInDocument/, rel);
    assert.match(src, /LOGO_PLACEHOLDER_HTML/, rel);
    assert.match(src, /assertLoginCsrf/, rel);
    assert.match(src, /applyAuthPageSecurityHeaders/, rel);
    assert.doesNotMatch(src, /#c4845a|#100e0c/, rel);
  }
});

test("theme has neutral placeholder logo and no TBD/desk/demo copy", async () => {
  const theme = await read("lib/auth/sign-in-theme.ts");
  assert.match(theme, /data-logo-slot="true"/);
  assert.match(theme, /aria-hidden="true"/);
  assert.doesNotMatch(theme, /TBD|\bdesk\b|\bdemo\b/i);
  assert.match(theme, /© 2026 AmmoSync/);
});
