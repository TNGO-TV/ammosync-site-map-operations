import { timingSafeEqual } from "node:crypto";
import { probeTervoryBackend } from "./tervory/backend-probe.ts";

export const MIGRATION_PATH = "/api/owner/migration-export";
export interface MigrationEnvironment {
  DB: D1Database;
  RESEARCH_EVIDENCE: {
    get(key: string): Promise<(R2Object & { body: ReadableStream<Uint8Array> }) | null>;
    head(key: string): Promise<R2Object | null>;
    list(options: { limit: number; cursor?: string; include: string[] }): Promise<{
      objects: R2Object[]; truncated: boolean; cursor?: string;
    }>;
  };
  AMMOSYNC_MIGRATION_TOKEN?: string;
  AMMOSYNC_MIGRATION_EXPIRES_AT?: string;
  AMMOSYNC_MIGRATION_PAUSE_FROM?: string;
  AMMOSYNC_MIGRATION_PAUSE_UNTIL?: string;
  TERVORY_ENGINE_ORIGIN?: string;
  TERVORY_ENGINE_API_TOKEN?: string;
}

// Only this application's configured values belong in the owner's encrypted backup.
// Never enumerate platform bindings, process.env or arbitrary runtime properties.
export const OWNER_RUNTIME_KEYS = [
  "AMMOSYNC_ARIZONA_PILOT_ENABLED", "AMMOSYNC_BUSINESS_TIME_ZONE",
  "AMMOSYNC_PRIVATE_TRANSACTION_SANDBOX", "AMMOSYNC_RUNTIME_MODE",
  "OWNER_RESEARCH_CAPTURE_BRIDGE_HMAC_PREVIOUS_SECRETS_JSON",
  "OWNER_RESEARCH_CAPTURE_BRIDGE_HMAC_SECRET", "OWNER_RESEARCH_CAPTURE_ENCRYPTION_KEY_ID",
  "OWNER_RESEARCH_CAPTURE_ENCRYPTION_PUBLIC_JWK", "TERVORY_CLOUD_WORKER_ENABLED",
  "TERVORY_CLOUD_WORKER_TOKEN", "TERVORY_ENGINE_API_TOKEN", "TERVORY_ENGINE_ORIGIN",
  "TERVORY_ENGINE_OWNER_ID", "TERVORY_SITE_ORIGIN", "TERVORY_WRITE_AUTHORITY",
] as const;

function objectMetadata(object: R2Object) {
  const checksums: Record<string, string> = {};
  for (const algorithm of ["md5", "sha1", "sha256", "sha384", "sha512"] as const) {
    const checksum = object.checksums?.[algorithm];
    if (checksum) checksums[algorithm] = Buffer.from(checksum).toString("hex");
  }
  return { key: object.key, size: object.size, etag: object.etag, version: object.version,
    uploaded: object.uploaded, httpMetadata: object.httpMetadata ?? {},
    customMetadata: object.customMetadata ?? {}, checksums,
    storageClass: Reflect.get(object, "storageClass") ?? null,
    ssecKeyMd5: Reflect.get(object, "ssecKeyMd5") ?? null };
}

const json = (data: unknown, status = 200) => Response.json(data, {
  status, headers: { "cache-control": "private, no-store", "x-content-type-options": "nosniff" },
});
export const identifier = (value: string) => `"${value.replaceAll('"', '""')}"`;

export function migrationPaused(env: MigrationEnvironment, now = Date.now()): boolean {
  const start = Date.parse(env.AMMOSYNC_MIGRATION_PAUSE_FROM ?? "");
  const end = Date.parse(env.AMMOSYNC_MIGRATION_PAUSE_UNTIL ?? "");
  return Number.isFinite(start) && Number.isFinite(end) && end > start
    && end - start <= 30 * 60_000 && now >= start && now < end;
}

