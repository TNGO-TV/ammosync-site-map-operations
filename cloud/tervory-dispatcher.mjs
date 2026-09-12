const ENDPOINT = "https://ammosync.co.za/api/tervory/cloud-worker";

export async function dispatchTervory(env, fetcher = fetch) {
  if (!env.SITES_AUTH_TOKEN || !env.TERVORY_CLOUD_WORKER_TOKEN) throw new Error("TERVORY_DISPATCH_CONFIG_REQUIRED");
  const started = Date.now();
  let batches = 0;
  for (let i = 0; i < 20 && Date.now() - started < 40_000; i++) {
    const response = await fetcher(ENDPOINT, {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(25_000),
      headers: {
        "OAI-Sites-Authorization": `Bearer ${env.SITES_AUTH_TOKEN}`,
        authorization: `Bearer ${env.TERVORY_CLOUD_WORKER_TOKEN}`,
      },
    });
    await response.body?.cancel();
    if (!response.ok) throw new Error(`TERVORY_DISPATCH_HTTP_${response.status}`);
    if (response.headers.get("x-tervory-review-required") === "1") throw new Error("TERVORY_JOB_REVIEW_REQUIRED");
    if (response.headers.get("x-tervory-batches") !== "1") break;
    batches++;
  }
  return { batches };
}

export default {
  async fetch() { return new Response("Not found", { status: 404 }); },
  async scheduled(_controller, env) {
    try {
      const result = await dispatchTervory(env);
      console.log(JSON.stringify({ event: "tervory_ingestion_check", ...result }));
    } catch (error) {
      console.error(JSON.stringify({ event: "tervory_ingestion_error", code: error instanceof Error ? error.message : "TERVORY_DISPATCH_FAILED" }));
      throw new Error("TERVORY_DISPATCH_FAILED");
    }
  },
};
