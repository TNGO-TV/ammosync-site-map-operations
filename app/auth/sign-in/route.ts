import { safeRelativeReturnPath } from "@/lib/owner-auth-paths";
import { mintCsrfToken, buildCsrfSetCookie } from "@/lib/auth/csrf";
import { applyAuthPageSecurityHeaders } from "@/lib/auth/security-headers";
import { linkExpiredSection } from "@/lib/auth/error-pages";
import {
  escapeHtml,
  LOGO_PLACEHOLDER_HTML,
  MAIL_ICON_HTML,
  signInDocument,
  SPINNER_HTML,
} from "@/lib/auth/sign-in-theme";
import { getServerEnvironment } from "@/lib/integrations/server-environment";

export const dynamic = "force-dynamic";

/**
 * Client Portal sign-in — Figma "Sign-in v3" section 99:2 (approved).
 * Email first: step 1 (email + Continue with email, or Continue with Google),
 * step 2 (password, Forgot password?, Email me a sign-in link instead),
 * then "Check your email" after a link is requested.
 *
 * Presentation only. Every form posts to the existing endpoints, which keep
 * their CSRF, rate-limit, owner-refusal and session behaviour unchanged:
 *   POST /auth/sign-in/password · /auth/sign-in/magic · /auth/sign-in/forgot
 *   GET  /auth/sign-in/google
 * Server-driven states via ?view= password | sent | magic | forgot | expired
 * and ?error= google | password | expired | email_config.
 * ?view=expired (frame 10) is the link-expired screen on this same page.
 * The live logo slot is a neutral placeholder (no logo copy).
 */
