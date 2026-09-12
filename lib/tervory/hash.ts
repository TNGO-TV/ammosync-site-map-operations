const encoder = new TextEncoder();

export async function tervorySha256Hex(value: Uint8Array | string): Promise<string> {
  const bytes = typeof value === "string" ? encoder.encode(value) : value;
  const digestBuffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(digestBuffer).set(bytes);
  const digest = await crypto.subtle.digest("SHA-256", digestBuffer);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function tervoryStableId(prefix: string, value: string): Promise<string> {
  const digest = await tervorySha256Hex(value);
  return `${prefix}_${digest.slice(0, 32)}`;
}

export function isTervorySha256(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{64}$/u.test(value);
}
