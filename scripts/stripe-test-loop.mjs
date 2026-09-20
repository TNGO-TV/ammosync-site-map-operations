#!/usr/bin/env node
/**
 * Stripe TEST loop (Thread B / Loops).
 *
 * Always: unsigned deposit + delivery/release + capture must 401/403.
 * Always: unsigned GET /app/vault must 307 → /auth/sign-in.
 * Optional signed path (AMMOSYNC_SESSION_COOKIE + PURCHASING_ACCOUNT_ID):
 *   deposit → vault page → REQUEST_RELEASE.
 *
 * PRODUCTION capture does not exist. Live Stripe keys are refused.
 * Checkout URLs are inspected, never paid.
 *
 *   STAGING_BASE_URL     default staging worker
 *   LOOP_COUNT           default 1 (later: 100)
 *   AMMOSYNC_SESSION_COOKIE   raw cookie header, optional
 *   PURCHASING_ACCOUNT_ID     required for signed deposit
 *   VAULT_PRODUCT_ID / VAULT_MPN   optional signed release lot
 */

const BASE =
  (process.env.STAGING_BASE_URL || "").replace(/\/$/, "") ||
  "https://ammosync-site-staging.zenas-capetown.workers.dev";

const LOOP_COUNT = Math.max(1, Number.parseInt(process.env.LOOP_COUNT || "1", 10) || 1);
const SESSION_COOKIE = (process.env.AMMOSYNC_SESSION_COOKIE || "").trim();
const ACCOUNT_ID = (process.env.PURCHASING_ACCOUNT_ID || "").trim();
const VAULT_PRODUCT_ID = (process.env.VAULT_PRODUCT_ID || "").trim();
const VAULT_MPN = (process.env.VAULT_MPN || "").trim();

const FAIL_CLOSED = new Set([401, 403]);
const MONEY_PATHS = [
  { name: "deposit", path: "/api/app/sandbox/deposit", body: { accountId: ACCOUNT_ID || "acct_unsigned_xxxxxxxx", origin: BASE } },
  { name: "release", path: "/api/app/sandbox/delivery", body: { action: "REQUEST_RELEASE", productId: VAULT_PRODUCT_ID || "prod_unsigned", mpn: VAULT_MPN || "MPN" } },
  { name: "delivery", path: "/api/app/sandbox/delivery", body: { action: "REQUEST_DELIVERY" } },
  { name: "capture", path: "/api/orders/00000000-0000-4000-8000-000000000000/capture", body: { accountId: ACCOUNT_ID || "acct_unsigned_xxxxxxxx" } },
];

function refuseLiveSecrets() {
  const suspects = [
    process.env.STRIPE_SECRET_KEY,
    process.env.STRIPE_API_KEY,
    SESSION_COOKIE,
  ];
  for (const value of suspects) {
    if (typeof value === "string" && /sk_live_|rk_live_|cs_live_/.test(value)) {
      throw new Error("Live Stripe material refused. Stripe test keys only. Production capture does not exist.");
    }
  }
}

function pad(s, n) {
  const t = String(s);
  return t.length >= n ? t.slice(0, n) : t + " ".repeat(n - t.length);
}

async function readJson(res) {
  const text = await res.text();
  try {
    return { raw: text, json: JSON.parse(text) };
  } catch {
    return { raw: text, json: null };
  }
}

async function postJson(path, body, cookie) {
  const headers = {
    accept: "application/json",
    "content-type": "application/json",
    origin: BASE,
  };
  if (cookie) headers.cookie = cookie.startsWith("ammosync_owner_session=") ? cookie : `ammosync_owner_session=${cookie}`;
  const res = await fetch(`${BASE}${path}`, {
    method: "POST",
    redirect: "manual",
    headers,
    body: JSON.stringify(body),
  });
  const payload = await readJson(res);
  return { status: res.status, location: res.headers.get("location"), ...payload };
}

