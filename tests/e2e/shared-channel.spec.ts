import { test, expect } from "playwright/test";
import { build } from "esbuild";
import { createRequire } from "node:module";
import path from "node:path";
import { IDLE_AFTER_MS, watchTabInUse } from "../../src/lib/tab-in-use";

// Supabase budget (docs/infra/supabase-io-budget.md 2.8): one channel per person and tab, open only while the tab is in use.
// Pure: a fake page, a fake clock and a fake Supabase client.
function fakePage() {
  const handlers = new Map<string, Set<() => void>>();
  const timers = new Map<number, { at: number; run: () => void }>();
  let now = 1_000_000, next = 0;
  const target = {
    visibilityState: "visible" as DocumentVisibilityState,
    addEventListener: (name: string, fn: () => void) => { handlers.set(name, (handlers.get(name) ?? new Set()).add(fn)); },
    removeEventListener: (name: string, fn: () => void) => { handlers.get(name)?.delete(fn); },
    setTimeout: (run: () => void, ms: number) => { timers.set(++next, { at: now + ms, run }); return next; },
    clearTimeout: (id: number) => { timers.delete(id); },
  };
  return {
    target, now: () => now,
    fire: (name: string) => { for (const fn of [...(handlers.get(name) ?? [])]) fn(); },
    see: (state: DocumentVisibilityState) => { target.visibilityState = state; for (const fn of [...(handlers.get("visibilitychange") ?? [])]) fn(); },
    advance: (ms: number) => {
      const end = now + ms;
      for (;;) {
        const due = [...timers].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
        if (!due) break;
        now = due[1].at; timers.delete(due[0]); due[1].run();
      }
      now = end;
    },
    pending: () => timers.size + [...handlers.values()].reduce((n, s) => n + s.size, 0),
  };
}

test("a tab is in use while visible and touched in the last ten minutes", () => {
  const page = fakePage(), seen: boolean[] = [];
  const watch = watchTabInUse((v) => seen.push(v), page.target as never, page.target as never, page.now);
  page.advance(IDLE_AFTER_MS - 1000); page.fire("scroll"); page.advance(IDLE_AFTER_MS - 1000);
  expect(watch.inUse()).toBe(true); expect(seen).toEqual([]);
  page.advance(2000); expect(watch.inUse()).toBe(false); expect(seen).toEqual([false]);
  page.fire("pointermove"); page.fire("keydown"); expect(seen).toEqual([false, true]);
  page.see("hidden"); expect(watch.inUse()).toBe(false); expect(seen).toEqual([false, true, false]);
  page.advance(IDLE_AFTER_MS * 3); page.see("visible"); expect(seen).toEqual([false, true, false, true]);
  page.advance(IDLE_AFTER_MS + 1); expect(watch.inUse()).toBe(false);
  watch.stop(); expect(page.pending()).toBe(0);
});

test("one channel for all listeners; it survives a remount, closes with the tab and asks once on return", async () => {
  const out = await build({
    entryPoints: [path.resolve("src/lib/supabase/shared-channel.ts")], bundle: true, write: false, format: "cjs", platform: "node", tsconfig: path.resolve("tsconfig.json"),
    plugins: [{ name: "stubs", setup(b) {
      b.onResolve({ filter: /supabase\/client$|realtime-auth$/ }, () => ({ path: "x", namespace: "stub" }));
      b.onLoad({ filter: /.*/, namespace: "stub" }, () => ({ contents: "export const createClient=()=>globalThis.__db;export const prepararTiempoReal=async()=>globalThis.__ready;" }));
    } }],
  });
  const page = fakePage(), g = globalThis as unknown as Record<string, unknown>;
  type Channel = { topic: string; status?: (s: string) => void };
  const open: Channel[] = [], topics: string[] = [];
  g.__ready = false;
  g.__db = {
    channel: (topic: string) => { const c: Channel & { subscribe(f: (s: string) => void): unknown } = { topic, subscribe(f) { c.status = f; open.push(c); return c; } }; topics.push(topic); return c; },
    removeChannel: async (c: Channel) => { open.splice(open.indexOf(c), 1); },
  };
  const m = { exports: {} as typeof import("../../src/lib/supabase/shared-channel") };
  const clock = class extends Date { static now() { return page.now(); } };
  new Function("module", "exports", "require", "document", "window", "Date", "setTimeout", "clearTimeout", out.outputFiles[0]!.text)(
    m, m.exports, createRequire(path.resolve("package.json")), page.target, page.target, clock, page.target.setTimeout, page.target.clearTimeout);
  const tick = async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); };
  let tell: (v: string) => void = () => {};
  const shared = m.exports.sharedChannel<string>({ topic: (u) => `t-${u}`, reopened: "back", listen: (c, _u, t) => { tell = t; return c; } });
  const a: string[] = [], b: string[] = [];
  const offA = shared.subscribe("u", (v) => a.push(v)); await tick();
  expect(open).toHaveLength(0); // no session yet: never an anonymous channel
  g.__ready = true;
  const offB = shared.subscribe("u", (v) => b.push(v)); await tick();
  expect(open).toHaveLength(1);
  tell("x"); expect([a, b]).toEqual([["x"], ["x"]]);
  open[0]!.status!("SUBSCRIBED"); expect(shared.live("u")).toBe(false);
  page.advance(66_000); expect(shared.live("u")).toBe(true);
  // The header mounts again on another screen.
  offA(); offB(); page.advance(1000);
  const offC = shared.subscribe("u", (v) => b.push(v)); await tick(); page.advance(10_000);
  expect(topics).toHaveLength(1); expect(open).toHaveLength(1);
  // A lost connection that comes back, and a hidden tab that comes back: one read each.
  open[0]!.status!("CHANNEL_ERROR"); expect(shared.live("u")).toBe(false);
  open[0]!.status!("SUBSCRIBED"); expect(b).toEqual(["x", "back"]);
  page.see("hidden"); expect(open).toHaveLength(0);
  page.see("visible"); await tick();
  expect(open).toHaveLength(1); expect(new Set(topics).size).toBe(2); expect(b).toEqual(["x", "back", "back"]);
  offC(); page.advance(5_001); expect(open).toHaveLength(0); expect(page.pending()).toBe(0);
});
