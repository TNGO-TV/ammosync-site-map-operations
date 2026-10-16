/**
 * Styled auth error pages — Figma "Sign-in · Error states" section 103:2
 * (file bVqvNlazATZxZRQiWl0N4f). Presentation only.
 *
 * Frames: 103:3 / 103:38 too many attempts, 103:73 / 103:108 something went
 * wrong, 103:143 / 103:178 link expired (rendered by /auth/sign-in?view=expired).
 * The frames' support link is left out until there is a destination.
 */

import { applyAuthPageSecurityHeaders } from "./security-headers.ts";
import { escapeHtml, LOGO_PLACEHOLDER_HTML, signInDocument } from "./sign-in-theme.ts";

export const RATE_LIMIT_COPY = {
  title: "Too many attempts",
  subtitle: "For your security, we’ve paused sign-in for a moment.",
  primary: "Back to sign in",
} as const;

export const SERVER_ERROR_COPY = {
  title: "Something went wrong",
  subtitle: "That’s on us, not you.",
  alert: "We couldn’t finish signing you in. Please try again in a moment.",
  primary: "Try again",
  secondary: "Back to sign in",
} as const;

export const FORM_EXPIRED_COPY = {
  title: "Something went wrong",
  subtitle: "The sign-in form expired.",
  alert: "Sign-in form expired. Refresh and try again.",
  primary: "Try again",
  secondary: "Back to sign in",
} as const;

export const NOT_FOUND_COPY = {
  title: "Page not found",
  subtitle: "That page isn’t available.",
  alert: "We couldn’t find that page. Check the address and try again.",
  primary: "Back home",
  secondary: "Back to sign in",
} as const;

export const LINK_EXPIRED_COPY = {
  title: "This link has expired",
  subtitle: "Sign-in links work once and only for a short time.",
  alert: "This link is no longer valid. Enter your email and we’ll send you a new one.",
  emailLabel: "Email",
  emailPlaceholder: "name@company.com",
  primary: "Send a new link",
  secondary: "Back to sign in",
  foot: "New to the Client Portal?",
  createAccount: "Create account",
} as const;

/** Browser navigations and native form posts get the styled page. JSON callers do not. */
export function wantsStyledAuthError(request: Request): boolean {
  const accept = (request.headers.get("accept") || "").toLowerCase();
  if (accept.includes("text/html")) return true;
  const contentType = (request.headers.get("content-type") || "").toLowerCase();
  return (
    contentType.includes("application/x-www-form-urlencoded") ||
    contentType.includes("multipart/form-data")
  );
}

/** Frame 10, hosted on the existing sign-in page at ?view=expired. */
export function linkExpiredSection(input: {
  csrfFieldHtml: string;
  returnFieldHtml: string;
  backHref: string;
  hidden: boolean;
}): string {
  const hidden = input.hidden ? " hidden" : "";
  return `
      <section data-screen="expired" data-testid="link-expired-screen"${hidden}>
        <div class="column">
          ${LOGO_PLACEHOLDER_HTML}
          <h1>${escapeHtml(LINK_EXPIRED_COPY.title)}</h1>
          <p class="sub">${escapeHtml(LINK_EXPIRED_COPY.subtitle)}</p>
          <div class="body">
            <div class="alert" role="alert" data-testid="link-expired">${escapeHtml(LINK_EXPIRED_COPY.alert)}</div>
            <div style="height:20px"></div>
            <form method="post" action="/auth/sign-in/magic" accept-charset="utf-8" id="expired-form" data-purpose="magic" data-testid="expired-form">
              ${input.csrfFieldHtml}
              ${input.returnFieldHtml}
              <div class="field">
                <label for="expired-email">${escapeHtml(LINK_EXPIRED_COPY.emailLabel)}</label>
                <div class="input">
                  <input id="expired-email" name="email" type="email" autocomplete="username" inputmode="email" placeholder="${escapeHtml(LINK_EXPIRED_COPY.emailPlaceholder)}" required/>
                </div>
              </div>
              <div style="height:16px"></div>
              <button type="submit" class="btn btn-primary" data-testid="send-new-link">${escapeHtml(LINK_EXPIRED_COPY.primary)}</button>
            </form>
            <div style="height:12px"></div>
            <a class="btn btn-outline" href="${escapeHtml(input.backHref)}" data-testid="expired-back">${escapeHtml(LINK_EXPIRED_COPY.secondary)}</a>
            <p class="foot"><span>${escapeHtml(LINK_EXPIRED_COPY.foot)}</span><a class="link" href="/join" data-testid="expired-create-account">${escapeHtml(LINK_EXPIRED_COPY.createAccount)}</a></p>
          </div>
        </div>
      </section>`;
}

export function authSignInHref(returnTo = "/"): string {
  return `/auth/sign-in?return_to=${encodeURIComponent(returnTo)}`;
}

/**
 * Human wait taken from the limiter window / Retry-After value.
 * Under a minute stays in seconds. A minute or more rounds up to whole minutes
 * so the sentence never asks someone to return before the window opens.
 */
