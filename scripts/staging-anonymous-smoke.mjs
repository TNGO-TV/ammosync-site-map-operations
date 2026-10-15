#!/usr/bin/env node
/**
 * Anonymous staging smoke matrix (Ops Web M23 pages-first polish).
 * GET without following redirects. No extra deps.
 *
 * STAGING_BASE_URL overrides default staging host.
 */

const BASE =
  (process.env.STAGING_BASE_URL || "").replace(/\/$/, "") ||
  "https://ammosync-site-staging.zenas-capetown.workers.dev";

/** @typedef {{ path: string, expect: '200' | '200-branded-sign-in' | '307-sign-in' | 'auth-google' | '307-join-sign-in' | '307-to' | '308-to', to?: string }} Case */

/** @type {Case[]} */
const CASES = [
  { path: "/", expect: "200" },
  { path: "/dealers", expect: "200" },
  { path: "/assets", expect: "200" },
  { path: "/dealer-map", expect: "200" },
  { path: "/app", expect: "307-sign-in" },
  { path: "/app/buy", expect: "307-sign-in" },
  { path: "/app/group-buy", expect: "307-sign-in" },
  { path: "/app/trade", expect: "307-sign-in" },
  { path: "/app/buyback", expect: "307-sign-in" },
  { path: "/app/deliver", expect: "307-sign-in" },
  { path: "/app/vault", expect: "307-sign-in" },
  { path: "/app/store", expect: "307-to", to: "/app/vault" },
  { path: "/dealer", expect: "307-sign-in" },
  { path: "/dealer/tiers", expect: "307-sign-in" },
  { path: "/dealer/questionnaire", expect: "307-sign-in" },
  { path: "/dealer/pos", expect: "307-sign-in" },
  { path: "/dealer/bulk-batch", expect: "307-sign-in" },
  { path: "/dealer/signals", expect: "307-sign-in" },
  { path: "/dealer/group-buy", expect: "308-to", to: "/dealer/bulk-batch" },
  { path: "/dealer/requests", expect: "308-to", to: "/dealer/signals" },
  { path: "/dealer-map/claim", expect: "307-sign-in" },
  { path: "/operations", expect: "307-sign-in" },
  { path: "/auth/sign-in", expect: "200-branded-sign-in" },
  { path: "/auth/sign-in/google", expect: "auth-google" },
  { path: "/join", expect: "307-join-sign-in" },
];

/**
 * @param {string} path
 * @param {string | null} location
 */
function signInLocationOk(path, location) {
  if (!location) return false;
  let url;
  try {
    url = new URL(location, BASE);
  } catch {
    return false;
  }
  if (url.pathname !== "/auth/sign-in") return false;
  const returnTo = url.searchParams.get("return_to");
  if (!returnTo) return false;
  // Live claim may append default query (id/state/license) onto return_to.
  return returnTo === path || returnTo.startsWith(path + "?");
}

/**
 * @param {Case} c
 * @param {number} status
 * @param {string | null} location
 * @param {string} [body]
 */