// SQLite performs conversion before values cross the JS boundary. This preserves
// int64, embedded NUL text, blobs and the actual storage type of every cell.
export function cellSql(name: string): string {
  const c = identifier(name);
  return `CASE typeof(${c}) WHEN 'null' THEN 'NULL' WHEN 'text' THEN 'CAST(X''' || hex(CAST(${c} AS BLOB)) || ''' AS TEXT)' WHEN 'blob' THEN 'X''' || hex(${c}) || '''' WHEN 'integer' THEN CAST(${c} AS TEXT) WHEN 'real' THEN CASE WHEN ${c} > 1.7976931348623157e308 THEN '9e999' WHEN ${c} < -1.7976931348623157e308 THEN '-9e999' ELSE printf('%!.17g', ${c}) END END`;
}

export async function handleMigrationExport(request: Request, env: MigrationEnvironment): Promise<Response> {
  const token = env.AMMOSYNC_MIGRATION_TOKEN ?? "";
  const supplied = request.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
  if (!/^[a-f0-9]{64}$/.test(token) || !/^[a-f0-9]{64}$/.test(supplied)
    || !timingSafeEqual(Buffer.from(token), Buffer.from(supplied))
    || !(Date.now() < Date.parse(env.AMMOSYNC_MIGRATION_EXPIRES_AT ?? ""))) return json({ code: "NOT_FOUND" }, 404);
  if (request.method !== "GET" || request.headers.has("origin")) return json({ code: "REQUEST_INVALID" }, 403);
  const url = new URL(request.url);
  const action = url.searchParams.get("action") ?? "status";
  if (action === "engine-probe") return probeTervoryBackend(env);
  if (action === "owner-runtime") {
    if (!migrationPaused(env)) return json({ code: "PAUSE_REQUIRED" }, 409);
    const entries = OWNER_RUNTIME_KEYS.map(key => {
      const value: unknown = Reflect.get(env, key);
      return { key, value: typeof value === "string" ? value : null };
    });
    return json({ entries });
  }
  if (action === "bucket-list") {
    const cursor = url.searchParams.get("cursor") ?? undefined;
    if (cursor && cursor.length > 8192) return json({ code: "CURSOR_INVALID" }, 400);
    const listed = await env.RESEARCH_EVIDENCE.list({ limit: 500, cursor,
      include: ["httpMetadata", "customMetadata"] });
    return json({ objects: listed.objects.map(objectMetadata), truncated: listed.truncated,
      cursor: listed.truncated ? listed.cursor : null });
  }
  if (action === "bucket-object") {
    const key = url.searchParams.get("key");
    if (!key || new TextEncoder().encode(key).length > 1024) return json({ code: "KEY_INVALID" }, 400);
    if (url.searchParams.get("metadata") === "1") {
      const object = await env.RESEARCH_EVIDENCE.head(key);
      return object ? json(objectMetadata(object)) : json({ code: "OBJECT_NOT_FOUND" }, 404);
    }
    const object = await env.RESEARCH_EVIDENCE.get(key);
    if (!object) return json({ code: "OBJECT_NOT_FOUND" }, 404);
    if (url.searchParams.get("version") !== object.version) {
      await object.body.cancel();
      return json({ code: "OBJECT_VERSION_CHANGED" }, 409);
    }
    return new Response(object.body, { headers: { "content-type": "application/octet-stream",
      "cache-control": "private, no-store", "x-content-type-options": "nosniff" } });
  }
  const db = env.DB.withSession("first-primary");
  if (action === "status") return json({ protocol: 1, bindings: ["DB", "RESEARCH_EVIDENCE"],
    paused: migrationPaused(env), pauseFrom: env.AMMOSYNC_MIGRATION_PAUSE_FROM ?? null,
    pauseUntil: env.AMMOSYNC_MIGRATION_PAUSE_UNTIL ?? null });
  const schema = (await db.prepare("SELECT type, name, tbl_name, sql FROM sqlite_schema WHERE sql IS NOT NULL AND name NOT GLOB 'sqlite_*' AND name NOT GLOB '_cf_*' ORDER BY type, name").all<{type: string; name: string; tbl_name: string; sql: string}>()).results;
  if (schema.some(s => /CREATE\s+VIRTUAL\s+TABLE/i.test(s.sql))) return json({ code: "VIRTUAL_TABLE_REQUIRES_PROVIDER_EXPORT" }, 409);
  if (action === "schema") {
    const hasSequence = await db.prepare("SELECT name FROM sqlite_schema WHERE name = 'sqlite_sequence'").first();
    const sequences = hasSequence ? (await db.prepare("SELECT name, CAST(seq AS TEXT) AS seq FROM sqlite_sequence ORDER BY name").all()).results : [];
    return json({ schema, sequences, bookmark: db.getBookmark() });
  }
  if (action === "table" || action === "table-digest") {
    const name = url.searchParams.get("table") ?? "";
    if (!schema.some(s => s.type === "table" && s.name === name)) return json({ code: "TABLE_NOT_FOUND" }, 404);
    const offset = url.searchParams.get("offset") ?? "0";
    if (!/^(0|[1-9][0-9]{0,9})$/.test(offset)) return json({ code: "OFFSET_INVALID" }, 400);
    const columns = (await db.prepare(`PRAGMA table_xinfo(${identifier(name)})`).all<{name: string; hidden: number; pk: number}>()).results;
    const names = columns.filter(c => c.hidden === 0).map(c => c.name);
    const table = schema.find(s => s.type === "table" && s.name === name)!;
    // Preserve hidden rowids where available, including tables without an integer PK.
    const rowid = ["rowid", "_rowid_", "oid"].find(n => !columns.some(c => c.name.toLowerCase() === n));
    if (!/WITHOUT\s+ROWID/i.test(table.sql) && rowid) names.unshift(rowid);
    const order = /WITHOUT\s+ROWID/i.test(table.sql)
      ? columns.filter(c => c.pk).sort((a,b) => a.pk-b.pk).map(c => identifier(c.name)).join(",")
      : identifier(rowid ?? columns.find(c => c.pk)?.name ?? names[0]);
    const rows = (await db.prepare(`SELECT ${names.map((n,i) => `${cellSql(n)} AS c${i}`).join(",")} FROM ${identifier(name)} ORDER BY ${order} LIMIT 1000 OFFSET ?`).bind(Number(offset)).all<Record<string,string>>()).results;
    const page = { table: name, columns: names, rows: rows.map(r => names.map((_,i) => r[`c${i}`])), nextOffset: rows.length === 1000 ? Number(offset)+1000 : null };
    if (action === "table-digest") {
      const bytes = new TextEncoder().encode(JSON.stringify([page.table, page.columns, page.rows, page.nextOffset]));
      const sha256 = Buffer.from(await crypto.subtle.digest("SHA-256", bytes)).toString("hex");
      return json({ table: name, offset: Number(offset), nextOffset: page.nextOffset, rowCount: page.rows.length, sha256 });
    }
    return json(page);
  }
  if (action === "objects" || action === "object") {
    const refs = (await db.prepare("SELECT object_key AS key, sha256, byte_size AS size FROM tervory_source_files UNION ALL SELECT storage_object_key AS key, ciphertext_sha256 AS sha256, ciphertext_byte_size AS size FROM market_research_capture_submissions").all<{key: string; sha256: string; size: number}>()).results;
    if (action === "objects") return json({ references: refs });
    const key = url.searchParams.get("key");
    const ref = refs.find(r => r.key === key);
    if (!ref) return json({ code: "OBJECT_NOT_REFERENCED" }, 404);
    const object = await env.RESEARCH_EVIDENCE.get(ref.key);
    if (!object || object.size !== ref.size) return json({ code: "OBJECT_MISSING_OR_SIZE_MISMATCH" }, 409);
    if (url.searchParams.get("metadata") === "1") {
      await object.body.cancel();
      return json({ key: ref.key, size: object.size, etag: object.etag, version: object.version,
        uploaded: object.uploaded, httpMetadata: object.httpMetadata, customMetadata: object.customMetadata });
    }
    return new Response(object.body, { headers: { "content-type": "application/octet-stream",
      "cache-control": "private, no-store", "x-content-type-options": "nosniff", "x-migration-sha256": ref.sha256 } });
  }
  return json({ code: "ACTION_INVALID" }, 400);
}