async function getPath(path, cookie, accept = "text/html") {
  const headers = { accept };
  if (cookie) headers.cookie = cookie.startsWith("ammosync_owner_session=") ? cookie : `ammosync_owner_session=${cookie}`;
  const res = await fetch(`${BASE}${path}`, {
    method: "GET",
    redirect: "manual",
    headers,
  });
  const payload = await readJson(res);
  return { status: res.status, location: res.headers.get("location"), ...payload };
}

function closedOk(status, json) {
  if (!FAIL_CLOSED.has(status)) return false;
  const code = json && typeof json.code === "string" ? json.code : "";
  return code === "PUBLIC_PREVIEW_ISOLATED"
    || code === "AUTHENTICATION_REQUIRED"
    || code === "CROSS_ORIGIN_WRITE_BLOCKED"
    || code === "CLIENT_DEALER_SPLIT"
    || code === "CONSUMER_MEMBERSHIP_REQUIRED"
    || status === 401
    || status === 403;
}

async function unsignedLoop(n) {
  const rows = [];
  for (const step of MONEY_PATHS) {
    const result = await postJson(step.path, step.body, "");
    const ok = closedOk(result.status, result.json);
    rows.push({
      loop: n,
      step: `unsigned-${step.name}`,
      ok,
      detail: `${result.status} ${result.json?.code || result.raw.slice(0, 80)}`,
    });
  }

  const vault = await getPath("/app/vault", "");
  let locationPath = "";
  try {
    locationPath = vault.location ? new URL(vault.location, BASE).pathname : "";
  } catch {
    locationPath = vault.location || "";
  }
  const vaultOk = vault.status === 307 && locationPath === "/auth/sign-in";
  rows.push({
    loop: n,
    step: "unsigned-vault",
    ok: vaultOk,
    detail: `${vault.status} → ${vault.location || "(none)"}`,
  });
  return rows;
}

function checkoutLooksTest(url, id) {
  if (id && /^cs_live_/.test(id)) return false;
  if (id && !/^cs_test_/.test(id)) return false;
  if (typeof url !== "string" || !url) return false;
  if (!/stripe\.com/i.test(url)) return false;
  if (/cs_live_/.test(url)) return false;
  return true;
}

