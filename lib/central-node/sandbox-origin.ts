import { ReviewHttpError } from "../review-error.ts";

export function requireSandboxReturnOrigin(origin: string, requestUrl: string): string {
  let expected: string;
  try {
    expected = new URL(requestUrl).origin;
  } catch {
    throw new ReviewHttpError(400, "INVALID_ORIGIN", "Checkout return URL is missing.");
  }
  if (origin !== expected) {
    throw new ReviewHttpError(400, "INVALID_ORIGIN", "Checkout return URL is missing.");
  }
  let parsed: URL;
  try {
    parsed = new URL(origin);
  } catch {
    throw new ReviewHttpError(400, "INVALID_ORIGIN", "Checkout return URL is missing.");
  }
  const local = parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1";
  if (parsed.protocol === "https:") return origin;
  if (parsed.protocol === "http:" && local) return origin;
  throw new ReviewHttpError(400, "INVALID_ORIGIN", "Checkout return URL is missing.");
}
