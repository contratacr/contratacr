// The secret of the accounts (ACCOUNTS_KEYS, src/lib/cuentas/secretos.ts), kept in the keychain of the Mac. It never writes a value on a screen: only to another program.
//   node scripts/cuentas/llaves.mjs crear                       pepper, vault and the ES256 key that signs. It never replaces one that is there
//   pbpaste | node scripts/cuentas/llaves.mjs guardar resend    also google; and apple, with the .p8 file:  … guardar apple < AuthKey.p8
//   node scripts/cuentas/llaves.mjs firma | pbcopy              the private key, to import it in Supabase
//   node scripts/cuentas/llaves.mjs revisar <options>           that everything is there and is valid. Says the `kid`, which is public
//   node scripts/cuentas/llaves.mjs poner <options>             the same check, and the secret in the three Workers of test. Off, nobody reads it
//   node scripts/cuentas/llaves.mjs secreto <options> | npx wrangler secret put ACCOUNTS_KEYS --name <worker>      one by one
// Options, all public: --google=<web client> --ios=<iOS client> --apple=<services id> --key=<key id>  and, if Supabase gave the key another name, --kid=<name>. --app and --team are the ones of the published application.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const [what, name] = process.argv.slice(2), OURS = { app: "com.contratacr.app", team: "LPB3Q4LJ5Z" }, option = (k) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) || OURS[k] || "", fail = (why) => { console.error(why); process.exit(1); };
const WORKERS = ["contratacr-preview", "contratacr-pro-preview", "contratacr-aux-preview"], ACCOUNT = "contratacr-test", item = (n) => `ACCOUNTS_${n.toUpperCase()}`;
// The value goes and comes in base64, so that the keychain gives back exactly what it got, and never in the arguments, which others can see.
const read = (n) => { try { return Buffer.from(execFileSync("security", ["find-generic-password", "-a", ACCOUNT, "-s", item(n), "-w"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim(), "base64").toString("utf8"); } catch { return null; } };
const keep = (n, value, replace = false) => { execFileSync("security", ["-i"], { input: `add-generic-password -a ${ACCOUNT} -s ${item(n)}${replace ? " -U" : ""} -w "${Buffer.from(value).toString("base64")}"\n`, stdio: ["pipe", "ignore", "ignore"] }); if (read(n) !== value) fail(`${item(n)}: the keychain did not keep it`); };
const random = () => Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64url");
const toProgram = (text) => { if (process.stdout.isTTY) fail("this is secret: send it to another program with |"); process.stdout.write(text); };

async function written() {
  const [pepper, vault, sign, google, apple, resend] = ["pepper", "vault", "sign", "google", "apple", "resend"].map(read), missing = Object.entries({ pepper, vault, sign, google, apple, resend }).filter(([, v]) => !v).map(([k]) => k);
  if (missing.length) fail(`missing in the keychain: ${missing.join(", ")}`);
  const absent = ["google", "apple", "app", "team", "key"].filter((k) => !option(k)); if (absent.length) fail(`missing options: ${absent.map((k) => `--${k}`).join(" ")}`);
  const key = JSON.parse(sign), pem = apple.replace(/-----[^-]+-----|\s/g, "");
  await crypto.subtle.importKey("jwk", { kty: key.kty, crv: key.crv, x: key.x, y: key.y, d: key.d }, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]).catch(() => fail("sign: it is not an ES256 key"));
  await crypto.subtle.importKey("pkcs8", Buffer.from(pem, "base64"), { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]).catch(() => fail("apple: it is not the .p8 key"));
  if (Buffer.from(vault, "base64url").length !== 32 || pepper.length < 32) fail("pepper or vault: too short");
  return { pepper, vault, sign: { ...key, kid: option("kid") || key.kid }, google: { client: option("google"), audiences: option("ios") ? [option("ios")] : [], secret: google }, apple: { client: option("apple"), audiences: [option("app")], team: option("team"), key: option("key"), p8: apple }, resend };
}

if (what === "crear") {
  if (["pepper", "vault", "sign"].some(read)) fail("they are already there: nothing was changed");
  const jwk = await crypto.subtle.exportKey("jwk", (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"])).privateKey), { kty, crv, x, y, d } = jwk;
  keep("pepper", random()); keep("vault", random()); keep("sign", JSON.stringify({ kty, kid: crypto.randomUUID(), use: "sig", key_ops: ["sign", "verify"], alg: "ES256", ext: true, d, crv, x, y })); console.log("created: pepper, vault, sign");
} else if (what === "guardar" && ["resend", "google", "apple"].includes(name)) {
  const value = readFileSync(0, "utf8").trim(); if (!value) fail("nothing arrived"); keep(name, value, true); console.log(`kept: ${name}`);
} else if (what === "firma") { toProgram(read("sign") ?? fail("missing: crear")); }
else if (what === "revisar") { console.log(`complete. kid: ${(await written()).sign.kid}`); }
else if (what === "secreto") { toProgram(JSON.stringify(await written())); }
else if (what === "poner") {
  const text = JSON.stringify(await written()), said = (args, input) => { try { return execFileSync("npx", ["wrangler", "secret", ...args], { encoding: "utf8", input, stdio: ["pipe", "pipe", "ignore"] }); } catch { return null; } };
  // Each one is asked afterwards for the names that it has, never the values. One that fails does not hide the others, and the same command can be repeated.
  const without = WORKERS.filter((w) => said(["put", "ACCOUNTS_KEYS", "--name", w], text) === null || !/"ACCOUNTS_KEYS"/.test(said(["list", "--name", w], "") ?? "")); for (const w of WORKERS) console.log(`${without.includes(w) ? "NO" : "ok"}  ${w}`);
  if (without.length) fail("it is missing in some: repeat the same command");
}
else fail("crear | guardar resend|google|apple | firma | revisar | poner | secreto");
