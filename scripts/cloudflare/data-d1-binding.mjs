// Adds the private D1 copy of the catalogue, events, e-mail, audit, reviews, saved lists and place pages (docs/infra/areas-d1.md, resenas-d1.md, guardados-d1.md, ficha-d1.md) to the runner's copy of a wrangler
// file, just before its deploy. Test and production have different databases, so the binding is not in the repository. Without
// DATA_D1_DATABASE_ID (a variable of each GitHub Environment) it changes nothing and everything is read from Supabase.
//   node scripts/cloudflare/data-d1-binding.mjs wrangler.jsonc
import { readFileSync, writeFileSync } from "node:fs";

const file = process.argv[2], { DATA_D1_DATABASE_ID: id, EFFECTIVE_TARGET_ENVIRONMENT: target } = process.env;
if (!id) { console.log("data D1 copy: not configured"); process.exit(0); }
if (!file || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id) || id.startsWith("00000000-")) { console.error("data D1 copy: invalid file or id"); process.exit(1); }
const name = target === "production" ? "contratacr-datos" : "contratacr-datos-test";
// GitHub keeps 100 variables in each Environment, and test has them all (2026-12-27). The new switches go together in one, D1_SWITCHES="COMPARE_D1_SYNC=1 COMPARE_D1_READ=1"; one with its own variable keeps that one.
const together = (process.env.D1_SWITCHES ?? "").split(/\s+/).filter(Boolean).map((pair) => /^([A-Z][A-Z0-9_]*)=([01])$/.exec(pair) ?? pair);
const unread = together.filter((pair) => typeof pair === "string");
if (unread.length) { console.error(`data D1 copy: not understood in D1_SWITCHES: ${unread.join(" ")}`); process.exit(1); }
for (const [, key, value] of together) process.env[key] ||= value;
const known = new Set();
// Each one is on only when its variable is 1.
const switches = ["CATALOG", "EVENTS", "EMAIL", "AUDIT", "REVIEWS", "SAVED", "PLACE", "BUSINESS", "QUESTIONS", "QUEUES", "CONTACTS", "CLAIMS", "LISTINGS", "BOARDS", "ACTIVITY", "SENDS", "COSTS", "NOTICES", "CHAT", "REQUESTS", "JOBS", "PRICES", "FAVORITES", "FOLLOWUPS", "REVIEW_VOTES", "STATS", "QUOTES", "SUPPORT", "LINKS", "SESSIONS", "BAR", "REACH", "PEOPLE", "SANCTIONS", "HELD_FILES", "OWN_ROWS", "COMPARE", "APP_PHONES", "STATES"].flatMap((area) => [`${area}_D1_SYNC`, `${area}_D1_READ`])
  .map((key) => [key, process.env[key] === "1" ? "1" : "0"])
  // The scheduled jobs ask once whether there is work (docs/infra/tareas-con-una-pregunta.md).
  .concat([["CRON_ONE_QUESTION", process.env.CRON_ONE_QUESTION === "1" ? "1" : "0"]])
  // An open conversation is read again without what is not needed (docs/infra/mensajes-relectura.md).
  .concat([["CHAT_LEAN_REREAD", process.env.CHAT_LEAN_REREAD === "1" ? "1" : "0"]])
  // The number of unread messages from the copy of the chat, of the moment (docs/infra/sin-leer-d1.md).
  .concat([["CHAT_UNREAD_D1", process.env.CHAT_UNREAD_D1 === "1" ? "1" : "0"]])
  // Whose a conversation is, from the copy, before somebody writes to it (docs/infra/mensajes-do.md, section 16).
  .concat([["CHAT_CHECK_D1", process.env.CHAT_CHECK_D1 === "1" ? "1" : "0"]])
  // Whether an account was already invited to review ContrataCR on Google (the same document, section 17).
  .concat([["REVIEW_INVITE_D1", process.env.REVIEW_INVITE_D1 === "1" ? "1" : "0"]])
  // A phone that Supabase already recorded today is not recorded again at each start (docs/infra/push-directo.md, last section).
  .concat([["PHONE_SEEN_D1", process.env.PHONE_SEEN_D1 === "1" ? "1" : "0"]])
  // The search, the activity, support and what the assistant saves know who it is by the sessions in D1 (docs/infra/sesion-en-d1.md, section 8).
  .concat([["SESSION_DOORS_D1", process.env.SESSION_DOORS_D1 === "1" ? "1" : "0"]])
  // The permission of a request to /api/pro in one question (docs/infra/pro-permiso-una-pregunta.md).
  .concat([["PRO_PERMISSION_ONE_QUESTION", process.env.PRO_PERMISSION_ONE_QUESTION === "1" ? "1" : "0"]])
  // The same, with what the middleware asks (section 9 of that document).
  .concat([["PRO_PERMISSION_GATE", process.env.PRO_PERMISSION_GATE === "1" ? "1" : "0"]])
  // Mensajes open with both realtime channels down reads again on a clock (docs/infra/mensajes-repaso-de-respaldo.md).
  .concat([["CHAT_FALLBACK_POLL", process.env.CHAT_FALLBACK_POLL === "1" ? "1" : "0"]])
  // The accounts are asked in D1 (docs/infra/cuentas-d1.md, section 12); its base is bound by accounts-d1-binding.mjs, and `leads` there decides.
  .concat([["ACCOUNTS_D1", process.env.ACCOUNTS_D1 === "1" ? "1" : "0"]])
  // The assistant: the model answers first and the code checks it (docs/asistente/rondas.md, round 92). Not of D1; it travels here because the Environment has no room.
  .concat([["ASISTENTE_ORDEN", process.env.ASISTENTE_ORDEN === "1" ? "1" : "0"]])
  // D1 saves first (docs/infra/escrituras-d1.md), and the notices that the site gives instead of a trigger (docs/infra/avisos-del-sitio.md). Never set is not the same as 0: with 0 there may still be something in the queue, or noted.
  .concat(["FAVORITES_D1_WRITE", "FOLLOWUPS_D1_WRITE", "REVIEW_VOTES_D1_WRITE", "SAVED_D1_WRITE", "PLACE_D1_WRITE", "QUESTIONS_D1_WRITE", "USAGE_EVENTS_D1_WRITE", "USAGE_SCREENS_D1_WRITE", "VISITS_D1_WRITE", "NOTICES_D1_WRITE", "REQUESTS_D1_WRITE", "JOBS_D1_WRITE", "STATES_D1_WRITE", "BUSINESS_D1_WRITE", "CLAIMS_D1_WRITE", "RESERVATIONS_D1_WRITE", "SUPPORT_D1_WRITE", "MAIL_D1_WRITE", "GUEST_REVIEWS_D1_WRITE", "LISTINGS_D1_WRITE", "TEAM_D1_WRITE", "NOTICES_FROM_SITE"].map((key) => [key, process.env[key] === "1" ? "1" : process.env[key] ? "0" : ""]))
  .map((pair) => { known.add(pair[0]); return pair; })
  // Only what says something is written, and all of it in one value: Cloudflare accepts 128 text values in a Worker, secrets included, and one for each switch went
  // over it (2026-12-27). Each Worker opens it again (src/lib/cloudflare/interruptores.ts). A D1 first that was set to 0 is still written, since it may have something in the queue.
  .filter(([key, value]) => value === "1" || (value && /_WRITE$|^NOTICES_FROM_SITE$/.test(key)));
