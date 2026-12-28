// The «only» input of supabase-migrations.yml: takes the files of the pending migrations that were not chosen out of this checkout.
//   node scripts/ci/keep-only-migrations.mjs <output of `supabase db push --dry-run`> 922,940
import { existsSync, readFileSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** {keep, drop}: file names. Throws when what was asked is not exactly a list of pending migrations. */
export function chosen(plan, only) {
  const pending = [...new Set(plan.match(/[0-9]{3,}_[A-Za-z0-9._-]+\.sql/g) ?? [])], asked = only.split(",").map((x) => x.trim());
  if (!asked.every((x) => /^[0-9]{3}$/.test(x)) || new Set(asked).size !== asked.length) throw new Error(`Not a list of numbers: ${only}`);
  const missing = asked.filter((n) => pending.filter((f) => f.startsWith(`${n}_`)).length !== 1);
  if (missing.length) throw new Error(`Not pending here: ${missing.join(", ")}`);
  const keep = pending.filter((f) => asked.includes(f.slice(0, 3)));
  return { keep, drop: pending.filter((f) => !keep.includes(f)) };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  // It deletes files: only in the copy of a runner.
  if (!process.env.GITHUB_ACTIONS) { console.error("Only in GitHub Actions."); process.exit(1); }
  try {
    const { keep, drop } = chosen(readFileSync(process.argv[2], "utf8"), process.argv[3] ?? ""), at = (f) => join("supabase/migrations", f);
    for (const f of [...keep, ...drop]) if (!existsSync(at(f))) throw new Error(`No file: ${f}`);
    for (const f of drop) rmSync(at(f));
    console.log(`Chosen: ${keep.join(", ")}\nStill pending after this run: ${drop.length}`);
  } catch (e) { console.error(`::error::${e.message}`); process.exit(1); }
}
