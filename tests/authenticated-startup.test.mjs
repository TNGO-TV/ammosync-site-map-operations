import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const root = new URL("../", import.meta.url);

test("authenticated startup is server-preloaded without weakening public isolation", () => {
  const page = readFileSync(new URL("app/page.tsx", root), "utf8");
  const publicDecision = page.indexOf("isPublicPreviewVisitor");
  const memberLoad = page.indexOf("await requireActiveMember");

  assert.ok(publicDecision >= 0 && memberLoad > publicDecision);
  assert.match(page, /requestHeaders\.get\("host"\) \?\? requestHeaders\.get\("x-forwarded-host"\)/);
  assert.match(page, /await getCommerceModel\(member\.id, purchasingAccount\)/);
  assert.match(page, /let initialModel: WorkingModelData \| null = null/);
  assert.match(page, /catch \(error\)[\s\S]*initial commerce model preload failed/);
  assert.match(page, /initialModel=\{initialModel\}/);
});

test("the client uses preloaded data and retains the API fallback", () => {
  const source = readFileSync(new URL("app/working-model.tsx", root), "utf8");

  assert.match(source, /useState<Model \| null>\(initialModel\)/);
  assert.match(source, /if \(!initialModel\) void initialModelLoad\.current\(\)/);
  assert.match(source, /const modelUrl = audience \?[^;]+: "\/api\/model"/);
});

test("steady-state authentication and Demo fixtures avoid unconditional writes", () => {
  const review = readFileSync(new URL("lib/review.ts", root), "utf8");
  const commerce = readFileSync(new URL("lib/commerce-store.ts", root), "utf8");
  const custody = readFileSync(new URL("lib/custody-ledger.ts", root), "utf8");
  const steadyStateMemberReturn = review.slice(review.indexOf("if (!member)"));

  assert.match(review, /if \(activeMemberNeedsSync\(/);
  assert.match(review, /INSERT INTO member_balances/);
  assert.doesNotMatch(steadyStateMemberReturn, /INSERT (?:OR IGNORE )?INTO member_balances/);
  assert.match(commerce, /if \(Number\(fixture\?\.readyCount\) === 3\) return/);
  assert.match(commerce, /if \(existing\?\.fixtureVersion === DEMO_LOT_FIXTURE_VERSION\) return/);
  assert.match(custody, /if \(demoAccount\?\.fixtureVersion === DEMO_LOT_FIXTURE_VERSION\) return/);
  assert.ok(
    custody.indexOf("await ensureDemoWorkflowBackfill")
      < custody.indexOf("UPDATE demo_accounts SET fixture_version = ?"),
  );
});
