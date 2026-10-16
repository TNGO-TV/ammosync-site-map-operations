import { consumeMagicLink } from "@/lib/auth/magic-link";
import { getServerEnvironment } from "@/lib/integrations/server-environment";
import { safeRelativeReturnPath } from "@/lib/owner-auth-paths";

export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const token = url.searchParams.get("token") ?? "";
  const returnTo = safeRelativeReturnPath(url.searchParams.get("return_to") ?? "/");
  const result = await consumeMagicLink({
    environment: getServerEnvironment(),
    token,
    returnTo,
    purpose: "magic_link",
  });
  if (!result.ok) {
    const params = new URLSearchParams({
      view: "expired",
      error: "expired",
      return_to: returnTo,
    });
    return new Response(null, {
      status: 303,
      headers: {
        location: `/auth/sign-in?${params}`,
        "cache-control": "private, no-store",
      },
    });
  }
  return new Response(null, {
    status: 303,
    headers: {
      location: result.returnTo,
      "set-cookie": result.setCookie,
      "cache-control": "private, no-store",
    },
  });
}
