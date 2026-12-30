// Run: node --test tests/ci/uso-real-en-test.test.mjs
// The use of test (scripts/cambio/uso-real-en-test.mjs) only accepts the project of test, prints no key and never deletes in D1; the rehearsal of a night (noche.mjs) takes nothing hosted. Both run by hand.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

const dir = mkdtempSync(join(tmpdir(), "uso-")), USE = "scripts/cambio/uso-real-en-test.mjs", NIGHT = "scripts/cambio/noche.mjs";
const run = (script, args) => { const r = spawnSync(process.execPath, [script, ...args], { encoding: "utf8", timeout: 60_000, env: { PATH: process.env.PATH, HOME: process.env.HOME } }); return { code: r.status, out: r.stdout + r.stderr }; };
const env = (ref, more = "") => { const f = join(dir, `${ref}.env`); writeFileSync(f, `NEXT_PUBLIC_SUPABASE_URL=https://${ref}.supabase.co\nNEXT_PUBLIC_SUPABASE_ANON_KEY=una-publica\n${"SUPABASE_SERVICE_ROLE_KEY"}=una-secreta\n${more}`); return `--env=${f}`; };

test("another project, a file without the keys, or an argument it does not know: nothing is done, and no key is shown", () => {
  for (const [args, says] of [[[env("kskueodxaksxvjrysouw"), "--ver"], /not those of test/], [[env("abcdefghijklmnopqrst")], /not those of test/], [["--env=/no/existe"], /--env/], [[env("oqheayqqprpciqdvdaqo"), "--production"], /I do not know/], [["--project=otro"], /I do not know/]]) {
    const r = run(USE, args); assert.notEqual(r.code, 0, String(args)); assert.match(r.out, says); assert.doesNotMatch(r.out, /una-secreta|una-publica/);
  }
});
test("of D1 it only reads, and what turns a switch on is only printed", () => {
  const text = readFileSync(USE, "utf8"); assert.equal(text.match(/"d1", "execute"/g).length, 1); assert.match(text, /only a select/); assert.doesNotMatch(text, /contratacr-datos"|contratacr\.com\/(?!api)|--production/);
});
test("the rehearsal of a night takes no address, project or part that does not exist", () => {
  for (const a of [["--project=x"], ["--areas=catalogo", "--production"], ["--from=otra;cosa"]]) assert.match(run(NIGHT, a).out, /I do not know/);
  assert.match(run(NIGHT, ["--areas=catalogo", "--con=nada"]).out, /--con/); assert.match(run(NIGHT, []).out, /--areas/);
});
