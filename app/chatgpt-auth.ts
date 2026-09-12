import { redirect } from "next/navigation";

/**
 * ChatGPT Sites + OAI dual-read auth — RETIRED (Ops Web M36).
 * Owner gates use Google OAuth via lib/owner-user.ts only.
 * This module remains as a thin compatibility stub so accidental imports
 * fail closed rather than reading oai-* headers as a live path.
 */

export type ChatGPTUser = {
  userId: string;
  displayName: string;
  email: string;
  fullName: string | null;
};

export type ReviewUser = ChatGPTUser & {
  accessMode: "AUTHENTICATED";
};

const OWNER_SIGN_IN_PATH = "/auth/sign-in";

/** Always null — ChatGPT Sites dual-read retired. Prefer getOwnerUser(). */
export async function getChatGPTUser(): Promise<ChatGPTUser | null> {
  return null;
}

/** Always null — retired soak diagnostic. Prefer getOwnerUser(). */
export async function getReviewUser(): Promise<ReviewUser | null> {
  return null;
}

/**
 * Compatibility wrapper. Redirects to Google owner sign-in.
 * Prefer requireOwnerUser() from lib/owner-user.ts.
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
  redirect(ownerSignInPath(returnTo) || OWNER_SIGN_IN_PATH);
}

/** @deprecated Sites Dispatch path — retained for path-safety tests only. */
export function chatGPTSignInPath(returnTo: string): string {
  const safeReturnTo = safeRelativeReturnPath(returnTo);
  return `/signin-with-chatgpt?return_to=${encodeURIComponent(safeReturnTo)}`;
}

/** @deprecated Sites Dispatch path — retained for path-safety tests only. */
export function chatGPTSignOutPath(returnTo = "/"): string {
  const safeReturnTo = safeRelativeReturnPath(returnTo);
  return `/signout-with-chatgpt?return_to=${encodeURIComponent(safeReturnTo)}`;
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
  if (
    url.pathname === "/signin-with-chatgpt" ||
    url.pathname === "/signout-with-chatgpt" ||
    url.pathname === "/callback" ||
    url.pathname === OWNER_SIGN_IN_PATH ||
    url.pathname.startsWith("/auth/")
  ) {
    return "/";
  }

  return `${url.pathname}${url.search}${url.hash}`;
}
