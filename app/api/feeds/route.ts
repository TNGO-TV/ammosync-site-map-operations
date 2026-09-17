import { getOwnerUser } from "@/lib/owner-user";
import { FEED_CHANNELS, listAllFeeds, listPublishedFeeds, upsertFeed, type FeedChannel, type FeedStatus } from "@/lib/feeds";
import {
  assertOnlyKeys,
  errorResponse,
  jsonResponse,
  readJsonObject,
  requireSameOriginJson,
  ReviewHttpError,
} from "@/lib/review";

export const dynamic = "force-dynamic";

function asChannel(value: string | null): FeedChannel {
  if (value && (FEED_CHANNELS as readonly string[]).includes(value)) return value as FeedChannel;
  return "NEWS";
}

export async function GET(request: Request) {
  const requestId = crypto.randomUUID();
  try {
    const url = new URL(request.url);
    const channel = asChannel(url.searchParams.get("channel"));
    const owner = await getOwnerUser();
    const items = owner && url.searchParams.get("all") === "1"
      ? await listAllFeeds(channel)
      : await listPublishedFeeds(channel);
    return jsonResponse({ items, channel }, { headers: { "x-request-id": requestId } });
  } catch (error) {
    return errorResponse(error, requestId);
  }
}

export async function POST(request: Request) {
  const requestId = crypto.randomUUID();
  try {
    requireSameOriginJson(request);
    const owner = await getOwnerUser();
    if (!owner) throw new ReviewHttpError(403, "OWNER_REQUIRED", "Only the owner publishes the feed.");
    const payload = await readJsonObject(request);
    assertOnlyKeys(payload, ["slug", "channel", "tag", "title", "dek", "body", "source", "status", "publishedAt"]);
    if (typeof payload.slug !== "string" || typeof payload.title !== "string" || typeof payload.dek !== "string" || typeof payload.tag !== "string") {
      throw new ReviewHttpError(400, "INVALID_REQUEST", "slug, tag, title, and dek are required.");
    }
    const body = Array.isArray(payload.body) ? payload.body.map((part) => String(part)) : [String(payload.body ?? "")];
    const item = await upsertFeed({
      slug: payload.slug,
      channel: typeof payload.channel === "string" ? asChannel(payload.channel) : "NEWS",
      tag: payload.tag,
      title: payload.title,
      dek: payload.dek,
      body,
      source: payload.source === "TERVORY" ? "TERVORY" : "AMMOSYNC",
      status: (payload.status === "PUBLISHED" || payload.status === "HELD" || payload.status === "DRAFT" ? payload.status : "DRAFT") as FeedStatus,
      publishedAt: typeof payload.publishedAt === "string" ? payload.publishedAt : undefined,
    });
    return jsonResponse({ item }, { headers: { "x-request-id": requestId } });
  } catch (error) {
    return errorResponse(error, requestId);
  }
}
