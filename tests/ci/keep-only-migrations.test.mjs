import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { chosen } from "../../scripts/ci/keep-only-migrations.mjs";

const plan = "Would push these migrations:\n \u2022 845_a.sql\n \u2022 922_b.sql\n \u2022 940_c.sql\n";
test("only the chosen pending migrations stay", () => {
  assert.deepEqual(chosen(plan, "922, 940"), { keep: ["922_b.sql", "940_c.sql"], drop: ["845_a.sql"] });
});
test("a number that is not pending, repeated or badly written stops the run", () => {
  for (const only of ["900", "922,900", "922,922", "92", "922;940", "922,", "../922", ""]) assert.throws(() => chosen(plan, only), undefined, only);
  assert.throws(() => chosen("Remote database is up to date.", "922"));
});
test("it does nothing outside GitHub, and the workflow chooses before it plans or applies", () => {
  const env = { ...process.env }; delete env.GITHUB_ACTIONS;
  assert.equal(spawnSync(process.execPath, ["scripts/ci/keep-only-migrations.mjs", "x", "922"], { env }).status, 1);
  const yml = readFileSync(".github/workflows/supabase-migrations.yml", "utf8"), at = (name) => yml.indexOf(`- name: ${name}\n`);
  assert.ok(at("Validate target") < at("Keep only the chosen migrations") && at("Keep only the chosen migrations") < at("Plan migrations") && at("Plan migrations") < at("Apply migrations"));
  assert.match(yml, /ONLY: \$\{\{ inputs\.only \}\}/);
  // Only in the environment of its step and in two conditions: never inside a command. Chosen numbers and a part of production exclude each other.
  assert.equal(yml.split("inputs.only").length, 4);
  assert.match(yml, /- name: Keep only the chosen migrations\n\s+if: \$\{\{ inputs\.bootstrap == false && inputs\.only != '' \}\}/);
  assert.match(yml, /- name: Only the part that goes now \(production\)\n\s+if: \$\{\{ inputs\.target == 'production' && inputs\.only == '' && /);
});
