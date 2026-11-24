const enc = new TextEncoder();
const STATE = /^[A-Z]{2}$/;
const HEADERS = { "cache-control": "no-store", "content-type": "application/json; charset=utf-8", "x-content-type-options": "nosniff" };
const json = (body, status = 200, extra = {}) => new Response(JSON.stringify(body), { status, headers: { ...HEADERS, ...extra } });

async function tokenOk(header, expected) {
  if (typeof expected !== "string" || expected.length < 32) return false;
  const given = typeof header === "string" && header.startsWith("Bearer ") ? header.slice(7) : "";
  const [a, b] = await Promise.all([given, expected].map(s => crypto.subtle.digest("SHA-256", enc.encode(s))));
  return crypto.subtle.timingSafeEqual(a, b) && given.length > 0;
}

export function parseQuery(params) {
  const state = params.get("state") ?? "";
  if (!STATE.test(state)) return { error: "state must be two uppercase letters." };
  const q = (params.get("q") ?? "").trim();
  if (q && (q.length < 2 || q.length > 100)) return { error: "q must be 2-100 characters." };
  const rawLimit = params.get("limit");
  let limit = 100;
  if (rawLimit !== null) {
    if (!/^\d{1,3}$/.test(rawLimit) || Number(rawLimit) < 1 || Number(rawLimit) > 100) return { error: "limit must be 1-100." };
    limit = Number(rawLimit);
  }
  return { state, q, limit };
}

// Explicit allowlist. ZIP, phone, mailing address and expiry are never selected.
const SELECT = "SELECT license_id, license_number, license_name, business_name, premise_street, premise_city, premise_state, website FROM registry_licenses";
export const project = r => ({ licenseId: r.license_id, licenseNumber: r.license_number, licenseName: r.license_name, businessName: r.business_name ?? null,
  premiseStreet: r.premise_street, premiseCity: r.premise_city, premiseState: r.premise_state, website: r.website ?? null });

export default {
  async fetch(request, env) {
    const { success } = await env.REGISTRY_RL.limit({ key: request.headers.get("cf-connecting-ip") ?? "" });
    if (!success) return json({ message: "Too many requests." }, 429, { "retry-after": "60" });
    const url = new URL(request.url);
    if (url.pathname !== "/v1/registry") return json({ message: "Not found." }, 404);
    if (request.method !== "GET") return json({ message: "Method not allowed." }, 405, { allow: "GET" });
    if (!(await tokenOk(request.headers.get("authorization"), env.REGISTRY_API_TOKEN))) return json({ message: "Unauthorized." }, 401, { "www-authenticate": "Bearer" });
    const query = parseQuery(url.searchParams);
    if (query.error) return json({ message: query.error }, 400);
    const snap = await env.DB.prepare("SELECT source_period, record_count FROM registry_snapshots WHERE current = 1 LIMIT 1").first();
    const like = `%${query.q.toLowerCase().replace(/[\\%_]/g, c => "\\" + c)}%`;
    const stmt = query.q
      ? env.DB.prepare(`${SELECT} WHERE premise_state = ?1 AND (lower(license_name) LIKE ?2 ESCAPE '\\' OR lower(coalesce(business_name,'')) LIKE ?2 ESCAPE '\\' OR lower(premise_city) LIKE ?2 ESCAPE '\\' OR lower(premise_street) LIKE ?2 ESCAPE '\\' OR lower(license_number) LIKE ?2 ESCAPE '\\') ORDER BY license_name LIMIT ?3`).bind(query.state, like, query.limit)
      : env.DB.prepare(`${SELECT} WHERE premise_state = ?1 ORDER BY license_name LIMIT ?2`).bind(query.state, query.limit);
    const records = ((await stmt.all()).results ?? []).map(project).filter(r => r.premiseState === query.state);
    const stateCount = await env.DB.prepare("SELECT count(*) AS n FROM registry_licenses WHERE premise_state = ?1").bind(query.state).first();
    return json({ records, snapshot: snap ? { sourcePeriod: snap.source_period, recordCount: stateCount?.n ?? 0 } : null });
  },
};
