import { maybeProxyTervoryRequest } from "@/lib/tervory/site-runtime";
import { getD1 } from "@/db";
import { getTervoryObjectStore } from "@/lib/tervory/evidence-store";
import { requireTervoryOwner, tervoryError, TervoryHttpError } from "@/lib/tervory/http";
import { readTervorySourceObject } from "@/lib/tervory/source-service";

export async function GET(
  request: Request,
  context: { params: Promise<{ sourceFileId: string }> },
) {
  const requestId = crypto.randomUUID();
  try {
    const proxied = await maybeProxyTervoryRequest(request);
    if (proxied) return proxied;
    await requireTervoryOwner();
    const { sourceFileId } = await context.params;
    if (!/^[a-zA-Z0-9:_-]{8,180}$/u.test(sourceFileId)) {
      throw new TervoryHttpError(400, "TERVORY_SOURCE_ID_INVALID", "The source identifier is invalid.");
    }
    const { source, buffer } = await readTervorySourceObject(getD1(), getTervoryObjectStore(), sourceFileId);
    return new Response(buffer, {
      headers: {
        "cache-control": "private, no-store",
        "content-disposition": `attachment; filename="${source.originalFilename}"`,
        "content-length": String(source.byteSize),
        "content-type": source.mediaType,
        etag: `"${source.sha256}"`,
        "x-content-type-options": "nosniff",
        "x-request-id": requestId,
      },
    });
  } catch (error) {
    return tervoryError(error, requestId);
  }
}