async function signedLoop(n) {
  const rows = [];
  if (!SESSION_COOKIE) {
    rows.push({
      loop: n,
      step: "signed-deposit",
      ok: true,
      skipped: true,
      detail: "SKIP no AMMOSYNC_SESSION_COOKIE — unsigned loop is the clean proof this run",
    });
    return rows;
  }
  if (!ACCOUNT_ID || ACCOUNT_ID.length < 8) {
    rows.push({
      loop: n,
      step: "signed-deposit",
      ok: false,
      detail: "BLOCKED signed path needs PURCHASING_ACCOUNT_ID (>=8)",
    });
    return rows;
  }

  const deposit = await postJson("/api/app/sandbox/deposit", { accountId: ACCOUNT_ID, origin: BASE }, SESSION_COOKIE);
  const checkoutId = deposit.json?.checkout?.id;
  if (deposit.status === 201 && checkoutLooksTest(deposit.json?.checkout?.url, checkoutId)) {
    rows.push({
      loop: n,
      step: "signed-deposit",
      ok: true,
      detail: `201 test checkout ${checkoutId || "url-ok"} capture=off`,
    });
  } else if (deposit.status === 503 && deposit.json?.code === "STRIPE_SANDBOX_NOT_CONFIGURED") {
    rows.push({
      loop: n,
      step: "signed-deposit",
      ok: false,
      detail: "BLOCKED Stripe test key not attached on worker. No money moved.",
    });
  } else if (FAIL_CLOSED.has(deposit.status)) {
    rows.push({
      loop: n,
      step: "signed-deposit",
      ok: false,
      detail: `BLOCKED signed deposit ${deposit.status} ${deposit.json?.code || ""}`.trim(),
    });
  } else {
    rows.push({
      loop: n,
      step: "signed-deposit",
      ok: false,
      detail: `FAIL deposit ${deposit.status} ${deposit.json?.code || deposit.raw.slice(0, 80)}`,
    });
  }

  const vault = await getPath("/app/vault", SESSION_COOKIE);
  const vaultOk = vault.status === 200;
  rows.push({
    loop: n,
    step: "signed-vault",
    ok: vaultOk,
    detail: vaultOk ? "200 vault" : `${vault.status} ${vault.location || vault.json?.code || ""}`.trim(),
  });

  const releaseBody = {
    action: "REQUEST_RELEASE",
    ...(VAULT_PRODUCT_ID ? { productId: VAULT_PRODUCT_ID } : {}),
    ...(VAULT_MPN ? { mpn: VAULT_MPN } : {}),
  };
  const release = await postJson("/api/app/sandbox/delivery", releaseBody, SESSION_COOKIE);
  const releaseOk = release.status === 201 && release.json?.action === "REQUEST_RELEASE" && release.json?.carrierDispatch === false;
  if (release.status === 201 && release.json?.productionShipment === true) {
    rows.push({ loop: n, step: "signed-release", ok: false, detail: "FAIL production shipment flag true" });
  } else if (releaseOk) {
    rows.push({ loop: n, step: "signed-release", ok: true, detail: "201 REQUEST_RELEASE carrierDispatch=off" });
  } else if (FAIL_CLOSED.has(release.status)) {
    rows.push({
      loop: n,
      step: "signed-release",
      ok: false,
      detail: `BLOCKED signed release ${release.status} ${release.json?.code || ""}`.trim(),
    });
  } else {
    rows.push({
      loop: n,
      step: "signed-release",
      ok: false,
      detail: `FAIL release ${release.status} ${release.json?.code || release.raw.slice(0, 80)}`,
    });
  }

  return rows;
}

async function main() {
  refuseLiveSecrets();
  console.log(`Stripe TEST loop — base ${BASE}`);
  console.log(`loops=${LOOP_COUNT} signed=${SESSION_COOKIE ? "cookie-present" : "unsigned-only"}`);
  console.log(`PRODUCTION capture does not exist. Checkout is not paid.\n`);

  const rows = [];
  for (let n = 1; n <= LOOP_COUNT; n += 1) {
    rows.push(...await unsignedLoop(n));
    rows.push(...await signedLoop(n));
  }

  console.log(`${pad("RESULT", 6)}  ${pad("LOOP", 4)}  ${pad("STEP", 22)}  DETAIL`);
  console.log(`${"-".repeat(6)}  ${"-".repeat(4)}  ${"-".repeat(22)}  ${"-".repeat(56)}`);
  for (const r of rows) {
    const mark = r.skipped ? "SKIP" : r.ok ? "PASS" : /BLOCKED/.test(r.detail) ? "BLOCK" : "FAIL";
    console.log(`${pad(mark, 6)}  ${pad(r.loop, 4)}  ${pad(r.step, 22)}  ${r.detail}`);
  }

  const hardFail = rows.filter((r) => !r.ok && !r.skipped);
  const unsignedFail = hardFail.filter((r) => r.step.startsWith("unsigned-"));
  const signedBlock = hardFail.filter((r) => r.step.startsWith("signed-"));
  console.log(`\n${rows.filter((r) => r.ok || r.skipped).length}/${rows.length} ok-or-skip`);
  if (unsignedFail.length) {
    console.log(`UNSIGNED FAIL ${unsignedFail.length} — money write leaked or vault gate drifted.`);
    process.exit(1);
  }
  if (signedBlock.length && SESSION_COOKIE) {
    console.log(`SIGNED BLOCKED ${signedBlock.length} — report to Command. No live cash.`);
    process.exit(2);
  }
  console.log("UNSIGNED fail-closed loop clean. Signed path skipped or passed. No live cash.");
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