// Not of these copies: the workflow reads it there to deploy the push queue, and push-binding.mjs writes it only with its binding (docs/infra/push-do.md).
known.add("PUSH_COLA_DO");
// Neither is this one: files-r2-binding.mjs reads it (docs/infra/archivos-r2.md).
known.add("FILES_R2");
// Nor this one: contact-d1-binding.mjs (docs/infra/datos-de-contacto.md).
known.add("CONTACT_D1");
// Nor this one: data-door-binding.mjs (docs/infra/puerta-de-datos.md).
known.add("DATA_DOOR_D1");
// Nor this one, of the same file: the door of the data for the scripts of the team.
known.add("DATA_SCRIPTS_D1");
// Nor these two: business-binding.mjs (docs/infra/negocio-en-objetos.md).
known.add("PRO_NEGOCIO_DO").add("PRO_NEGOCIO_PASE");
const unknown = together.filter(([, key]) => !known.has(key)).map(([, key]) => key);
if (unknown.length) { console.error(`data D1 copy: no such switch in D1_SWITCHES: ${unknown.join(" ")}`); process.exit(1); }
const text = readFileSync(file, "utf8");
if (text.includes('"DATOS_D1"')) { console.error(`data D1 copy: already bound in ${file}`); process.exit(1); }
// While Supabase does not answer, the limits in Postgres answer 503 before a route reaches its queue (docs/pro/rate-limits.md): what D1 saves first needs them in their Durable Object, which
// rate-limit-binding.mjs has just written in this same file. Not these three: they only count visits and screens, and their limits let the request go on.
const COUNTS = ["VISITS_D1_WRITE", "USAGE_EVENTS_D1_WRITE", "USAGE_SCREENS_D1_WRITE"];
const first = switches.filter(([key, value]) => value === "1" && key.endsWith("_D1_WRITE") && !COUNTS.includes(key)).map(([key]) => key);
if (first.length && !/"RATE_LIMIT_DO":\s*"1"/.test(text)) { console.error(`data D1 copy: ${first.join(", ")} without RATE_LIMIT_DO=1 in ${file}: set RATE_LIMIT_DO=on first`); process.exit(1); }
if (!/"vars":\s*\{/.test(text)) { console.error(`data D1 copy: blocks not found in ${file}`); process.exit(1); }
const next = text.replace(/"d1_databases":\s*\[/, (m) => `${m}\n    ${JSON.stringify({ binding: "DATOS_D1", database_name: name, database_id: id })},`)
  .replace(/"vars":\s*\{/, (m) => `${m}${switches.length ? `\n    "DATOS_D1_INTERRUPTORES": "${switches.map(([key, value]) => `${key}=${value}`).join(" ")}",` : ""}`);
if (!next.includes('"DATOS_D1"')) { console.error(`data D1 copy: blocks not found in ${file}`); process.exit(1); }
writeFileSync(file, next);
console.log(`data D1 copy: ${name} bound in ${file} (${switches.filter(([, value]) => value === "1").map(([key]) => key).join(", ") || "every area off"})`);
