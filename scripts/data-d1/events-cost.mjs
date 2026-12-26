// Rows that D1 writes for each usage event, in a local D1 (workerd): docs/infra/eventos-en-grupo.md. Made-up events; nothing hosted is touched.
//   node scripts/data-d1/events-cost.mjs
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { getPlatformProxy } from "wrangler";

const root = fileURLToPath(new URL("../../", import.meta.url)), dir = mkdtempSync(join(tmpdir(), "events-cost-"));
writeFileSync(join(dir, "wrangler.json"), JSON.stringify({ name: "events-cost", compatibility_date: "2026-07-29", d1_databases: [{ binding: "DB", database_name: "events", database_id: "events" }] }));
const { env, dispose } = await getPlatformProxy({ configPath: join(dir, "wrangler.json"), persist: false }), db = env.DB;
const migration = (name) => readFileSync(`${root}cloudflare/d1/datos/migrations/${name}.sql`, "utf8").replace(/^--.*$/gm, "").split(/;\s*\n/).map((s) => s.trim()).filter(Boolean);
for (const sql of [...migration("0001_areas"), ...migration("0013_activity_sends_costs"), ...migration("0022_account"), ...migration("0028_event_queue")]) await db.prepare(sql).run();
const cost = { written: 0, ms: 0 }, run = async (sql, ...args) => { const { meta } = await db.prepare(sql).bind(...args).run(); cost.written += meta.rows_written; cost.ms += meta.duration; };
const spent = () => { const r = { ...cost }; cost.written = 0; cost.ms = 0; return r; };

// The mix of a day: views of a profile, searches, and views of a job, a promotion or a request (one more index).
const EVENTS = 2000, id = () => crypto.randomUUID(), at = (i) => new Date(Date.UTC(2026, 11, 25) + i * 1000).toISOString(), hash = "a".repeat(64);
const interactions = Array.from({ length: EVENTS }, (_, i) => ({ id: id(), created_at: at(i), event_type: ["profile_view", "search_performed", "job_view", "whatsapp_click"][i % 4], professional_id: i % 4 === 1 ? null : id(), viewer_user_id: i % 3 ? null : id(), visitor_hash: hash, source: "profile", locale: "es", category_id: null, metadata: { runtime: "web_mobile", ...(i % 4 === 2 ? { jobId: id() } : {}) } }));
const journeys = Array.from({ length: EVENTS }, (_, i) => ({ event_id: id(), created_at: at(i), action: "button", target: "action", section: "home", value: null, viewer_user_id: null, visitor_hash: hash, runtime: "web_mobile" }));
const report = [], say = (what, events, r) => report.push({ what, "rows per event": +(r.written / events).toFixed(2), "ms per event": +(r.ms / events).toFixed(3) });

// 1. Each event as a row of the tables that the panel reads: what the copy costs today, and the least that the first design would cost.
const insert = (table, row, key) => { const c = Object.keys(row); return run(`insert into ${table}(_k,_h,_at,_seen,${c}) values(?1,'h',1,1,${c.map((_, i) => `?${i + 2}`)})`, `["${key}"]`, ...c.map((k) => (typeof row[k] === "object" && row[k] ? JSON.stringify(row[k]) : row[k]))); };
for (const e of interactions) await insert("interaction_events", e, e.id);
say("interaction: row of the table", EVENTS, spent());
for (const e of journeys) await insert("app_journey_events", e, e.event_id);
say("journey: row of the table", EVENTS, spent());
await run("update interaction_events set _seen=2"); await run("update app_journey_events set _seen=2");
say("weekly comparison, each row", 2 * EVENTS, spent());

// 2. A row of the queue for each request: put there, and removed once sent.
const queue = async (list, kind, per) => { let n = 0; for (let i = 0; i < list.length; i += per) await run("insert into event_queue(n,at,viewer,kind,events) values(?1,?2,?3,?4,?5)", `${String(Date.now()).padStart(15, "0")}-${id()}`, Date.now(), null, kind, JSON.stringify(list.slice(i, i + per))), n++; for (; n > 0; n -= 100) await run("delete from event_queue where n in(select n from event_queue order by n limit 100)"); };
await queue(interactions, "interaction", 1); say("interaction: queue, in and out", EVENTS, spent());
for (const per of [1, 5, 20]) { await queue(journeys, "journey", per); say(`journey: queue, ${per} in each request`, EVENTS, spent()); }
console.table(report);
await dispose();
