import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);

test("every migration is journaled in order and remains remotely parseable", async () => {
  const migrationDirectory = new URL("drizzle/", root);
  const migrationNames = (await readdir(migrationDirectory))
    .filter((name) => name.endsWith(".sql"))
    .sort();
  const journal = JSON.parse(await readFile(new URL("drizzle/meta/_journal.json", root), "utf8"));
  const journalNames = journal.entries.map(({ tag }) => `${tag}.sql`);

  assert.deepEqual(journalNames, migrationNames);
  assert.deepEqual(
    journal.entries.map(({ idx }) => idx),
    migrationNames.map((_, index) => index),
  );

  const { unstable_splitSqlQuery } = await import("wrangler");
  for (const migrationName of migrationNames) {
    const migration = await readFile(new URL(`drizzle/${migrationName}`, root), "utf8");
    assert.equal(migration.includes("\r"), false, `${migrationName} must remain LF-only`);

    const drizzleStatements = migration
      .split("--> statement-breakpoint")
      .map((statement) => statement.trim())
      .filter(Boolean);
    const remoteStatements = unstable_splitSqlQuery(migration);

    assert.ok(drizzleStatements.length > 0, `${migrationName} has no Drizzle statements`);
    assert.ok(remoteStatements.length > 0, `${migrationName} has no remotely executable statements`);
    for (const statement of remoteStatements) {
      assert.ok(
        Buffer.byteLength(statement, "utf8") < 90_000,
        `${migrationName} contains an oversized remote D1 statement`,
      );
      assert.ok(
        1 + (statement.match(/\b(?:UNION|INTERSECT|EXCEPT)\b/gi)?.length ?? 0) <= 5,
        `${migrationName} exceeds the remote D1 compound-select limit`,
      );
    }
  }
});
