import { env } from "cloudflare:workers";
import { TERVORY_FILE_BINDING } from "@/lib/tervory/contracts";
import { TervoryHttpError } from "@/lib/tervory/http";

export type TervoryStoredObject = {
  size: number;
  etag?: string;
  httpMetadata?: { contentType?: string };
  customMetadata?: Record<string, string>;
};

export type TervoryObjectBody = TervoryStoredObject & {
  arrayBuffer(): Promise<ArrayBuffer>;
  body: ReadableStream<Uint8Array>;
};

export type TervoryObjectStore = {
  head(key: string): Promise<TervoryStoredObject | null>;
  get(key: string): Promise<TervoryObjectBody | null>;
  put(
    key: string,
    value: Uint8Array,
    options: {
      httpMetadata: { contentType: string };
      customMetadata: Record<string, string>;
    },
  ): Promise<TervoryStoredObject | null>;
};

export function getTervoryObjectStore(): TervoryObjectStore {
  const runtime = env as unknown as Record<string, unknown>;
  const value = runtime[TERVORY_FILE_BINDING] as Partial<TervoryObjectStore> | undefined;
  if (!value || typeof value.head !== "function" || typeof value.get !== "function" || typeof value.put !== "function") {
    throw new TervoryHttpError(503, "TERVORY_FILE_STORE_UNAVAILABLE", "The immutable Tervory source-file store is unavailable.");
  }
  return value as TervoryObjectStore;
}
