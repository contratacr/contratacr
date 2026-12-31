// Run: node --test tests/direct-chat/cuentas-llaves.test.mjs
// The secret of the accounts (scripts/cuentas/llaves.mjs, docs/infra/cuentas-d1.md, section 12) with a keychain and a wrangler made here, first in the PATH: the real ones are never
// called, and every value is thrown away. Contracts: nothing is printed but names; without all of it nothing is sent; one Worker that fails is said, and repeating is safe.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { generateKeyPairSync } from "node:crypto";
import { chmodSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test, { after } from "node:test";

const dir = mkdtempSync(join(tmpdir(), "llaves-")), file = (n) => join(dir, n); after(() => rmSync(dir, { recursive: true, force: true }));
const program = (name, js) => { writeFileSync(file(name), `#!${process.execPath}\n${js}`); chmodSync(file(name), 0o755); };
program("security", `const fs=require("fs"),a=process.argv.slice(2),d=${JSON.stringify(dir)};
if(a[0]==="find-generic-password"){const f=d+"/k-"+a[a.indexOf("-s")+1];if(!fs.existsSync(f))process.exit(44);process.stdout.write(fs.readFileSync(f,"utf8"));}
else{const m=/-a (\\S+) -s (\\S+)( -U)? -w "([^"]*)"/.exec(fs.readFileSync(0,"utf8"));fs.writeFileSync(d+"/k-"+m[2],m[4]);}`);
program("npx", `const fs=require("fs"),a=process.argv.slice(2),d=${JSON.stringify(dir)},w=a[a.indexOf("--name")+1];
if(fs.existsSync(d+"/falla-"+w))process.exit(1);
if(a[2]==="put"){fs.writeFileSync(d+"/w-"+w,fs.readFileSync(0,"utf8"));fs.appendFileSync(d+"/args",a.join(" ")+"\\n");}
else process.stdout.write(JSON.stringify(fs.existsSync(d+"/w-"+w)?[{name:"ACCOUNTS_KEYS",type:"secret_text"}]:[]));`);
const run = (args, input = "") => { const r = spawnSync(process.execPath, ["scripts/cuentas/llaves.mjs", ...args], { encoding: "utf8", input, env: { PATH: `${dir}:${dirname(process.execPath)}`, HOME: dir } }); return { code: r.status, says: r.stdout + r.stderr }; };
const IDS = ["--google=web.invalid", "--ios=ios.invalid", "--apple=com.invalid.web", "--key=LLAVE"], sent = () => readdirSync(dir).filter((f) => f.startsWith("w-")).sort();
const P8 = generateKeyPairSync("ec", { namedCurve: "P-256" }).privateKey.export({ type: "pkcs8", format: "pem" });

test("from nothing to the three Workers, saying names and never a value", () => {
  assert.equal(run(["crear"]).code, 0); const first = readFileSync(file("k-ACCOUNTS_SIGN"), "utf8"); assert.equal(run(["crear"]).code, 1, "it never replaces one that is there"); assert.equal(readFileSync(file("k-ACCOUNTS_SIGN"), "utf8"), first);
  const half = run(["poner", ...IDS]); assert.equal(half.code, 1); assert.match(half.says, /missing in the keychain: google, apple, resend/); assert.deepEqual(sent(), [], "nothing is sent half made");
  assert.equal(run(["guardar", "resend"], "correo-secreto\n").code, 0); assert.equal(run(["guardar", "google"], "google-secreto").code, 0);
  run(["guardar", "apple"], "no es una llave"); const odd = run(["poner", ...IDS]); assert.equal(odd.code, 1); assert.match(odd.says, /apple/); assert.deepEqual(sent(), []);
  assert.equal(run(["guardar", "apple"], P8).code, 0); assert.match(run(["poner", ...IDS.slice(0, 3)]).says, /--key/); assert.deepEqual(sent(), []);
  writeFileSync(file("falla-contratacr-pro-preview"), ""); const two = run(["poner", ...IDS]); assert.equal(two.code, 1); assert.match(two.says, /NO {2}contratacr-pro-preview/); assert.match(two.says, /ok {2}contratacr-aux-preview/); assert.equal(sent().length, 2);
  rmSync(file("falla-contratacr-pro-preview")); const done = run(["poner", ...IDS]); assert.equal(done.code, 0, done.says); assert.deepEqual(sent(), ["w-contratacr-aux-preview", "w-contratacr-preview", "w-contratacr-pro-preview"]);
  const [text, ...rest] = sent().map((f) => readFileSync(file(f), "utf8")); for (const r of rest) assert.equal(r, text, "the same in the three"); const w = JSON.parse(text);
  assert.deepEqual([w.google.client, w.google.audiences, w.google.secret, w.apple.team, w.apple.audiences, w.apple.key, w.resend], ["web.invalid", ["ios.invalid"], "google-secreto", "LPB3Q4LJ5Z", ["com.contratacr.app"], "LLAVE", "correo-secreto"]);
  assert.ok(existsSync(file("args"))); for (const secret of [w.pepper, w.vault, w.sign.d, "google-secreto", "correo-secreto", P8.split("\n")[1]]) for (const out of [half, odd, two, done, run(["revisar", ...IDS])]) assert.ok(!out.says.includes(secret)); assert.ok(!readFileSync(file("args"), "utf8").includes("secreto"), "nor in the arguments, which others can see");
});

test("the Workers and the application are the ones that are published", () => {
  const text = readFileSync("scripts/cuentas/llaves.mjs", "utf8"), flow = readFileSync(".github/workflows/cloudflare-compatibility.yml", "utf8"); for (const w of ["contratacr-preview", "contratacr-pro-preview", "contratacr-aux-preview"]) { assert.ok(text.includes(`"${w}"`)); assert.ok(flow.includes(w)); }
  assert.ok(readFileSync("public/.well-known/apple-app-site-association", "utf8").includes("LPB3Q4LJ5Z.com.contratacr.app"));
});
