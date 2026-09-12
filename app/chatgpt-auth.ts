import { headers } from "next/headers";
import { redirect } from "next/navigation";

export type ChatGPTUser = {
  userId: string;
  displayName: string;
  email: string;
  fullName: string | null;
};

export type ReviewUser = ChatGPTUser & {
  accessMode: "AUTHENTICATED";
};

const USER_ID_HEADER = "oai-authenticated-user-id";
const USER_EMAIL_HEADER = "oai-authenticated-user-email";
const USER_FULL_NAME_HEADER = "oai-authenticated-user-full-name";
const USER_FULL_NAME_ENCODING_HEADER =
  "oai-authenticated-user-full-name-encoding";
const PERCENT_ENCODED_UTF8 = "percent-encoded-utf-8";
const SIGN_IN_PATH = "/signin-with-chatgpt";
const SIGN_OUT_PATH = "/signout-with-chatgpt";
const CALLBACK_PATH = "/callback";
const OWNER_SIGN_IN_PATH = "/auth/sign-in";

/** Raw Sites Dispatch oai headers only (dual-read fallback source for OwnerUser). */
export async function getChatGPTUser(): Promise<ChatGPTUser | null> {
  const requestHeaders = await headers();
  const userId = requestHeaders.get(USER_ID_HEADER);
  const email = requestHeaders.get(USER_EMAIL_HEADER);
  if (!userId || !email) return null;

  const encodedFullName = requestHeaders.get(USER_FULL_NAME_HEADER);
  const fullName =
    encodedFullName &&
    requestHeaders.get(USER_FULL_NAME_ENCODING_HEADER) === PERCENT_ENCODED_UTF8
      ? safeDecodeURIComponent(encodedFullName)
      : null;

  return {
    userId,
    displayName: fullName ?? email,
    email,
    fullName,
  };
}

/** Prefer getOwnerUser(); this remains OAI-header-only for soak diagnostics. */
export async function getReviewUser(): Promise<ReviewUser | null> {
  const user = await getChatGPTUser();
  if (!user) return null;
  return { ...user, accessMode: "AUTHENTICATED" };
}

/**
 * Compatibility wrapper. Uses OwnerUser dual-read when available and redirects
 * to /auth/sign-in (not /signin-with-chatgpt). Prefer requireOwnerUser().
 */
export async function requireChatGPTUser(
  returnTo: string,
): Promise<ChatGPTUser> {
  const { getOwnerUser, ownerSignInPath } = await import("@/lib/owner-user");
  const user = await getOwnerUser();
  if (user) {
    return {
      userId: user.userId,
      displayName: user.displayName,
      email: user.email,
      fullName: user.fullName,
    };
  }
  redirect(ownerSignInPath(returnTo));
}

/** @deprecated Sites Dispatch path — retained for soak reference only. */
export function chatGPTSignInPath(returnTo: string): string {
  const safeReturnTo = safeRelativeReturnPath(returnTo);
  return `${SIGN_IN_PATH}?return_to=${encodeURIComponent(safeReturnTo)}`;
}

export function chatGPTSignOutPath(returnTo = "/"): string {
  const safeReturnTo = safeRelativeReturnPath(returnTo);
  return `${SIGN_OUT_PATH}?return_to=${encodeURIComponent(safeReturnTo)}`;
}

function safeRelativeReturnPath(value: string): string {
  if (!value.startsWith("/") || value.startsWith("//")) return "/";

  let url: URL;
  try {
    url = new URL(value, "https://app.local");
  } catch {
    return "/";
  }
  if (url.origin !== "https://app.local") return "/";
  if (isReservedAuthPath(url.pathname)) return "/";

  return `${url.pathname}${url.search}${url.hash}`;
}

function isReservedAuthPath(pathname: string): boolean {
  return (
    pathname === SIGN_IN_PATH ||
    pathname === SIGN_OUT_PATH ||
    pathname === CALLBACK_PATH ||
    pathname === OWNER_SIGN_IN_PATH ||
    pathname.startsWith("/auth/")
  );
}

function safeDecodeURIComponent(value: string): string | null {
  try {
    return decodeURIComponent(value);
  } catch {
    return null;
  }
}
