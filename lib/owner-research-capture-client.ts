import {
  parseOwnerCaptureReceipt,
  type OwnerCaptureReceipt,
} from "./owner-research-capture-contract.ts";
import type { EncryptedOwnerCapture } from "./owner-research-capture-crypto.ts";

function responseMessage(value: unknown, fallback: string): string {
  if (value && typeof value === "object" && "message" in value && typeof value.message === "string") {
    return value.message;
  }
  return fallback;
}

export async function postEncryptedOwnerCapture(
  sealed: EncryptedOwnerCapture,
  fetchImplementation: typeof fetch = fetch,
): Promise<OwnerCaptureReceipt> {
  const form = new FormData();
  form.append("manifest", JSON.stringify(sealed.manifest));
  form.append(
    "ciphertext",
    new Blob([Uint8Array.from(sealed.ciphertext).buffer], { type: "application/octet-stream" }),
    "capture.bin",
  );
  const response = await fetchImplementation("/api/operations/research-captures", {
    method: "POST",
    body: form,
    cache: "no-store",
    credentials: "same-origin",
  });
  const mediaType = response.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase();
  const value = mediaType === "application/json"
    ? await response.json().catch(() => null) as unknown
    : null;
  if (!response.ok) {
    throw new Error(responseMessage(value, "The encrypted capture could not be saved."));
  }
  const receipt = parseOwnerCaptureReceipt(value, sealed.manifest.submissionId);
  if (!((response.status === 201 && receipt.disposition === "QUEUED")
    || (response.status === 200 && receipt.disposition === "ALREADY_SAVED"))) {
    throw new Error("The private inbox returned an invalid receipt.");
  }
  return receipt;
}
