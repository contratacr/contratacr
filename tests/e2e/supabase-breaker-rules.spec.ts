import { test, expect } from "playwright/test";
import { boundedSupabaseFetch, directorySupabaseFetch, placeExtrasSupabaseFetch, resetSupabaseBreaker, supabaseBreakerState } from "../../src/lib/supabase/bounded-fetch";
import { reportSupabaseFetch, REPORT_CONCURRENCY, REPORT_TIMEOUT_MS } from "../../src/lib/supabase/report-fetch";

// Circuit breaker of the server Supabase clients (src/lib/supabase/bounded-fetch.ts), without a server: a fake fetch and a
// fake clock. 2026-11-30: one isolate failed every call in ~100 ms for a while.
test.describe.configure({ mode: "default" });

const URL_RPC = "https://db.example/rest/v1/rpc/dir_place_public";
type Answer = number | "hang" | "error" | "never";
let answers: Answer[];
let calls: number;
let now: number;
const realFetch = globalThis.fetch, realNow = Date.now;

test.beforeEach(() => {
  resetSupabaseBreaker(); answers = []; calls = 0; now = 1_000_000;
  Date.now = () => now;
  globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    calls++;
    const a = answers.shift() ?? 200;
    if (a === "error") throw new TypeError("fetch failed");
    if (a === "never") return new Promise<Response>(() => {}); // ignores the abort too
    if (a === "hang") return new Promise<Response>((_, reject) => init?.signal?.addEventListener("abort", () => reject(init.signal!.reason)));
    return new Response("{}", { status: a });
  }) as typeof fetch;
});
test.afterAll(() => { globalThis.fetch = realFetch; Date.now = realNow; });

const call = boundedSupabaseFetch(20);
const go = async () => { try { return (await call(URL_RPC)).status; } catch (e) { return (e as Error).message; } };
const later = (ms: number) => { now += ms; };

test("three real failures in 30 s open it; while open nothing leaves the isolate", async () => {
  answers = ["hang", 503, 504];
  expect([await go(), await go(), await go()]).toEqual(["supabase-timeout", 503, 504]);
  expect(supabaseBreakerState()).toBe("open");
  expect([await go(), await go()]).toEqual(["supabase-unavailable", "supabase-unavailable"]);
  expect(calls).toBe(3);
});

test("500s, other 5xx and 4xx never open it: the database answered", async () => {
  answers = [500, 500, 500, 500, 502, 404, 401, 500];
  for (let i = 0; i < 8; i++) await go();
  expect(supabaseBreakerState()).toBe("closed");
  expect(calls).toBe(8);
});

test("only consecutive failures open it: any answer in between clears the count (2026-12-21, cold prod database)", async () => {
  answers = ["hang", 503, 200, 504, "hang", 200, 503];
  for (let i = 0; i < 7; i++) await go();
  expect(supabaseBreakerState()).toBe("closed");
  expect(calls).toBe(7);
});

test("failures more than 30 s apart do not add up", async () => {
  answers = [503, 503];
  await go(); await go(); later(31_000);
  answers = [503];
  await go();
  expect(supabaseBreakerState()).toBe("closed");
});

test("half-open: exactly one probe goes through while the others fail fast; any answer under 500 closes it", async () => {
  answers = [503, 503, 503]; await go(); await go(); await go();
  later(30_001);
  expect(supabaseBreakerState()).toBe("half-open");
  answers = ["hang"];
  const probe = go();
  expect([await go(), await go()]).toEqual(["supabase-unavailable", "supabase-unavailable"]);
  expect(calls).toBe(4);
  expect(await probe).toBe("supabase-timeout"); // the probe timed out: open again, for another 30 s
  expect(supabaseBreakerState()).toBe("open");
  expect(await go()).toBe("supabase-unavailable");
  later(30_001);
  answers = [404];
  expect(await go()).toBe(404);
  expect(supabaseBreakerState()).toBe("closed");
  answers = [200, 200]; expect([await go(), await go()]).toEqual([200, 200]);
});

test("a probe answered with a 500 closes it too; a probe ending in a network error lets the next call probe", async () => {
  answers = [503, 503, 503]; await go(); await go(); await go(); later(30_001);
  answers = [500]; expect(await go()).toBe(500);
  expect(supabaseBreakerState()).toBe("closed");
  answers = [503, 503, 503]; await go(); await go(); await go(); later(30_001);
  answers = ["error"]; expect(await go()).toBe("fetch failed");
  expect(supabaseBreakerState()).toBe("half-open");
  answers = [200]; expect(await go()).toBe(200);
  expect(supabaseBreakerState()).toBe("closed");
});

test("a fresh isolate starts closed and is never stuck: after any open period one call always reaches the database", async () => {
  expect(supabaseBreakerState()).toBe("closed");
  for (let round = 0; round < 5; round++) {
    answers = [503, 503, 503]; await go(); await go(); await go();
    const before = calls; later(30_001);
    answers = [200]; await go();
    expect(calls, `round ${round}`).toBe(before + 1);
    expect(supabaseBreakerState()).toBe("closed");
  }
});

