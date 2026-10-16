import { safeRelativeReturnPath } from "@/lib/owner-auth-paths";
import { mintCsrfToken, buildCsrfSetCookie } from "@/lib/auth/csrf";
import { applyAuthPageSecurityHeaders } from "@/lib/auth/security-headers";
import { getServerEnvironment } from "@/lib/integrations/server-environment";

export const dynamic = "force-dynamic";

/**
 * Client Portal sign-in — Figma Auth · Sign-in v2 section 57:2 (SIMPLE).
 * Default 57:6/58:2: three stacked buttons.
 * Sub-screens via ?view= magic | password | sent | forgot | expired
 * Errors via ?error= google | password | expired | email_config
 * Live logo slot is empty (aria-hidden); no placeholder logo copy for customers.
 */
export async function GET(request: Request): Promise<Response> {
  const environment = getServerEnvironment();
  const url = new URL(request.url);
  const returnTo = safeRelativeReturnPath(url.searchParams.get("return_to") ?? "/");
  const view = (url.searchParams.get("view") ?? "default").toLowerCase();
  const error = (url.searchParams.get("error") ?? "").toLowerCase();
  const googleHref = `/auth/sign-in/google?return_to=${encodeURIComponent(returnTo)}`;
  const csrf = await mintCsrfToken(environment);
  const csrfField = csrf ? `<input type="hidden" name="csrf" value="${escapeHtmlAttr(csrf)}"/>` : "";
  const returnField = `<input type="hidden" name="return_to" value="${escapeHtmlAttr(returnTo)}"/>`;


  // Resolve which panel is shown
  let shown = "default";
  if (error === "google") shown = "default";
  else if (error === "password") shown = "password";
  else if (error === "expired" || view === "expired") shown = "expired";
  else if (view === "magic" || view === "password" || view === "sent" || view === "forgot") shown = view;
  const is = (name: string) => (shown === name ? "active" : "");

  const googleError =
    error === "google"
      ? `<div class="alert" role="alert" data-testid="google-sign-in-failed">
          <span class="alert-dot" aria-hidden="true"></span>
          <div>
            <p class="alert-title">Google sign-in failed</p>
            <p class="alert-body">Could not complete Google sign-in. Try again or use another option.</p>
          </div>
        </div>`
      : "";

  const passwordError =
    error === "password"
      ? `<div class="alert" role="alert" data-testid="wrong-password">
          <span class="alert-dot" aria-hidden="true"></span>
          <div>
            <p class="alert-title">Wrong password</p>
            <p class="alert-body">That password did not match. Try again or reset it.</p>
          </div>
        </div>`
      : "";

  const emailConfigError =
    error === "email_config"
      ? `<div class="alert" role="alert" data-testid="email-config">
          <span class="alert-dot" aria-hidden="true"></span>
          <div>
            <p class="alert-title">Email delivery unavailable</p>
            <p class="alert-body">Magic link email is not configured yet. Use Google or Email + Password.</p>
          </div>
        </div>`
      : "";

  const expiredError = `<div class="alert" role="alert" data-testid="link-expired">
    <span class="alert-dot" aria-hidden="true"></span>
    <div>
      <p class="alert-title">Link expired</p>
      <p class="alert-body">Request a new magic link to continue.</p>
    </div>
  </div>`;

  const body = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8"/>
  <meta name="viewport" content="width=device-width, initial-scale=1"/>
  <meta name="robots" content="noindex,nofollow"/>
  <title>Sign in · Client Portal</title>
  <link rel="stylesheet" href="/fonts/sign-in.css"/>
  <style>
    :root {
      --ink: #100e0c;
      --ink2: #161310;
      --card: #1c1713;
      --line: #302822;
      --bone: #f3ebe3;
      --muted: #b5a394;
      --copper: #c4845a;
      --ph: #6b6560;
      --find: #b42318;
      --err-bg: #fff5f3;
      --ok: #1e6e4b;
      --ok-bg: #f0faf5;
      --google-stroke: #747775;
      --google-label: #1F1F1F;
      --white: #ffffff;
    }
    * { box-sizing: border-box; }
    html, body {
      margin: 0; min-height: 100%;
      background: var(--ink);
      color: var(--bone);
      font-family: Inter, "Avenir Next", "Segoe UI", Arial, sans-serif;
    }
    .shell {
      min-height: 100vh;
      display: grid;
      grid-template-columns: minmax(280px, 1fr) minmax(360px, 1fr);
      position: relative;
      overflow: hidden;
    }
    .brand-rail {
      padding: 48px 48px 48px 64px;
      display: flex;
      flex-direction: column;
      gap: 20px;
      max-width: 520px;
    }
    .logo-slot {
      width: 168px;
      height: 40px;
      border: 1.5px dashed var(--copper);
      border-radius: 6px;
      flex: 0 0 auto;
    }
    .copper-rule {
      width: 48px; height: 3px; border-radius: 2px;
      background: var(--copper);
    }
    .brand-rail h1 {
      margin: 0;
      font-size: 40px;
      font-weight: 700;
      letter-spacing: -0.02em;
      color: var(--bone);
      line-height: 1.15;
    }
    .brand-rail .lede {
      margin: 0;
      font-size: 15px;
      line-height: 1.55;
      color: var(--muted);
      max-width: 360px;
    }
    .stage {
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 48px 32px;
      position: relative;
    }
    .stage::before {
      content: "";
      position: absolute;
      width: 420px; height: 420px;
      border-radius: 50%;
      background: radial-gradient(circle, rgba(196,132,90,0.12), transparent 70%);
      top: 8%; right: 12%;
      pointer-events: none;
    }
    .card {
      position: relative;
      width: 420px;
      max-width: 100%;
      background: var(--card);
      border: 1px solid var(--line);
      border-radius: 16px;
      box-shadow: 0 16px 40px rgba(0,0,0,0.35);
      padding: 36px 32px;
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    .card h2 {
      margin: 0;
      font-size: 24px;
      font-weight: 700;
      color: var(--bone);
    }
    .card .sub {
      margin: 0;
      font-size: 14px;
      color: var(--muted);
      line-height: 1.45;
    }
    .panel { display: none; flex-direction: column; gap: 16px; }
    .panel.active { display: flex; }
    .btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 12px;
      width: 100%;
      min-height: 48px;
      padding: 0 16px;
      border-radius: 10px;
      font-size: 14px;
      font-weight: 600;
      text-decoration: none;
      cursor: pointer;
      border: 1px solid transparent;
      font-family: inherit;
    }
    .btn-google {
      background: var(--white);
      border-color: var(--google-stroke);
      color: var(--google-label);
      font-family: Roboto, Inter, sans-serif;
      font-weight: 500;
    }
    .btn-google img { width: 20px; height: 20px; }
    .btn-secondary {
      background: var(--ink2);
      border-color: var(--line);
      color: var(--bone);
    }
    .btn-copper {
      background: var(--copper);
      color: var(--ink);
      font-weight: 600;
    }
    .field { display: flex; flex-direction: column; gap: 8px; }
    .field label {
      font-size: 14px;
      font-weight: 600;
      color: var(--bone);
    }
    .field input {
      width: 100%;
      height: 44px;
      padding: 0 14px;
      border-radius: 10px;
      border: 1px solid var(--ph);
      background: var(--white);
      color: var(--ink);
      font-size: 14px;
      font-family: inherit;
    }
    .field input::placeholder { color: var(--ph); }
    .field input:focus {
      outline: none;
      border-color: var(--copper);
      border-width: 2px;
      padding: 0 13px;
    }
    .ghost {
      background: none;
      border: none;
      color: var(--copper);
      font-size: 13px;
      font-weight: 500;
      cursor: pointer;
      padding: 0;
      text-align: left;
      font-family: inherit;
      text-decoration: none;
    }
    .alert {
      display: flex;
      gap: 12px;
      align-items: flex-start;
      padding: 14px;
      border-radius: 10px;
      border: 1.5px solid var(--find);
      background: var(--err-bg);
    }
    .alert-dot {
      width: 8px; height: 8px; border-radius: 50%;
      background: var(--find); margin-top: 5px; flex: 0 0 auto;
    }
    .alert-title {
      margin: 0;
      font-size: 13px;
      font-weight: 600;
      color: var(--find);
    }
    .alert-body {
      margin: 4px 0 0;
      font-size: 12px;
      color: var(--ph);
      line-height: 1.4;
    }
    .notice {
      display: flex;
      gap: 12px;
      align-items: flex-start;
      padding: 14px;
      border-radius: 10px;
      border: 1.5px solid var(--ok);
      background: var(--ok-bg);
    }
    .notice-dot {
      width: 8px; height: 8px; border-radius: 50%;
      background: var(--ok); margin-top: 5px; flex: 0 0 auto;
    }
    .notice-title {
      margin: 0;
      font-size: 13px;
      font-weight: 600;
      color: var(--ok);
    }
    .notice-body {
      margin: 4px 0 0;
      font-size: 12px;
      color: var(--ph);
      line-height: 1.4;
    }
    .stack-gap { display: flex; flex-direction: column; gap: 10px; }
    @media (max-width: 900px) {
      .shell { grid-template-columns: 1fr; }
      .brand-rail { display: none; }
      .mobile-brand {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 12px;
        padding: 28px 20px 8px;
      }
      .mobile-brand .logo-slot { width: 140px; height: 36px; }
      .mobile-brand .eyebrow {
        margin: 0;
        font-size: 11px;
        letter-spacing: 0.14em;
        text-transform: uppercase;
        color: var(--copper);
        font-weight: 600;
      }
      .stage { padding: 12px 16px 40px; align-items: flex-start; }
      .card { width: 100%; padding: 28px 22px; }
      .card h2 { font-size: 20px; }
    }
    @media (min-width: 901px) {
      .mobile-brand { display: none; }
    }
</style>
</head>
<body>
  <div class="shell">
    <aside class="brand-rail" aria-label="Client Portal">
      <div class="copper-rule" aria-hidden="true"></div>
      <div class="logo-slot" aria-hidden="true" data-logo-slot="true"></div>
      <h1>Client Portal</h1>
      <p class="lede">Sign in to open Scoop, Stack, Float, and your Vault. Google, password, or a magic link — your choice.</p>
    </aside>
    <div>
      <div class="mobile-brand">
        <div class="copper-rule" aria-hidden="true"></div>
        <div class="logo-slot" aria-hidden="true" data-logo-slot="true"></div>
        <p class="eyebrow">Client Portal</p>
      </div>
      <div class="stage">
        <section class="card" aria-labelledby="sign-in-title">
          <!-- DEFAULT -->
          <div class="panel ${is("default")}" data-panel="default" id="panel-default">
            <h2 id="sign-in-title">Sign in</h2>
            <p class="sub">Choose how to open Client Portal.</p>
            ${googleError}
            <a class="btn btn-google" href="${escapeHtmlAttr(googleHref)}" data-testid="continue-with-google">
              <img src="/google-g.svg" alt="" width="20" height="20"/>
              Continue with Google
            </a>
            <button type="button" class="btn btn-secondary" data-go="magic" data-testid="open-magic">Magic link</button>
            <button type="button" class="btn btn-secondary" data-go="password" data-testid="open-password">Email + Password</button>
          </div>

          <!-- MAGIC -->
          <div class="panel ${is("magic")}" data-panel="magic" id="panel-magic">
            <h2>Magic link</h2>
            <p class="sub">We email a one-time link. No password needed.</p>
            ${shown === "magic" ? emailConfigError : ""}
            <form method="post" action="/auth/sign-in/magic" accept-charset="utf-8">
              ${csrfField}
              ${returnField}
              <div class="field">
                <label for="magic-email">Email</label>
                <input id="magic-email" name="email" type="email" autocomplete="email" required placeholder="you@email.com"/>
              </div>
              <button type="submit" class="btn btn-copper" data-testid="send-magic">Send magic link</button>
            </form>
            <button type="button" class="ghost" data-go="default">← Back</button>
          </div>

          <!-- PASSWORD -->
          <div class="panel ${is("password")}" data-panel="password" id="panel-password">
            <h2>Email + Password</h2>
            <p class="sub">Sign in with your Client Portal email and password.</p>
            ${passwordError}
            <form method="post" action="/auth/sign-in/password" accept-charset="utf-8">
              ${csrfField}
              ${returnField}
              <div class="field">
                <label for="pw-email">Email</label>
                <input id="pw-email" name="email" type="email" autocomplete="username" required placeholder="you@email.com"/>
              </div>
              <div class="field">
                <label for="pw-password">Password</label>
                <input id="pw-password" name="password" type="password" autocomplete="current-password" required placeholder="••••••••" minlength="1"/>
              </div>
              <button type="submit" class="btn btn-copper" data-testid="sign-in-password">Sign in</button>
            </form>
            <button type="button" class="ghost" data-go="forgot">Forgot password?</button>
            <button type="button" class="ghost" data-go="default">← Back</button>
          </div>

          <!-- SENT -->
          <div class="panel ${is("sent")}" data-panel="sent" id="panel-sent">
            <h2>Check your email</h2>
            <p class="sub">Open the magic link to finish signing in.</p>
            <div class="notice" role="status">
              <span class="notice-dot" aria-hidden="true"></span>
              <div>
                <p class="notice-title">Magic link sent</p>
                <p class="notice-body">Check your inbox. The link expires in 15 minutes.</p>
              </div>
            </div>
            <a class="btn btn-copper" href="mailto:" data-testid="open-email-app">Open email app</a>
            <button type="button" class="ghost" data-go="magic">Resend magic link</button>
            <button type="button" class="ghost" data-go="default">← Back</button>
          </div>

          <!-- FORGOT -->
          <div class="panel ${is("forgot")}" data-panel="forgot" id="panel-forgot">
            <h2>Forgot password?</h2>
            <p class="sub">We will email a reset link for your Client Portal account.</p>
            <form method="post" action="/auth/sign-in/forgot" accept-charset="utf-8">
              ${csrfField}
              ${returnField}
              <div class="field">
                <label for="forgot-email">Email</label>
                <input id="forgot-email" name="email" type="email" autocomplete="email" required placeholder="you@email.com"/>
              </div>
              <button type="submit" class="btn btn-copper" data-testid="send-reset">Send reset link</button>
            </form>
            <button type="button" class="ghost" data-go="password">← Back</button>
          </div>

          <!-- EXPIRED -->
          <div class="panel ${is("expired")}" data-panel="expired" id="panel-expired">
            <h2>Magic link expired</h2>
            <p class="sub">This link expired or was already used.</p>
            ${expiredError}
            <form method="post" action="/auth/sign-in/magic" accept-charset="utf-8">
              ${csrfField}
              ${returnField}
              <div class="field">
                <label for="expired-email">Email</label>
                <input id="expired-email" name="email" type="email" autocomplete="email" required placeholder="you@email.com"/>
              </div>
              <button type="submit" class="btn btn-copper">Send magic link</button>
            </form>
            <button type="button" class="ghost" data-go="default">← Back</button>
          </div>
        </section>
      </div>
    </div>
  </div>
  <script>
    (function () {
      function show(name) {
        document.querySelectorAll("[data-panel]").forEach(function (el) {
          el.classList.toggle("active", el.getAttribute("data-panel") === name);
        });
        var url = new URL(window.location.href);
        if (name === "default") {
          url.searchParams.delete("view");
          url.searchParams.delete("error");
        } else {
          url.searchParams.set("view", name);
          if (name !== "password") url.searchParams.delete("error");
        }
        window.history.replaceState({}, "", url.toString());
      }
      document.querySelectorAll("[data-go]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          show(btn.getAttribute("data-go"));
        });
      });
    })();
  </script>
</body>
</html>`;

  const headers = new Headers({
    "content-type": "text/html; charset=utf-8",
    "cache-control": "private, no-store",
  });
  applyAuthPageSecurityHeaders(headers);
  if (csrf) headers.append("set-cookie", buildCsrfSetCookie(csrf));

  return new Response(body, { status: 200, headers });
}

function escapeHtmlAttr(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}
