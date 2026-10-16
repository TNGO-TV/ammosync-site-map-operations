import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { CSRF_FAIL_BODY, csrfFailResponse } from "../lib/auth/csrf.ts";
import {
  FORM_EXPIRED_COPY,
  LINK_EXPIRED_COPY,
  NOT_FOUND_COPY,
  RATE_LIMIT_COPY,
  SERVER_ERROR_COPY,
  authErrorResponse,
  formatRetryWait,
  linkExpiredSection,
  rateLimitAlert,
  wantsStyledAuthError,
} from "../lib/auth/error-pages.ts";

const read = (rel) => readFile(new URL(`../${rel}`, import.meta.url), "utf8");

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function request(headers) {
  return new Request("https://ammosync.com/auth/sign-in/password", { headers, method: "POST" });
}

test("retry wait uses the limiter window, in seconds or minutes", () => {
  assert.equal(formatRetryWait(1), "1 second");
  assert.equal(formatRetryWait(45), "45 seconds");
  assert.equal(formatRetryWait(59), "59 seconds");
  assert.equal(formatRetryWait(59.2), "1 minute");
  assert.equal(formatRetryWait(60), "1 minute");
  assert.equal(formatRetryWait(61), "2 minutes");
  assert.equal(formatRetryWait(90), "2 minutes");
  assert.equal(formatRetryWait(15 * 60), "15 minutes");
  assert.equal(formatRetryWait(0), "a moment");
  assert.equal(rateLimitAlert(45), "Please wait about 45 seconds, then try again. Your account is safe.");
  assert.equal(rateLimitAlert(15 * 60), "Please wait about 15 minutes, then try again. Your account is safe.");
  assert.doesNotMatch(rateLimitAlert(45), /15 minutes/);
});

test("styled pages are for text/html and form posts only", () => {
  assert.equal(wantsStyledAuthError(request({ accept: "text/html" })), true);
  assert.equal(wantsStyledAuthError(request({ accept: "text/html,application/xhtml+xml" })), true);
  assert.equal(
    wantsStyledAuthError(request({ "content-type": "application/x-www-form-urlencoded" })),
    true,
  );
  assert.equal(
    wantsStyledAuthError(request({ "content-type": "multipart/form-data; boundary=abc" })),
    true,
  );
  assert.equal(wantsStyledAuthError(request({ accept: "application/json" })), false);
  assert.equal(
    wantsStyledAuthError(request({ accept: "application/json", "content-type": "application/json" })),
    false,
  );
  assert.equal(wantsStyledAuthError(request({})), false);
});