function evaluate(c, status, location, body) {
  switch (c.expect) {
    case "200":
      if (status === 200) return { ok: true, detail: "200" };
      return { ok: false, detail: `got ${status}, want 200` };
    case "200-branded-sign-in": {
      if (status !== 200) {
        return { ok: false, detail: `got ${status}, want 200 branded HTML` };
      }
      const html = body ?? "";
      if (!/Continue with Google/.test(html)) {
        return { ok: false, detail: "200 HTML missing Continue with Google" };
      }
      if (!/google-g\.svg/.test(html)) {
        return { ok: false, detail: "200 HTML missing google-g.svg" };
      }
      if (!/#c4845a/.test(html)) {
        return { ok: false, detail: "200 HTML missing Copper #c4845a" };
      }
      if (!/Continue to AmmoSync/.test(html)) {
        return { ok: false, detail: "200 HTML missing Continue to AmmoSync" };
      }
      if (!/\/auth\/sign-in\/google/.test(html)) {
        return { ok: false, detail: "200 HTML missing /auth/sign-in/google CTA" };
      }
      return { ok: true, detail: "200 branded sign-in" };
    }
    case "307-sign-in":
      if (status !== 307) {
        return { ok: false, detail: `got ${status}, want 307 → sign-in` };
      }
      if (!signInLocationOk(c.path, location)) {
        return {
          ok: false,
          detail: `307 Location=${location ?? "(none)"}, want /auth/sign-in?return_to=${c.path}`,
        };
      }
      return { ok: true, detail: `307 → ${location}` };
    case "307-to": {
      if (status !== 307) {
        return { ok: false, detail: `got ${status}, want 307 → ${c.to}` };
      }
      if (!location) return { ok: false, detail: "307 missing Location" };
      let url;
      try { url = new URL(location, BASE); } catch {
        return { ok: false, detail: `bad Location=${location}` };
      }
      if (url.pathname !== c.to) {
        return { ok: false, detail: `307 Location=${location}, want ${c.to}` };
      }
      return { ok: true, detail: `307 → ${location}` };
    }
    case "308-to": {
      if (status !== 308) {
        return { ok: false, detail: `got ${status}, want 308 → ${c.to}` };
      }
      if (!location) return { ok: false, detail: "308 missing Location" };
      let url;
      try { url = new URL(location, BASE); } catch {
        return { ok: false, detail: `bad Location=${location}` };
      }
      if (url.pathname !== c.to) {
        return { ok: false, detail: `308 Location=${location}, want ${c.to}` };
      }
      return { ok: true, detail: `308 → ${location}` };
    }
    case "auth-google": {
      if (status !== 302 && status !== 307) {
        return { ok: false, detail: `got ${status}, want 302/307 → google` };
      }
      if (!location || !/accounts\.google\.com/i.test(location)) {
        return {
          ok: false,
          detail: `Location=${location ?? "(none)"}, want accounts.google.com`,
        };
      }
      return { ok: true, detail: `${status} → google` };
    }
    case "307-join-sign-in":
      if (status !== 307) {
        return { ok: false, detail: `got ${status}, want 307 → sign-in` };
      }
      if (!location) {
        return { ok: false, detail: "307 without Location" };
      }
      try {
        const url = new URL(location, BASE);
        if (url.pathname !== "/auth/sign-in") {
          return { ok: false, detail: `307 Location=${location}, want /auth/sign-in` };
        }
      } catch {
        return { ok: false, detail: `invalid Location=${location}` };
      }
      return { ok: true, detail: `307 → ${location}` };
    default:
      return { ok: false, detail: `unknown expect ${c.expect}` };
  }
}

async function runCase(c) {
  const url = `${BASE}${c.path}`;
  const res = await fetch(url, {
    method: "GET",
    redirect: "manual",
    headers: { Accept: "text/html,application/xhtml+xml,*/*" },
  });
  const location = res.headers.get("location");
  const body = c.expect === "200-branded-sign-in" ? await res.text() : "";
  const result = evaluate(c, res.status, location, body);
  return {
    path: c.path,
    status: res.status,
    location: location ?? "",
    ok: result.ok,
    detail: result.detail,
  };
}

function pad(s, n) {
  const t = String(s);
  return t.length >= n ? t.slice(0, n) : t + " ".repeat(n - t.length);
}

async function main() {
  console.log(`Anonymous staging smoke — base ${BASE}`);
  console.log(`(redirect: manual; STAGING_BASE_URL overrides)\n`);

  const rows = [];
  for (const c of CASES) {
    try {
      rows.push(await runCase(c));
    } catch (err) {
      rows.push({
        path: c.path,
        status: 0,
        location: "",
        ok: false,
        detail: err instanceof Error ? err.message : String(err),
      });
    }
  }

  console.log(
    `${pad("RESULT", 6)}  ${pad("PATH", 22)}  ${pad("STATUS", 6)}  DETAIL`,
  );
  console.log(`${"-".repeat(6)}  ${"-".repeat(22)}  ${"-".repeat(6)}  ${"-".repeat(48)}`);
  for (const r of rows) {
    const mark = r.ok ? "PASS" : "FAIL";
    console.log(
      `${pad(mark, 6)}  ${pad(r.path, 22)}  ${pad(r.status, 6)}  ${r.detail}`,
    );
  }

  const failed = rows.filter((r) => !r.ok);
  console.log(
    `\n${rows.length - failed.length}/${rows.length} passed${failed.length ? `; ${failed.length} failed` : ""}`,
  );
  if (failed.length) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
