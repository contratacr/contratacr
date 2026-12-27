// Run: node --test tests/ci/ensayo-del-cambio.test.mjs
// The rehearsal of the night of the change (scripts/cambio/ensayo.mjs) refuses anything hosted before it does anything: not even Docker is asked. The rehearsal itself is run by hand.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

const PRODUCTION = "kskueodxaksxvjrysouw", bin = mkdtempSync(join(tmpdir(), "ensayo-")), used = join(bin, "used");
writeFileSync(join(bin, "docker"), `#!/bin/sh\necho x >> ${used}\nexit 1\n`); chmodSync(join(bin, "docker"), 0o755);
const run = (args, env = {}) => { const r = spawnSync(process.execPath, ["scripts/cambio/ensayo.mjs", ...args], { encoding: "utf8", timeout: 60_000, env: { PATH: `${bin}:${process.env.PATH}`, HOME: process.env.HOME, ...env } }); return { code: r.status, out: r.stdout + r.stderr }; };

test("production, with or without the mark, and any other hosted database: nothing runs", () => {
  for (const [args, env, says] of [[[`--from=${PRODUCTION}`], {}, /does not run against production/], [[], { NEXT_PUBLIC_SUPABASE_URL: `https://${PRODUCTION}.supabase.co` }, /does not run against production/], [["--from=db.abcdefghijklmnopqrst.supabase.co"], {}, /nor any hosted/],
    [["--production"], {}, /by hand/], [[`--project=${PRODUCTION}`], {}, /I do not know|does not run/], [["--from=otra;cosa"], {}, /--from/], [["--break=nada"], {}, /--break/]]) {
    const r = run(args, env); assert.notEqual(r.code, 0, String(args)); assert.match(r.out, says, String(args));
  }
  assert.ok(!existsSync(used), "Docker was not asked");
});