test("429 HTML shows the real wait and sets Retry-After; JSON stays JSON", async () => {
  const html = await authErrorResponse(
    request({ accept: "text/html" }),
    {
      status: 429,
      code: "AUTH_RATE_LIMITED",
      message: "Too many attempts. Try again later.",
      retryAfterSeconds: 45,
    },
  );
  assert.equal(html.status, 429);
  assert.equal(html.headers.get("retry-after"), "45");
  assert.match(html.headers.get("content-type") || "", /text\/html/);
  assert.equal(html.headers.get("x-frame-options"), "DENY");
  const body = await html.text();
  assert.match(body, new RegExp(RATE_LIMIT_COPY.title));
  assert.match(body, /Please wait about 45 seconds, then try again\. Your account is safe\./);
  assert.match(body, /Back to sign in/);
  assert.match(body, /#0b0b0c/);
  assert.match(body, /#b87333/);
  assert.doesNotMatch(body, /15 minutes/);
  assert.doesNotMatch(body, /Contact support|Still stuck/);
  assert.equal(body.includes("AUTH_RATE_LIMITED"), false);

  const json = await authErrorResponse(
    request({ accept: "application/json", "content-type": "application/json" }),
    {
      status: 429,
      code: "AUTH_RATE_LIMITED",
      message: "Too many attempts. Try again later.",
      retryAfterSeconds: 90,
    },
  );
  assert.equal(json.status, 429);
  assert.equal(json.headers.get("retry-after"), "90");
  assert.match(json.headers.get("content-type") || "", /application\/json/);
  assert.deepEqual(await json.json(), {
    code: "AUTH_RATE_LIMITED",
    message: "Too many attempts. Try again later.",
  });
});

test("form posts get the styled 429 page even without an Accept header", async () => {
  const response = await authErrorResponse(
    request({ "content-type": "application/x-www-form-urlencoded" }),
    {
      status: 429,
      code: "AUTH_RATE_LIMITED",
      message: "Too many attempts. Try again later.",
      retryAfterSeconds: 120,
    },
  );
  assert.equal(response.status, 429);
  assert.equal(response.headers.get("retry-after"), "120");
  const body = await response.text();
  assert.match(body, /Please wait about 2 minutes, then try again/);
});

test("503 HTML uses the 500 frame and keeps status 503; JSON is unchanged", async () => {
  const html = await authErrorResponse(request({ accept: "text/html" }), {
    status: 503,
    code: "AUTH_STORE_UNAVAILABLE",
    message: "Sign-in is temporarily unavailable.",
  });
  assert.equal(html.status, 503);
  assert.equal(html.headers.get("retry-after"), null);
  const body = await html.text();
  assert.match(body, new RegExp(escapeRegExp(SERVER_ERROR_COPY.title)));
  assert.match(body, new RegExp(escapeRegExp(SERVER_ERROR_COPY.subtitle)));
  assert.match(body, new RegExp(escapeRegExp(SERVER_ERROR_COPY.alert)));
  assert.match(body, /data-testid="auth-error-primary"/);
  assert.match(body, /data-testid="auth-error-secondary"/);
  assert.doesNotMatch(body, /Contact support/);

  const json = await authErrorResponse(request({ accept: "application/json" }), {
    status: 503,
    code: "AUTH_STORE_UNAVAILABLE",
    message: "Sign-in is temporarily unavailable.",
  });
  assert.equal(json.status, 503);
  assert.deepEqual(await json.json(), {
    code: "AUTH_STORE_UNAVAILABLE",
    message: "Sign-in is temporarily unavailable.",
  });
});

test("csrf failure is 403 JSON, or the 500-style form-expired page for browsers", async () => {
  const json = csrfFailResponse();
  assert.equal(json.status, 403);
  assert.deepEqual(await json.json(), CSRF_FAIL_BODY);

  const api = csrfFailResponse(request({ accept: "application/json", "content-type": "application/json" }));
  assert.equal(api.status, 403);
  assert.deepEqual(await api.json(), CSRF_FAIL_BODY);

  const html = csrfFailResponse(request({ accept: "text/html" }), "/auth/sign-in?return_to=%2Fdesk");
  assert.equal(html.status, 403);
  assert.match(html.headers.get("content-type") || "", /text\/html/);
  assert.equal(html.headers.get("x-frame-options"), "DENY");
  const body = await html.text();
  assert.match(body, new RegExp(FORM_EXPIRED_COPY.title));
  assert.match(body, /The sign-in form expired\./);
  assert.match(body, /Sign-in form expired\. Refresh and try again\./);
  assert.match(body, /Try again/);
  assert.match(body, /href="\/auth\/sign-in\?return_to=%2Fdesk"/);
  assert.doesNotMatch(body, /Contact support|Still stuck/);

  const form = csrfFailResponse(request({ "content-type": "application/x-www-form-urlencoded" }));
  assert.equal(form.status, 403);
  assert.match(await form.text(), /Sign-in form expired/);
});

test("renderer source does not hard-code a 15 minute wait or a support link", async () => {
  const src = await read("lib/auth/error-pages.ts");
  assert.doesNotMatch(src, /15 minutes/);
  assert.doesNotMatch(src, /Contact support|Still stuck/);
  assert.match(src, /formatRetryWait/);
  assert.match(src, /#0b0b0c|#b87333|signInDocument/);
});

test("frame 10 is the existing /auth/sign-in?view=expired screen", async () => {
  assert.equal(LINK_EXPIRED_COPY.title, "This link has expired");
  assert.equal(LINK_EXPIRED_COPY.primary, "Send a new link");
  assert.equal(NOT_FOUND_COPY.secondary, "Back to sign in");
  const src = await read("app/auth/sign-in/route.ts");
  assert.match(src, /view === "expired" \|\| error === "expired"/);
  assert.match(src, /linkExpiredSection\(\{/);
  assert.match(src, /currentName !== "expired"/);
  assert.doesNotMatch(src, /Contact support|Still stuck/);
  assert.doesNotMatch(src, /That link expired or was already used/);

  const html = linkExpiredSection({
    csrfFieldHtml: '<input type="hidden" name="csrf" value="tok"/>',
    returnFieldHtml: '<input type="hidden" name="return_to" value="/"/>',
    backHref: "/auth/sign-in?return_to=%2F",
    hidden: false,
  });
  assert.match(html, /This link has expired/);
  assert.match(html, /Sign-in links work once and only for a short time\./);
  assert.match(html, /This link is no longer valid\. Enter your email and we’ll send you a new one\./);
  assert.match(html, /action="\/auth\/sign-in\/magic"/);
  assert.match(html, /name="csrf"/);
  assert.match(html, /placeholder="name@company\.com"/);
  assert.match(html, /Send a new link/);
  assert.match(html, /Back to sign in/);
  assert.match(html, /href="\/join"/);
  assert.match(html, /Create account/);
  assert.doesNotMatch(html, /Contact support|Still stuck|Continue with Google/);
});

test("auth routes render styled errors for browsers and keep JSON status codes", async () => {
  const files = [
    "app/auth/magic/route.ts",
    "app/auth/sign-in/reset/route.ts",
    "app/auth/sign-in/password/route.ts",
    "app/auth/sign-in/magic/route.ts",
    "app/auth/sign-in/forgot/route.ts",
  ];
  for (const rel of files) {
    const src = await read(rel);
    assert.match(src, /authErrorResponse/, rel);
    assert.match(src, /csrfFailResponse\(request/, rel);
    assert.doesNotMatch(src, /csrfFailResponse\(\)/, rel);
  }
  const magic = await read("app/auth/magic/route.ts");
  assert.match(magic, /status: 429/);
  assert.match(magic, /status: 503/);
  assert.match(magic, /retryAfterSeconds: ipLimit\.retryAfterSeconds/);
  const password = await read("app/auth/sign-in/password/route.ts");
  assert.match(password, /wantsStyledAuthError/);
  assert.match(password, /AUTH_BAD_CREDENTIALS/);
  assert.match(password, /safeRelativeReturnPath/);
  const signOut = await read("app/auth/sign-out/route.ts");
  const redirectAt = signOut.indexOf("location: `/auth/sign-out");
  const csrfAt = signOut.indexOf("csrfFailResponse(request");
  assert.ok(redirectAt !== -1 && redirectAt < csrfAt);
});

test("root error, global error, and not-found share the auth error style", async () => {
  for (const rel of ["app/error.tsx", "app/global-error.tsx", "app/not-found.tsx", "app/auth/status-screen.tsx"]) {
    const src = await read(rel);
    assert.doesNotMatch(src, /Contact support|Still stuck/, rel);
    assert.match(src, /AuthStatusScreen|SIGN_IN_CSS/, rel);
  }
  const root = await read("app/error.tsx");
  assert.match(root, /SERVER_ERROR_COPY/);
  assert.doesNotMatch(root, /error\.message/);
  const globalError = await read("app/global-error.tsx");
  assert.match(globalError, /<html/);
  assert.match(globalError, /<body/);
  const missing = await read("app/not-found.tsx");
  assert.match(missing, /NOT_FOUND_COPY/);
  assert.match(missing, /href: "\/"/);
  assert.match(missing, /href: "\/auth\/sign-in"/);
});
