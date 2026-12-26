// The push queue in Durable Objects (docs/infra/push-do.md), in the runner's copy of a wrangler file just before its deploy.
//   node scripts/cloudflare/push-binding.mjs wrangler.jsonc         the site: the PUSH_COLA binding and PUSH_COLA_DO=1. Without
//     PUSH_COLA_WORKER (set by the workflow only after the queue's own Worker is deployed) it changes nothing.
//   node scripts/cloudflare/push-binding.mjs wrangler.push.jsonc    the queue: which site it asks (SITIO_WORKER, SITIO_URL).
import { readFileSync, writeFileSync } from "node:fs";

const file = process.argv[2], { PUSH_COLA_WORKER: worker, SITIO_WORKER: site, SITIO_URL: url } = process.env;
const fail = (why) => { console.error(`push queue: ${why}`); process.exit(1); };
if (!file) fail("no file");
const text = readFileSync(file, "utf8");
let next;
if (file.endsWith("wrangler.push.jsonc")) {
  if (!/^contratacr(-preview)?$/.test(site ?? "") || !/^https:\/\/[\w.-]+\/?$/.test(url ?? "")) fail("invalid site");
  next = text.replace('"service": "contratacr-preview"', `"service": "${site}"`).replace("https://sitio.invalid", url.replace(/\/$/, ""));
  if (!next.includes(`"service": "${site}"`) || next.includes("sitio.invalid")) fail(`site not found in ${file}`);
} else {
  if (!worker) { console.log("push queue: Supabase (Durable Object off)"); process.exit(0); }
  if (!/^contratacr-push(-preview)?$/.test(worker)) fail("invalid Worker name");
  if (text.includes('"PUSH_COLA"')) fail(`already bound in ${file}`);
  const binding = JSON.stringify({ name: "PUSH_COLA", class_name: "ColaDePush", script_name: worker });
  // The live counter, the rate limits or realtime may have added the block before.
  const existing = /"durable_objects":\s*\{\s*"bindings":\s*\[/;
  const bound = existing.test(text) ? text.replace(existing, (m) => `${m}${binding},`) : text.replace(/"vars":\s*\{/, (m) => `"durable_objects": {"bindings":[${binding}]},\n  ${m}`);
  next = bound.replace(/"vars":\s*\{/, (m) => `${m}\n    "PUSH_COLA_DO": "1",`);
  if (!next.includes('"PUSH_COLA"') || !next.includes('"PUSH_COLA_DO"')) fail(`vars block not found in ${file}`);
}
writeFileSync(file, next);
console.log(`push queue: ${worker ?? site} bound in ${file}`);
