/** Clickjacking defenses for auth HTML responses (sign-in / magic confirm). */
export function authPageSecurityHeaders(extra?: HeadersInit): Headers {
  const headers = new Headers(extra);
  headers.set("X-Frame-Options", "DENY");
  headers.set("Content-Security-Policy", "frame-ancestors 'none'");
  if (!headers.has("cache-control")) {
    headers.set("cache-control", "private, no-store");
  }
  return headers;
}

export function applyAuthPageSecurityHeaders(headers: Headers): void {
  headers.set("X-Frame-Options", "DENY");
  headers.set("Content-Security-Policy", "frame-ancestors 'none'");
}
