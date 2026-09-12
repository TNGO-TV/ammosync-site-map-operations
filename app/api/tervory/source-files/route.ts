import { maybeProxyTervoryRequest } from "@/lib/tervory/site-runtime";
import { getD1 } from "@/db";
import {
  isTervoryDatasetKind,
  isTervoryEnrichmentState,
  isTervorySourcePeriod,
  normalizeTervoryStateCode,
  requireOfficialAtfUrl,
  TERVORY_MAX_MULTIPART_BYTES,
} from "@/lib/tervory/contracts";
import { getTervoryObjectStore } from "@/lib/tervory/evidence-store";
import {
  requireTervoryMultipart,
  requireTervoryOwner,
  tervoryError,
  TervoryHttpError,
  tervoryJson,
} from "@/lib/tervory/http";
import { createTervorySourceFile } from "@/lib/tervory/source-service";
import { decodeTervorySourceUpload } from "@/lib/tervory/upload-transport";

export async function POST(request: Request) {
  const requestId = crypto.randomUUID();
  try {
    const proxied = await maybeProxyTervoryRequest(request);
    if (proxied) return proxied;
    requireTervoryMultipart(request, TERVORY_MAX_MULTIPART_BYTES);
    const owner = await requireTervoryOwner();
    const form = await request.formData();
    const file = form.get("file");
    const datasetKind = form.get("datasetKind");
    const sourcePeriod = form.get("sourcePeriod");
    const sourceUrlValue = form.get("sourceUrl");
    const stateCode = normalizeTervoryStateCode(form.get("stateCode"));
    if (!(file instanceof File)) {
      throw new TervoryHttpError(400, "TERVORY_SOURCE_FILE_REQUIRED", "Select an original ATF source file within the upload limit.");
    }
    if (!isTervoryDatasetKind(datasetKind)) {
      throw new TervoryHttpError(400, "TERVORY_DATASET_INVALID", "Select the national file or a state control file.");
    }
    if (!isTervorySourcePeriod(sourcePeriod)) {
      throw new TervoryHttpError(400, "TERVORY_SOURCE_PERIOD_INVALID", "The source month must use YYYY-MM.");
    }
    if (datasetKind === "ATF_FFL_COMPLETE" && stateCode) {
      throw new TervoryHttpError(400, "TERVORY_NATIONAL_SCOPE_INVALID", "The national source must not include a state scope.");
    }
    if (datasetKind === "ATF_FFL_STATE" && (!stateCode || !isTervoryEnrichmentState(stateCode))) {
      throw new TervoryHttpError(400, "TERVORY_STATE_OUT_OF_SCOPE", "Select Arizona, Nevada, Texas, Georgia, Florida, or California.");
    }
    let sourceUrl: string;
    try {
      sourceUrl = requireOfficialAtfUrl(sourceUrlValue);
    } catch (error) {
      throw new TervoryHttpError(400, "TERVORY_SOURCE_URL_INVALID", error instanceof Error ? error.message : "An official ATF source URL is required.");
    }
    const upload = await decodeTervorySourceUpload(form, file);
    const bytes = upload.bytes;
    let result: Awaited<ReturnType<typeof createTervorySourceFile>>;
    try {
      result = await createTervorySourceFile(
        getD1(),
        getTervoryObjectStore(),
        owner,
        {
          datasetKind,
          sourcePeriod,
          stateCode: datasetKind === "ATF_FFL_STATE" ? stateCode : null,
          sourceUrl,
          originalFilename: upload.originalFilename,
          mediaType: upload.mediaType,
        },
        bytes,
      );
    } finally {
      bytes.fill(0);
    }
    return tervoryJson(result, {
      status: result.disposition === "CREATED" ? 201 : 200,
      headers: { "x-request-id": requestId },
    });
  } catch (error) {
    return tervoryError(error, requestId);
  }
}
