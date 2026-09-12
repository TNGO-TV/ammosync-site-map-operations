import { readFileSync, writeFileSync } from "node:fs";
const journal = JSON.parse(readFileSync("drizzle/meta/_journal.json", "utf8"));
const entry = journal.entries.at(-1);
if (entry.idx !== 27) throw new Error("Unexpected migration sequence");
const path = `drizzle/${entry.tag}.sql`;
let sql = readFileSync(path, "utf8");
if (/DROP TABLE|DELETE FROM|__new_/i.test(sql)) throw new Error("Destructive migration rejected");
const trigger = `\n--> statement-breakpoint\nCREATE TRIGGER tervory_job_write_guard
BEFORE INSERT ON tervory_job_write_guards
WHEN NOT EXISTS (
  SELECT 1 FROM tervory_processing_jobs j
  WHERE j.id = NEW.job_id AND j.status = 'RUNNING'
    AND j.lease_token = NEW.lease_token
    AND j.lease_expires_at > NEW.checked_at
    AND j.cursor_record = NEW.cursor_record
)
BEGIN
  SELECT RAISE(ABORT, 'TERVORY_JOB_LEASE_LOST');
END;\n`;
sql += trigger;
writeFileSync(path, sql);
const before = JSON.parse(readFileSync("drizzle/meta/0026_snapshot.json", "utf8"));
const after = JSON.parse(readFileSync("drizzle/meta/0027_snapshot.json", "utf8"));
const changed = Object.fromEntries(Object.entries(after.tables).filter(([k,v]) => JSON.stringify(before.tables[k]) !== JSON.stringify(v)));
if (Object.keys(changed).some(k => !k.startsWith("tervory_"))) throw new Error("Non-Tervory schema change");
if (Object.keys(before.tables).some(k => !after.tables[k])) throw new Error("Table removal rejected");
console.log("TERVORY_MIGRATION=" + JSON.stringify({ entry, sql, snapshot: { ...after, tables: changed } }));
