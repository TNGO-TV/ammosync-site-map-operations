import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { TestD1 } from "../../../tests/helpers/sqlite-d1.mjs";
import { TestObjectStore } from "../../../tests/helpers/object-store.mjs";
import { createTervorySourceFile } from "../lib/tervory/durable/source-service.ts";
import { handleTervoryCloudRequest } from "../lib/tervory/cloud-worker.ts";
import dispatcher, { dispatchTervory } from "./tervory-dispatcher.mjs";

const token = "fixture-server-token-not-a-live-secret";
function request(method = "POST", headers = {}) {
  return new Request("https://ammosync.co.za/api/tervory/cloud-worker", { method, headers: { authorization: `Bearer ${token}`, ...headers } });
}
test("cloud route rejects unauthenticated and browser-origin calls before database access", async () => {
  const env = { TERVORY_CLOUD_WORKER_TOKEN: token };
  assert.equal((await handleTervoryCloudRequest(request("POST", { authorization: "wrong" }), env)).status, 401);
  assert.equal((await handleTervoryCloudRequest(request("POST", { origin: "https://ammosync.co.za" }), env)).status, 403);
  assert.equal((await handleTervoryCloudRequest(request(), env)).status, 503);
});
test("cloud batch ingests preserved originals, persists progress and safely resumes", async t => {
  const root = mkdtempSync(join(tmpdir(), "tervory-site-test-"));
  const db = new TestD1(join(root, "test.sqlite"));
  const store = new TestObjectStore(join(root, "objects"));
  t.after(() => { db.close(); rmSync(root, { recursive: true, force: true }); });
  db.sqlite.exec(readFileSync("preserved/ammosync-v49/drizzle/0026_yellow_jimmy_woo.sql", "utf8").replaceAll("--> statement-breakpoint", ""));
  const journal = JSON.parse(readFileSync("integration/sites-check/drizzle/meta/_journal.json", "utf8"));
  db.sqlite.exec(readFileSync(`integration/sites-check/drizzle/${journal.entries.at(-1).tag}.sql`, "utf8").replaceAll("--> statement-breakpoint", ""));
  const header = "LIC_REGN,LIC_DIST,LIC_CNTY,LIC_TYPE,LIC_XPRDTE,LIC_SEQN,LICENSE_NAME,BUSINESS_NAME,PREMISE_STREET,PREMISE_CITY,PREMISE_STATE,PREMISE_ZIP_CODE,MAIL_STREET,MAIL_CITY,MAIL_STATE,MAIL_ZIP_CODE,VOICE_PHONE";
  const rows = Array.from({ length: 101 }, (_, i) => `9,86,013,01,7L,${String(i + 1).padStart(5, "0")},FIXTURE ${i},FIXTURE,123 MAIN ST,PHOENIX,AZ,85001,,,,,6025550123`);
  await createTervorySourceFile(db, store, { id: "fixture-owner", email: "fixture@example.invalid", displayName: "Fixture" },
    { datasetKind: "ATF_FFL_COMPLETE", sourcePeriod: "2026-08", stateCode: null, sourceUrl: "https://www.atf.gov/firearms/listings", originalFilename: "fixture.csv", mediaType: "text/csv" }, new TextEncoder().encode([header, ...rows].join("\n")));
  const env = { DB: db, RESEARCH_EVIDENCE: store, TERVORY_CLOUD_WORKER_TOKEN: token, TERVORY_CLOUD_WORKER_ENABLED: "ENABLED" };
  assert.equal((await handleTervoryCloudRequest(request(), env)).headers.get("x-tervory-batches"), "1");
  assert.equal(db.sqlite.prepare("SELECT cursor_record n FROM tervory_processing_jobs").get().n, 100);
  assert.equal((await handleTervoryCloudRequest(request(), env)).status, 200);
  assert.equal((await handleTervoryCloudRequest(request(), env)).headers.get("x-tervory-batches"), "0");
  const state = await (await handleTervoryCloudRequest(request("GET"), env)).json();
  assert.equal(state.sources[0].acceptedRecords, 101);
  assert.equal(state.sources[0].status, "INGESTED");
  assert.equal(state.heartbeat.completedBatches, 2);
  assert.equal(db.sqlite.prepare("SELECT COUNT(*) n FROM tervory_source_records").get().n, 101);
  assert.equal(db.sqlite.prepare("SELECT COUNT(*) n FROM tervory_job_events WHERE actor_user_id <> 'fixture-owner'").get().n, 0);
});
test("dispatcher has no public trigger and stops on idle, redirects or failed calls", async () => {
  assert.equal((await dispatcher.fetch()).status, 404);
  const env = { SITES_AUTH_TOKEN: "fixture", TERVORY_CLOUD_WORKER_TOKEN: token };
  let calls = 0;
  const result = await dispatchTervory(env, async (url, init) => {
    calls++;
    assert.equal(url, "https://ammosync.co.za/api/tervory/cloud-worker");
    assert.equal(init.redirect, "error");
    assert.equal(init.headers.authorization, `Bearer ${token}`);
    return new Response("{}", { headers: { "x-tervory-batches": calls === 1 ? "1" : "0" } });
  });
  assert.equal(calls, 2); assert.equal(result.batches, 1);
  await assert.rejects(() => dispatchTervory(env, async () => new Response(null, { status: 401 })), /HTTP_401/);
  calls = 0;
  await dispatchTervory(env, async () => { calls++; return new Response(null, { headers: { "x-tervory-batches": "1" } }); });
  assert.equal(calls, 20);
});
