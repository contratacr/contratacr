// Direct messages in Durable Objects (docs/infra/mensajes-do.md), in the runner's copy of a wrangler file just before its deploy: the MENSAJES binding and
// MENSAJES_DO=1.   node scripts/cloudflare/messages-binding.mjs wrangler.jsonc
// MENSAJES_DO_READ=1: an open conversation is read again from its object (section 11 of the same document).
// MENSAJES_DO_WRITE=1: a text message is saved first in its object (section 12).
// Without MENSAJES_WORKER (set by the workflow only after the objects' own Worker is deployed) it changes nothing.
import { readFileSync, writeFileSync } from "node:fs";

const file = process.argv[2], worker = process.env.MENSAJES_WORKER;
const fail = (why) => { console.error(`messages: ${why}`); process.exit(1); };
if (!file) fail("no file");
if (!worker) { console.log("messages: Supabase only (Durable Object off)"); process.exit(0); }
if (!/^contratacr-mensajes(-preview)?$/.test(worker)) fail("invalid Worker name");
const text = readFileSync(file, "utf8");
if (text.includes('"MENSAJES"')) fail(`already bound in ${file}`);
const binding = JSON.stringify({ name: "MENSAJES", class_name: "Conversacion", script_name: worker });
// The live counter, the rate limits, realtime or the push queue may have added the block before.
const existing = /"durable_objects":\s*\{\s*"bindings":\s*\[/;
const bound = existing.test(text) ? text.replace(existing, (m) => `${m}${binding},`) : text.replace(/"vars":\s*\{/, (m) => `"durable_objects": {"bindings":[${binding}]},\n  ${m}`);
const next = bound.replace(/"vars":\s*\{/, (m) => `${m}\n    "MENSAJES_DO": "1",${process.env.MENSAJES_DO_READ === "1" ? '\n    "MENSAJES_DO_READ": "1",' : ""}${process.env.MENSAJES_DO_WRITE === "1" ? '\n    "MENSAJES_DO_WRITE": "1",' : ""}`);
if (!next.includes('"MENSAJES"') || !next.includes('"MENSAJES_DO"')) fail(`vars block not found in ${file}`);
writeFileSync(file, next);
console.log(`messages: ${worker} bound in ${file}`);
