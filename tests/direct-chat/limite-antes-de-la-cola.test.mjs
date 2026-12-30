// Run: node --test tests/direct-chat/limite-antes-de-la-cola.test.mjs
// The limit of use goes before the queue of what is saved first (docs/infra/negocio-primero-d1.md): the real limiter (src/lib/rate-limit.ts), the real object that counts and the real route of a booking,
// with Supabase away. Without RATE_LIMIT_DO=1 the route answers 503 before it reaches the queue: that is why scripts/cloudflare/data-d1-binding.mjs asks for it.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test, { after } from "node:test";
import { ADMIN, EVA, P, sealedSite } from "./_sellado.mjs";
import { bundler, uid } from "./_d1-primero.mjs";

registerHooks({ resolve: (spec, ctx, next) => (spec === "cloudflare:workers" ? { url: `data:text/javascript,${encodeURIComponent("export class DurableObject{constructor(ctx,env){this.ctx=ctx;this.env=env}}")}`, shortCircuit: true } : next(spec, ctx)) });
const { LimiteDeUso } = await import("../../cloudflare-worker-limites.js");
process.env.RATE_LIMIT_PEPPER = "unit-test-pepper-unit-test-pepper-0123456789";
process.env.DIR_VISITOR_PEPPER = "x".repeat(40);
const b = await sealedSite("export * as book from './src/app/api/lugar/[slug]/reservas/route';", { "@/lib/rate-limit": `export const enforceRateLimit=(...a)=>globalThis.__limiter.enforceRateLimit(...a),enforceRateLimitKey=(...a)=>globalThis.__limiter.enforceRateLimitKey(...a);` });
globalThis.__limiter = await bundler({ "@opennextjs/cloudflare": "export const getCloudflareContext=()=>({env:{LIMITES:globalThis.__limits},ctx:{waitUntil(){}}});" })("export * from './src/lib/rate-limit.ts';");
after(() => b.s.pg?.close());
const DAY = new Date(Date.now() - 6 * 3_600_000 + 3 * 86_400_000).toISOString().slice(0, 10), slots = JSON.stringify([0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, time: "12:00", capacity: 60 })));
let n = 0; const next = () => uid(5000 + ++n), book = () => b.call(EVA, b.app.book.POST, { kind: "booking", actionId: next(), reservationId: next(), day: DAY, time: "12:00", partySize: 1, name: "Eva Mora", phone: "7012-3456" }, { params: { slug: "soda-uno" } });
const limits = () => { const all = new Map(); return { idFromName: (k) => k, get: (k) => { if (!all.has(k)) { const data = new Map(); all.set(k, new LimiteDeUso({ storage: { kv: { get: (x) => data.get(x), put: (x, v) => { data.set(x, v); } }, setAlarm: async () => {}, deleteAll: async () => data.clear() } }, {})); } return all.get(k); } }; };
const start = async (limit) => { await b.start(); await b.admin(`insert into dir_reservation_settings(place_id,enabled,waitlist_enabled,party_max,slots,updated_by) values('${P(1)}',true,true,5,'${slots}','${ADMIN}')`); await b.on(); if (limit) process.env.RATE_LIMIT_DO = "1"; else delete process.env.RATE_LIMIT_DO; globalThis.__limits = limits(); b.s.down = true; b.s.next = Array(50).fill("down"); };

test("with Supabase away, a booking is saved with the limits in their object, and the limit still counts", async () => {
  await start(true); const r = await book(); assert.equal(r.status, 200, JSON.stringify([r, b.said, b.s.asked])); assert.equal(b.waits().length, 1);
  const all = []; for (let i = 0; i < 40; i++) all.push((await book()).status); assert.ok(all.includes(429), "the limit is the real one");
});
test("with the limits in Supabase, it is answered 503 before the queue", async () => { await start(false); assert.equal((await book()).status, 503); assert.deepEqual(b.waits(), []); });
