import { OWNER_SESSION_COOKIE } from "@/lib/owner-google-session";

const PUBLIC_HTML_CACHE = "public, max-age=60, s-maxage=300, stale-while-revalidate=600";

export function hasOwnerSessionCookie(request: Request): boolean {
  const cookie = request.headers.get("cookie") ?? "";
  return cookie.includes(`${OWNER_SESSION_COOKIE}=`);
}

export function isCacheableStaticPath(pathname: string): boolean {
  if (pathname.startsWith("/_next/static/")) return true;
  if (pathname.startsWith("/_vinext/static")) return true;
  return /\.(?:js|css|woff2|woff|png|jpg|jpeg|svg|ico|webp|map)$/i.test(pathname);
}

export function isCacheablePublicPage(request: Request): boolean {
  if (request.method !== "GET" && request.method !== "HEAD") return false;
  const pathname = new URL(request.url).pathname;
  if (pathname.startsWith("/api/")) return false;
  if (pathname.startsWith("/app")) return false;
  if (pathname.startsWith("/dealer")) return false;
  if (pathname.startsWith("/operations")) return false;
  if (pathname.startsWith("/auth")) return false;
  if (pathname.startsWith("/_")) return false;
  return true;
}

export function publicHtmlCacheControl(): string {
  return PUBLIC_HTML_CACHE;
}

export function publicPageCacheKey(request: Request): Request {
  const url = new URL(request.url);
  return new Request(`${url.origin}${url.pathname}${url.search}`, {
    method: "GET",
    headers: { accept: request.headers.get("accept") ?? "text/html" },
  });
}

export function withCacheControl(response: Response, value: string): Response {
  const headers = new Headers(response.headers);
  headers.set("cache-control", value);
  headers.delete("set-cookie");
  headers.set("vary", "Accept-Encoding");
  headers.set("x-ammosync-cache", "public-shelf");
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
