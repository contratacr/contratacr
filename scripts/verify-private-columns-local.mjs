// Checks migrations 799 to 802 (private columns, follows, search_path, the copy of business-only profiles) against a
// LOCAL Supabase database with every migration applied. It touches no remote database. Use:
//   LOCAL_PG_CONTAINER=supabase_db_<project> LOCAL_PG_DB=postgres node scripts/verify-private-columns-local.mjs
// Without LOCAL_PG_CONTAINER the check is skipped (exit 0).
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

const container = process.env.LOCAL_PG_CONTAINER;
if (!container) {
  console.log("verify-private-columns-local: skipped (set LOCAL_PG_CONTAINER).");
  process.exit(0);
}
const sql = readFileSync(new URL("./sql/verify-private-columns-799-802.sql", import.meta.url), "utf8");
const run = spawnSync("docker", ["exec", "-i", container, "psql", "-U", "postgres", "-d", process.env.LOCAL_PG_DB || "postgres", "-v", "ON_ERROR_STOP=1", "-q"], { input: sql, encoding: "utf8" });
process.stdout.write(run.stdout ?? "");
process.stderr.write(run.stderr ?? "");
if (run.status !== 0 || /ERROR|assert/i.test(run.stderr ?? "")) {
  console.error("verify-private-columns-local: FAILED");
  process.exit(1);
}
console.log("verify-private-columns-local: OK");