test("a probe that never settles (not even on its abort) does not lock the isolate: after its deadline the next call probes", async () => {
  answers = [503, 503, 503]; await go(); await go(); await go(); later(30_001);
  answers = ["never"];
  void go(); // the probe: its fetch never answers and never rejects
  await new Promise((r) => setTimeout(r, 60)); // its own timer has fired; the fetch still has not settled
  expect(await go()).toBe("supabase-unavailable"); // within the probe's deadline
  later(1_100); // past timeout + 1 s
  answers = [200];
  expect(await go()).toBe(200);
  expect(supabaseBreakerState()).toBe("closed");
});

test("storage and Edge Functions are never bounded or blocked", async () => {
  answers = [503, 503, 503]; await go(); await go(); await go();
  expect((await call("https://db.example/storage/v1/object/x")).status).toBe(200);
  expect((await call("https://db.example/functions/v1/job")).status).toBe(200);
});

test("directory readers get a bound longer than a cold dir_search (5-8 s on test)", async () => {
  const { DIRECTORY_READER_TIMEOUT_MS } = await import("../../src/lib/supabase/bounded-fetch");
  expect(DIRECTORY_READER_TIMEOUT_MS).toBeGreaterThan(8_000);
});

// Production, 2026-12-21: /admin/analitica sent dozens of whole-table reads at once; they timed out together and the session
// check of the same isolate got 503 for 30 s. Admin reports have their own breaker, time limit and queue (report-fetch.ts).
const burst = async (fetcher: typeof fetch, n: number) => Promise.all(Array.from({ length: n }, () => fetcher(URL_RPC).then((r) => r.status as number | string, (e: Error) => e.message)));

test("the cause: a burst of slow reads through the shared client blocks the session check", async () => {
  answers = Array<Answer>(10).fill("hang");
  await burst(call, 10);
  expect(supabaseBreakerState()).toBe("open");
  expect(await go()).toBe("supabase-unavailable");
});

test("slow admin reports never open the shared breaker: sessions and public pages go on", async () => {
  answers = Array<Answer>(20).fill("hang");
  const got = await burst(reportSupabaseFetch(20), 20);
  // Its own breaker still protects a dead database: after three timeouts the rest of that page fails without a request
  // (up to two more had already left, in the slots freed by the first timeouts).
  expect(calls).toBeLessThanOrEqual(5);
  expect(got.filter((r) => r === "supabase-timeout")).toHaveLength(calls);
  expect(got.filter((r) => r === "supabase-unavailable")).toHaveLength(20 - calls);
  answers = [];
  expect(supabaseBreakerState()).toBe("closed");
  expect(await go()).toBe(200);
  // A retry is a new page load with a new client: it asks the database again at once.
  expect(await burst(reportSupabaseFetch(20), 4)).toEqual([200, 200, 200, 200]);
});

test("admin reports neither count for nor clear the shared breaker, nor take its probe", async () => {
  const report = reportSupabaseFetch(20);
  answers = [503, 503]; await go(); await go();
  answers = [200]; await burst(report, 1); // an answered report is not an answer to the others
  answers = [503]; await go();
  expect(supabaseBreakerState()).toBe("open");
  expect(await burst(report, 1)).toEqual([200]);
  later(30_001);
  await burst(report, 1);
  expect(supabaseBreakerState()).toBe("half-open");
  expect(await go()).toBe(200);
  expect(supabaseBreakerState()).toBe("closed");
});

test("admin reports go a few at a time, and waiting for a turn does not use up the time limit", async () => {
  let active = 0, peak = 0;
  globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    peak = Math.max(peak, ++active);
    await new Promise((resolve, reject) => { setTimeout(resolve, 40); init?.signal?.addEventListener("abort", () => reject(init.signal!.reason)); });
    active--;
    return new Response("{}");
  }) as typeof fetch;
  // 12 reads of 40 ms, three at a time: the last one starts after 120 ms, over a limit of 100 ms counted from the start.
  expect(await burst(reportSupabaseFetch(100), 12)).toEqual(Array(12).fill(200));
  expect(peak).toBe(REPORT_CONCURRENCY);
  expect(REPORT_CONCURRENCY).toBeLessThanOrEqual(3);
  expect(REPORT_TIMEOUT_MS).toBeGreaterThan(8_000);
});

test("a cold section page (several slow directory readers at once) blocks only the directory readers", async () => {
  answers = Array<Answer>(4).fill("hang");
  await burst(directorySupabaseFetch(20), 4);
  expect(await burst(directorySupabaseFetch(20), 1)).toEqual(["supabase-unavailable"]);
  answers = [];
  expect(supabaseBreakerState()).toBe("closed");
  expect(await go()).toBe(200);
});

test("slow optional blocks of a place page never block the place's own read", async () => {
  answers = Array<Answer>(6).fill("hang");
  await burst(placeExtrasSupabaseFetch(20), 6);
  expect(await burst(placeExtrasSupabaseFetch(20), 1)).toEqual(["supabase-unavailable"]);
  answers = [];
  expect(supabaseBreakerState()).toBe("closed");
  expect(await go()).toBe(200);
  expect(await burst(directorySupabaseFetch(20), 1)).toEqual([200]);
});