export function formatRetryWait(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return "a moment";
  const whole = Math.ceil(seconds);
  if (whole < 60) return whole === 1 ? "1 second" : `${whole} seconds`;
  const minutes = Math.ceil(whole / 60);
  return minutes === 1 ? "1 minute" : `${minutes} minutes`;
}

export function rateLimitAlert(seconds: number | undefined): string {
  const wait = seconds == null ? "a moment" : formatRetryWait(seconds);
  return `Please wait about ${wait}, then try again. Your account is safe.`;
}

function retryAfterHeaderValue(seconds: number): string {
  return String(Math.max(1, Math.ceil(seconds)));
}

function buttonLink(className: string, href: string, label: string, testId: string): string {
  return `<a class="${className}" href="${escapeHtml(href)}" data-testid="${testId}">${escapeHtml(label)}</a>`;
}

function alertBlock(text: string): string {
  return `<div class="alert" role="alert" data-testid="auth-error-alert">${escapeHtml(text)}</div><div style="height:20px"></div>`;
}

function actionBlock(primary: string, secondary?: string): string {
  if (!secondary) return primary;
  return `${primary}<div style="height:12px"></div>${secondary}`;
}

function errorDocument(heading: string, subtitle: string, body: string, testId: string): string {
  return signInDocument({
    title: `${heading} · Client Portal`,
    inner: `
      ${LOGO_PLACEHOLDER_HTML}
      <h1 data-testid="${testId}">${escapeHtml(heading)}</h1>
      <p class="sub">${escapeHtml(subtitle)}</p>
      <div class="body">
        ${body}
      </div>`,
  });
}

export function rateLimitErrorDocument(retryAfterSeconds: number | undefined, signInHref: string): string {
  const primary = buttonLink("btn btn-primary", signInHref, RATE_LIMIT_COPY.primary, "auth-error-primary");
  return errorDocument(
    RATE_LIMIT_COPY.title,
    RATE_LIMIT_COPY.subtitle,
    `${alertBlock(rateLimitAlert(retryAfterSeconds))}${primary}`,
    "auth-error-rate-limit",
  );
}

export function serverErrorDocument(
  signInHref: string,
  alert: string = SERVER_ERROR_COPY.alert,
  subtitle: string = SERVER_ERROR_COPY.subtitle,
): string {
  const primary = buttonLink("btn btn-primary", signInHref, SERVER_ERROR_COPY.primary, "auth-error-primary");
  const secondary = buttonLink("btn btn-outline", signInHref, SERVER_ERROR_COPY.secondary, "auth-error-secondary");
  return errorDocument(
    SERVER_ERROR_COPY.title,
    subtitle,
    `${alertBlock(alert)}${actionBlock(primary, secondary)}`,
    "auth-error-server",
  );
}

export function formExpiredErrorDocument(signInHref: string, alert: string = FORM_EXPIRED_COPY.alert): string {
  const primary = buttonLink("btn btn-primary", signInHref, FORM_EXPIRED_COPY.primary, "auth-error-primary");
  const secondary = buttonLink("btn btn-outline", signInHref, FORM_EXPIRED_COPY.secondary, "auth-error-secondary");
  return errorDocument(
    FORM_EXPIRED_COPY.title,
    FORM_EXPIRED_COPY.subtitle,
    `${alertBlock(alert)}${actionBlock(primary, secondary)}`,
    "auth-error-form-expired",
  );
}

export type AuthErrorBody = {
  status: number;
  code: string;
  message: string;
  retryAfterSeconds?: number;
  headers?: Headers;
  signInHref?: string;
};

function applyRetryAfter(headers: Headers, seconds: number | undefined): void {
  if (seconds == null || !Number.isFinite(seconds) || seconds <= 0) return;
  if (!headers.has("retry-after")) headers.set("retry-after", retryAfterHeaderValue(seconds));
}

/**
 * HTML for browsers and form posts. JSON (same status, code, and message) otherwise.
 * Does not change the status code. Sets Retry-After when a wait is known.
 */
export function authErrorResponse(request: Request, input: AuthErrorBody): Response {
  const headers = input.headers ?? new Headers();
  if (!headers.has("cache-control")) headers.set("cache-control", "private, no-store");
  const signInHref = input.signInHref || "/auth/sign-in";
  const rateLimited = input.status === 429 || input.code === "AUTH_RATE_LIMITED";
  if (rateLimited) applyRetryAfter(headers, input.retryAfterSeconds);

  if (!wantsStyledAuthError(request)) {
    return Response.json({ code: input.code, message: input.message }, { status: input.status, headers });
  }

  applyAuthPageSecurityHeaders(headers);
  headers.set("content-type", "text/html; charset=utf-8");
  let html: string;
  if (rateLimited) {
    html = rateLimitErrorDocument(input.retryAfterSeconds, signInHref);
  } else if (input.code === "AUTH_CSRF" || input.status === 403) {
    html = formExpiredErrorDocument(signInHref, input.message || FORM_EXPIRED_COPY.alert);
  } else if (input.status >= 500) {
    html = serverErrorDocument(signInHref);
  } else {
    html = serverErrorDocument(signInHref, input.message, "We couldn’t finish that request.");
  }
  return new Response(html, { status: input.status, headers });
}
