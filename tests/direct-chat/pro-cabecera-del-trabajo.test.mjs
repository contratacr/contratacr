// Run: node --test tests/direct-chat/pro-cabecera-del-trabajo.test.mjs
// The header of a job, asked once for all its blocks (src/lib/pro/work-facts.ts). Contracts: one request for whoever asks in the same instant; nobody gets an answer
// that left before its question; an old answer never covers a new one; what is on screen stays while it is read again; nothing stays after the last block leaves.
import assert from "node:assert/strict";
import test from "node:test";
import { bundler } from "./_d1-primero.mjs";

const { workFactsStore, WORK_FACTS_EVENTS } = await bundler({})("export * from './src/lib/pro/work-facts';");
const tick = async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); };
function scene() {
  const events = new Map(), reads = [], target = { addEventListener: (n, f) => events.set(n, (events.get(n) ?? new Set()).add(f)), removeEventListener: (n, f) => events.get(n)?.delete(f) };
  const store = workFactsStore((id) => new Promise((yes, no) => reads.push({ id, says: (phase, workId = id) => { yes({ workId, phase, planStart: null, planEnd: null, contractStatus: null, estimateAccepted: false }); return tick(); }, fails: () => { no(new Error("x")); return tick(); } })), target);
  const block = (id) => { const b = { seen: [] }; b.leave = store.show(id, () => b.seen.push(store.state(id).facts?.phase ?? null)); store.ask(id); return b; };
  return { store, reads, block, say: (n) => { for (const f of [...(events.get(n) ?? [])]) f(); }, listening: () => [...events.values()].reduce((n, s) => n + s.size, 0) };
}

test("five blocks that open together ask once, and all of them change at once", async () => {
  const s = scene(), all = Array.from({ length: 5 }, () => s.block("a")); await tick(); assert.equal(s.reads.length, 1);
  await s.reads[0].says("new"); for (const b of all) assert.deepEqual(b.seen, ["new"]); assert.deepEqual(s.store.state("a"), { facts: { workId: "a", phase: "new", planStart: null, planEnd: null, contractStatus: null, estimateAccepted: false }, failed: false });
  assert.equal(s.store.state("a"), s.store.state("a"), "the same object: React does not paint twice");
});
test("after saving: the request that had left before does not answer the one that asks now, whatever arrives first", async () => {
  for (const oldFirst of [true, false]) {
    const s = scene(), b = s.block("a"); await tick(); s.store.ask("a"); await tick(); assert.equal(s.reads.length, 2, "another one leaves");
    if (oldFirst) { await s.reads[0].says("new"); await s.reads[1].says("contracted"); } else { await s.reads[1].says("contracted"); await s.reads[0].says("new"); }
    assert.equal(s.store.state("a").facts.phase, "contracted"); assert.deepEqual(b.seen, ["contracted"], "the old one is never painted");
  }
});
test("reading again keeps what is on screen: no gap, and a failure does not erase it", async () => {
  const s = scene(), b = s.block("a"); await tick(); await s.reads[0].says("new"); s.store.ask("a"); await tick(); assert.equal(s.store.state("a").facts.phase, "new"); await s.reads[1].fails(); assert.deepEqual([s.store.state("a").facts.phase, s.store.state("a").failed], ["new", true]);
  s.store.retry("a"); assert.equal(s.store.state("a").failed, false); await tick(); await s.reads[2].says("quoting"); assert.ok(!b.seen.includes(null)); assert.equal(s.store.state("a").facts.phase, "quoting");
});
test("each event reads once, however many blocks there are; a block that comes later reads by itself and shows meanwhile what there is", async () => {
  const s = scene(); s.block("a"); s.block("a"); s.block("a"); await tick(); await s.reads[0].says("new");
  for (const [i, name] of [...WORK_FACTS_EVENTS].entries()) { s.say(name); await tick(); assert.equal(s.reads.length, i + 2, name); await s.reads[i + 1].says("new"); }
  const late = s.block("a"); assert.equal(s.store.state("a").facts.phase, "new"); await tick(); assert.equal(s.reads.length, 5); await s.reads[4].says("scheduled"); assert.deepEqual(late.seen, ["scheduled"]);
});
test("two jobs do not mix, and an answer about another one is not believed", async () => {
  const s = scene(); s.block("a"); s.block("b"); await tick(); assert.deepEqual(s.reads.map((r) => r.id), ["a", "b"]); await s.reads[0].says("new"); assert.equal(s.store.state("b").facts, null);
  await s.reads[1].says("completed", "a"); assert.deepEqual(s.store.state("b"), { facts: null, failed: true }); assert.equal(s.store.state("a").facts.phase, "new");
});
test("when the last block leaves nothing is kept: no listener, no answer, and one on its way is thrown away", async () => {
  const s = scene(), one = s.block("a"), two = s.block("a"); await tick(); await s.reads[0].says("new"); one.leave(); assert.equal(s.store.state("a").facts.phase, "new"); s.store.ask("a"); await tick(); two.leave(); assert.equal(s.store.state("a").facts, null); assert.equal(s.listening(), 0);
  const back = s.block("a"); await s.reads[1].says("old"); assert.equal(s.store.state("a").facts, null); await tick(); await s.reads[2].says("in_progress"); assert.deepEqual(back.seen, ["in_progress"]); s.store.ask("otro"); await tick(); assert.equal(s.reads.length, 3, "nobody shows it: it is not read");
});
