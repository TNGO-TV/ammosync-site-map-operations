import { TERVORY_MAX_SOURCE_BYTES } from "./contracts.ts";
import { TervoryHttpError } from "./error.ts";

type DecodedTervoryUpload = {
  bytes: Uint8Array;
  originalFilename: string;
  mediaType: string;
};

export async function decodeTervorySourceUpload(
  form: FormData,
  file: File,
): Promise<DecodedTervoryUpload> {
  const transportEncoding = form.get("transportEncoding");
  if (transportEncoding !== null && transportEncoding !== "") {
    throw new TervoryHttpError(400, "TERVORY_SOURCE_ENCODING_UNSUPPORTED", "Upload the original ATF source file without transport encoding.");
  }
  if (file.size < 1 || file.size > TERVORY_MAX_SOURCE_BYTES) {
    throw new TervoryHttpError(413, "TERVORY_SOURCE_TOO_LARGE", "The ATF source file exceeds the 32 MiB upload limit.");
  }
  return {
    bytes: new Uint8Array(await file.arrayBuffer()),
    originalFilename: file.name,
    mediaType: file.type || "text/csv",
  };
}
