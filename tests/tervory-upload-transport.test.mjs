import assert from "node:assert/strict";
import test from "node:test";
import {
  TERVORY_MAX_MULTIPART_BYTES,
  TERVORY_MAX_SOURCE_BYTES,
  TERVORY_MAX_TRANSPORT_BYTES,
} from "../lib/tervory/contracts.ts";
import { TervoryHttpError } from "../lib/tervory/error.ts";
import { decodeTervorySourceUpload } from "../lib/tervory/upload-transport.ts";
import nextConfig from "../next.config.ts";

const TERVORY_MULTIPART_OVERHEAD_BYTES = 128 * 1024;

test("preserves the exact original ATF source bytes", async () => {
  const original = new TextEncoder().encode("LIC_REGN,LIC_DIST\r\n9,86\r\n");
  const file = new File([original], "0826-ffl-list.csv", { type: "text/csv" });
  const decoded = await decodeTervorySourceUpload(new FormData(), file);
  assert.deepEqual(decoded.bytes, original);
  assert.equal(decoded.originalFilename, "0826-ffl-list.csv");
  assert.equal(decoded.mediaType, "text/csv");
});

test("accepts the August national source file size as one original upload", async () => {
  const nationalByteSize = 11_043_331;
  const file = new File([new Uint8Array(nationalByteSize)], "0826-ffl-list.csv", { type: "text/csv" });
  const decoded = await decodeTervorySourceUpload(new FormData(), file);
  assert.equal(decoded.bytes.byteLength, nationalByteSize);
  assert.equal(decoded.originalFilename, "0826-ffl-list.csv");
});

test("rejects source files larger than the 32 MiB application limit", async () => {
  const file = new File(
    [new Uint8Array(TERVORY_MAX_SOURCE_BYTES + 1)],
    "too-large.csv",
    { type: "text/csv" },
  );
  await assert.rejects(
    decodeTervorySourceUpload(new FormData(), file),
    (error) => error instanceof TervoryHttpError && error.code === "TERVORY_SOURCE_TOO_LARGE",
  );
});

test("rejects transformed transport files", async () => {
  const form = new FormData();
  form.set("transportEncoding", "gzip");
  const file = new File(["compressed"], "transport.gz", { type: "application/gzip" });
  await assert.rejects(
    decodeTervorySourceUpload(form, file),
    (error) => error instanceof TervoryHttpError && error.code === "TERVORY_SOURCE_ENCODING_UNSUPPORTED",
  );
});

test("lets Vinext pass the bounded Tervory multipart request to its API route", () => {
  assert.equal(
    TERVORY_MAX_MULTIPART_BYTES,
    TERVORY_MAX_TRANSPORT_BYTES + TERVORY_MULTIPART_OVERHEAD_BYTES,
  );
  assert.equal(
    nextConfig.experimental?.serverActions?.bodySizeLimit,
    TERVORY_MAX_MULTIPART_BYTES,
  );
});
