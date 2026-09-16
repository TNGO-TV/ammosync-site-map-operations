export function isCacheableStaticPath(pathname: string): boolean {
  if (pathname.startsWith("/_next/static/")) return true;
  if (pathname.startsWith("/_vinext/static")) return true;
  return /\.(?:js|css|woff2|woff|png|jpg|jpeg|svg|ico|webp|map)$/i.test(pathname);
}

export function isCacheablePublicPage(request: Request): boolean {
  if (request.method !== "GET" && request.method !== "HEAD") return false;
  const cookie = request.headers.get("cookie");
  if (cookie && cookie.trim().length > 0) return false;
  const pathname = new URL(request.url).pathname;
  if (pathname.startsWith("/api/")) return false;
  if (pathname.startsWith("/app")) return false;
  if (pathname.startsWith("/dealer")) return false;
  if (pathname.startsWith("/operations")) return false;
  if (pathname.startsWith("/_")) return false;
  return true;
}

export function withCacheControl(response: Response, value: string): Response {
  const headers = new Headers(response.headers);
  headers.set("cache-control", value);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
