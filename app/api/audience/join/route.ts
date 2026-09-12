import { completeAudienceJoin, parseAudienceParam } from "@/lib/audience-access";
import { audienceJoinPath, ownerSignInPath } from "@/lib/owner-auth-paths";
import { ReviewHttpError } from "@/lib/review-error";

export const dynamic = "force-dynamic";

function redirectTo(location: string): Response {
  return new Response(null, {
    status: 303,
    headers: {
      location,
      "cache-control": "private, no-store",
    },
  });
}

export async function POST(request: Request): Promise<Response> {
  try {
    const contentType = request.headers.get("content-type") ?? "";
    let audienceRaw: unknown;
    let returnToRaw: unknown;

    if (contentType.includes("application/json")) {
      const body = await request.json() as Record<string, unknown>;
      audienceRaw = body.audience;
      returnToRaw = body.return_to ?? body.returnTo;
    } else {
      const form = await request.formData();
      audienceRaw = form.get("audience");
      returnToRaw = form.get("return_to");
    }

    const audience = parseAudienceParam(audienceRaw);
    if (!audience) {
      return Response.json(
        { code: "AUDIENCE_REQUIRED", message: "Choose CONSUMER or DEALER membership." },
        { status: 400, headers: { "cache-control": "private, no-store" } },
      );
    }

    const returnTo = typeof returnToRaw === "string" ? returnToRaw : (
      audience === "DEALER" ? "/dealer" : "/app"
    );

    try {
      const result = await completeAudienceJoin({ audience, returnTo });
      return redirectTo(result.returnTo);
    } catch (error) {
      if (error instanceof ReviewHttpError && error.status === 401) {
        return redirectTo(ownerSignInPath(audienceJoinPath(audience, returnTo)));
      }
      throw error;
    }
  } catch (error) {
    if (error instanceof ReviewHttpError) {
      return Response.json(
        { code: error.code, message: error.message },
        { status: error.status, headers: { "cache-control": "private, no-store" } },
      );
    }
    throw error;
  }
}