export async function GET(request: Request): Promise<Response> {
  const environment = getServerEnvironment();
  const url = new URL(request.url);
  const returnTo = safeRelativeReturnPath(url.searchParams.get("return_to") ?? "/");
  const view = (url.searchParams.get("view") ?? "").toLowerCase();
  const error = (url.searchParams.get("error") ?? "").toLowerCase();
  const googleHref = `/auth/sign-in/google?return_to=${encodeURIComponent(returnTo)}`;
  const csrf = await mintCsrfToken(environment);
  const csrfField = csrf ? `<input type="hidden" name="csrf" value="${escapeHtml(csrf)}"/>` : "";
  const returnField = `<input type="hidden" name="return_to" value="${escapeHtml(returnTo)}"/>`;
  const hidden = `${csrfField}${returnField}<input type="hidden" name="email" value="" data-email-field/>`;

  // Which screen the server shows first. The client script may fall back to
  // step 1 when step 2 or "sent" has no remembered email.
  let screen: "email" | "password" | "sent" | "expired" = "email";
  if (error === "password" || view === "password") screen = "password";
  else if (view === "sent") screen = "sent";
  else if (view === "expired" || error === "expired") screen = "expired";

  const step1Alert =
    error === "google"
      ? `<div class="alert" role="alert" data-testid="google-sign-in-failed">We couldn’t sign you in with Google. Try again, or continue with email.</div>`
      : error === "email_config"
        ? `<div class="alert" role="alert" data-testid="email-config">Sign-in links can’t be emailed right now. Use your password or Google.</div>`
        : "";
  const passwordError = error === "password";

  const show = (name: typeof screen) => (screen === name ? "" : " hidden");
  const backToSignIn = `/auth/sign-in?return_to=${encodeURIComponent(returnTo)}`;

  const inner = `
      <section data-screen="email" data-testid="step-email"${show("email")}>
        <div class="column">
          ${LOGO_PLACEHOLDER_HTML}
          <h1 id="sign-in-title">Sign in to AmmoSync</h1>
          <p class="sub">Welcome back to the Client Portal.</p>
          <div class="body">
            ${step1Alert ? `${step1Alert}<div style="height:20px"></div>` : ""}
            <form id="email-form" novalidate data-testid="email-form">
              <div class="field">
                <label for="email">Email</label>
                <div class="input" id="email-box">
                  <input id="email" name="email" type="email" autocomplete="username" inputmode="email" placeholder="name@company.com" required aria-describedby="email-error"/>
                </div>
                <p class="field-error" id="email-error" hidden>Enter a valid email address, like name@company.com.</p>
              </div>
              <div style="height:16px"></div>
              <button type="submit" class="btn btn-primary" id="email-continue" data-testid="continue-with-email">
                <span class="spin-slot" hidden>${SPINNER_HTML}</span><span class="btn-label">Continue with email</span>
              </button>
            </form>
            <div class="divider"><span>or</span></div>
            <a class="btn btn-outline" id="google-btn" href="${escapeHtml(googleHref)}" data-testid="continue-with-google"><span class="g" aria-hidden="true">G</span><span>Continue with Google</span></a>
            <p class="foot"><span>New to the Client Portal?</span><a class="link" href="/join" data-testid="create-account">Create account</a></p>
          </div>
        </div>
      </section>

      ${linkExpiredSection({
        csrfFieldHtml: csrfField,
        returnFieldHtml: returnField,
        backHref: backToSignIn,
        hidden: screen !== "expired",
      })}

      <section data-screen="password" data-testid="step-password"${show("password")}>
        <div class="column">
          ${LOGO_PLACEHOLDER_HTML}
          <h1>Enter your password</h1>
          <p class="sub">Signing in to the Client Portal as</p>
          <div class="body">
            <div class="identity">
              <span class="who" data-email-text data-testid="signing-in-as"></span>
              <button type="button" class="link" data-go="email" data-testid="change-email">Change</button>
            </div>
            <div style="height:20px"></div>
            ${passwordError ? `<div class="alert" role="alert" data-testid="wrong-password">That password doesn’t match. Try again, or use a sign-in link.</div><div style="height:16px"></div>` : ""}
            <form method="post" action="/auth/sign-in/password" accept-charset="utf-8" id="password-form" data-testid="password-form">
              ${hidden}
              <div class="field">
                <label for="password">Password</label>
                <div class="input${passwordError ? " invalid" : ""}">
                  <input id="password" name="password" type="password" autocomplete="current-password" required minlength="1"${passwordError ? ' aria-invalid="true" aria-describedby="password-error"' : ""}/>
                  <button type="button" class="reveal" id="reveal" aria-controls="password" aria-pressed="false">Show</button>
                </div>
                ${passwordError ? `<p class="field-error" id="password-error">Incorrect password.</p>` : ""}
              </div>
              <div class="row-end"><button type="submit" form="forgot-form" class="link" data-testid="forgot-password">Forgot password?</button></div>
              <div style="height:16px"></div>
              <button type="submit" class="btn btn-primary" data-testid="sign-in-password">
                <span class="spin-slot" hidden>${SPINNER_HTML}</span><span class="btn-label">Continue</span>
              </button>
            </form>
            <form method="post" action="/auth/sign-in/forgot" accept-charset="utf-8" id="forgot-form" data-purpose="reset" hidden>${hidden}</form>
            <div class="divider"><span>or</span></div>
            <form method="post" action="/auth/sign-in/magic" accept-charset="utf-8" data-purpose="magic" data-testid="magic-form">
              ${hidden}
              <button type="submit" class="btn btn-outline" data-testid="send-magic">Email me a sign-in link instead</button>
            </form>
          </div>
        </div>
      </section>

      <section data-screen="sent" data-testid="magic-link-sent"${show("sent")}>
        <div class="column">
          ${MAIL_ICON_HTML}
          <h1>Check your email</h1>
          <p class="sub" data-sent-copy>We sent a sign-in link to <span data-email-text></span>. It expires in 15 minutes.</p>
          <div class="body">
            <form method="post" action="/auth/sign-in/magic" accept-charset="utf-8" id="resend-form" data-purpose="magic">
              ${hidden}
              <button type="submit" class="btn btn-outline" data-testid="resend-link">Resend link</button>
            </form>
            <p class="foot" style="margin-top:24px"><span>Wrong email?</span><button type="button" class="link" data-go="email" data-testid="use-different-email">Use a different email</button></p>
          </div>
        </div>
      </section>`;

  const script = `<script>
(function () {
  var KEY = "ammosync.signin";
  var EMAIL_RE = /^[^\\s@]+@[^\\s@]+\\.[^\\s@]{2,}$/;
  function load() { try { return JSON.parse(sessionStorage.getItem(KEY) || "{}"); } catch (e) { return {}; } }
  function save(s) { try { sessionStorage.setItem(KEY, JSON.stringify(s)); } catch (e) {} }
  var state = load();
  var screens = document.querySelectorAll("[data-screen]");
  function setEmail(email) {
    document.querySelectorAll("[data-email-field]").forEach(function (el) { el.value = email; });
    document.querySelectorAll("[data-email-text]").forEach(function (el) { el.textContent = email; });
  }
  function show(name) {
    screens.forEach(function (el) { el.hidden = el.getAttribute("data-screen") !== name; });
    var focus = name === "email" ? "email" : name === "password" ? "password" : name === "expired" ? "expired-email" : null;
    if (focus) { var f = document.getElementById(focus); if (f) f.focus({ preventScroll: true }); }
  }
  function busy(btn, label) {
    btn.setAttribute("aria-busy", "true");
    btn.querySelector(".spin-slot").hidden = false;
    if (label) btn.querySelector(".btn-label").textContent = label;
  }
  var emailInput = document.getElementById("email");
  var emailBox = document.getElementById("email-box");
  var emailError = document.getElementById("email-error");
  function setInvalid(on) {
    emailBox.classList.toggle("invalid", on);
    emailError.hidden = !on;
    if (on) emailInput.setAttribute("aria-invalid", "true"); else emailInput.removeAttribute("aria-invalid");
  }
  emailInput.addEventListener("input", function () { if (!emailError.hidden) setInvalid(false); });

  // Step 1 → step 2 happens in the browser; nothing is sent to the server
  // until a password or link request is submitted (no account lookup).
  document.getElementById("email-form").addEventListener("submit", function (event) {
    event.preventDefault();
    var email = emailInput.value.trim();
    if (!EMAIL_RE.test(email)) { setInvalid(true); emailInput.focus(); return; }
    setInvalid(false);
    var btn = document.getElementById("email-continue");
    var google = document.getElementById("google-btn");
    busy(btn, "Checking…");
    emailInput.readOnly = true;
    google.setAttribute("aria-disabled", "true");
    state = { email: email };
    save(state);
    setEmail(email);
    setTimeout(function () {
      btn.removeAttribute("aria-busy");
      btn.querySelector(".spin-slot").hidden = true;
      btn.querySelector(".btn-label").textContent = "Continue with email";
      emailInput.readOnly = false;
      google.removeAttribute("aria-disabled");
      show("password");
    }, 350);
  });

  document.getElementById("password-form").addEventListener("submit", function (event) {
    var btn = event.currentTarget.querySelector(".btn-primary");
    if (btn) busy(btn, "Signing in…");
  });
  document.querySelectorAll("form[data-purpose]").forEach(function (form) {
    form.addEventListener("submit", function () {
      var typed = form.querySelector("input[type='email']");
      if (typed && typed.value.trim()) state.email = typed.value.trim();
      state.purpose = form.getAttribute("data-purpose");
      save(state);
      if (state.email) setEmail(state.email);
    });
  });

  var reveal = document.getElementById("reveal");
  reveal.addEventListener("click", function () {
    var pw = document.getElementById("password");
    var showing = pw.type === "text";
    pw.type = showing ? "password" : "text";
    reveal.textContent = showing ? "Show" : "Hide";
    reveal.setAttribute("aria-pressed", showing ? "false" : "true");
  });

  document.querySelectorAll("[data-go]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      if (state.email) emailInput.value = state.email;
      show(btn.getAttribute("data-go"));
    });
  });

  var current = Array.prototype.filter.call(screens, function (el) { return !el.hidden; })[0];
  var currentName = current ? current.getAttribute("data-screen") : "email";
  if (state.email) {
    setEmail(state.email);
    emailInput.value = currentName === "email" ? state.email : emailInput.value;
    var expiredEmail = document.getElementById("expired-email");
    if (expiredEmail) expiredEmail.value = state.email;
  }
  if (currentName === "sent" && state.purpose === "reset") {
    var copy = document.querySelector("[data-sent-copy]");
    copy.textContent = "";
    copy.append("We sent a password reset link to ", state.email || "your email", ". It expires in 15 minutes.");
    document.getElementById("resend-form").setAttribute("action", "/auth/sign-in/forgot");
    document.getElementById("resend-form").setAttribute("data-purpose", "reset");
  }
  if (currentName === "expired") {
    var expiredFocus = document.getElementById("expired-email");
    if (expiredFocus) expiredFocus.focus({ preventScroll: true });
  }
  if (currentName !== "email" && currentName !== "expired" && !state.email) show("email");
  window.__ammosyncSignIn = { show: show, setInvalid: setInvalid, busy: busy };
})();
</script>`;

  const body = signInDocument({ title: "Sign in · Client Portal", inner, script });

  const headers = new Headers({
    "content-type": "text/html; charset=utf-8",
    "cache-control": "private, no-store",
  });
  applyAuthPageSecurityHeaders(headers);
  if (csrf) headers.append("set-cookie", buildCsrfSetCookie(csrf));

  return new Response(body, { status: 200, headers });
}
