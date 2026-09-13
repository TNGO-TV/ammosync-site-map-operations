const SIGN_IN_PATH = "/auth/sign-in";
const SIGN_IN_GOOGLE_PATH = "/auth/sign-in/google";
const SIGN_OUT_PATH = "/auth/sign-out";
const CALLBACK_PATH = "/auth/callback";
const JOIN_PATH = "/join";

export function ownerSignInPath(returnTo: string): string {
  const safeReturnTo = safeRelativeReturnPath(returnTo);
  return `${SIGN_IN_PATH}?return_to=${encodeURIComponent(safeReturnTo)}`;
}

/** Ops Web M37: CTA that starts Google OAuth (preserves return_to). */
export function ownerGoogleSignInPath(returnTo: string): string {
  const safeReturnTo = safeRelativeReturnPath(returnTo);
  return `${SIGN_IN_GOOGLE_PATH}?return_to=${encodeURIComponent(safeReturnTo)}`;
}

export function ownerSignOutPath(returnTo = "/"): string {
  const safeReturnTo = safeRelativeReturnPath(returnTo);
  return `${SIGN_OUT_PATH}?return_to=${encodeURIComponent(safeReturnTo)}`;
}

export function audienceJoinPath(
  audience: "CONSUMER" | "DEALER",
  returnTo: string,
): string {
  const safeReturnTo = safeRelativeReturnPath(returnTo);
  const params = new URLSearchParams({
    audience,
    return_to: safeReturnTo,
  });
  return `${JOIN_PATH}?${params.toString()}`;
}

export function safeRelativeReturnPath(value: string): string {
  if (!value.startsWith("/") || value.startsWith("//")) return "/";
  let url: URL;
  try {
    url = new URL(value, "https://app.local");
  } catch {
    return "/";
  }
  if (url.origin !== "https://app.local") return "/";
  if (isReservedOwnerAuthPath(url.pathname)) return "/";
  return `${url.pathname}${url.search}${url.hash}`;
}

function isReservedOwnerAuthPath(pathname: string): boolean {
  // Keep /join allowed as return_to so sign-in can resume the membership flow.
  return (
    pathname === SIGN_IN_PATH
    || pathname === SIGN_IN_GOOGLE_PATH
    || pathname === SIGN_OUT_PATH
    || pathname === CALLBACK_PATH
    || pathname.startsWith("/auth/")
  );
}
