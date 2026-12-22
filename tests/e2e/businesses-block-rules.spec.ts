import { test, expect } from "playwright/test";
import { firstFound, orLate, type BlockRead } from "../../src/lib/directory/business-mix-core";
import { freshPlaces } from "../../src/lib/directory/open-now";
import type { PlaceSearchItem } from "../../src/lib/directory/search-schemas";

// Rules of the «Negocios» block of a service page (businesses-block.tsx), without a server. 2026-12-22: when its read
// failed or passed 6 s the block just was not there, as if there were no businesses.
const after = <T,>(ms: number, value: T) => new Promise<T>((resolve) => setTimeout(() => resolve(value), ms));
const found = (value: string): BlockRead<string> => ({ status: "found", value });
const empty: BlockRead<string> = { status: "empty" };

test("the first read in order that found something wins, whatever arrives first", async () => {
  expect(await firstFound([after(30, found("by text")), after(1, found("whole section"))])).toEqual(found("by text"));
  expect(await firstFound([after(30, empty), after(1, found("whole section"))])).toEqual(found("whole section"));
});

test("a true zero is empty: the block shows nothing", async () => {
  expect(await firstFound([after(1, empty), after(5, empty)])).toEqual(empty);
  expect(await firstFound<string>([])).toEqual(empty);
});

test("a failed read is said, never taken for zero nor covered by a later result", async () => {
  expect(await firstFound([Promise.reject<BlockRead<string>>(new Error("supabase-timeout"))])).toEqual({ status: "failed" });
  expect(await firstFound<string>([after(1, { status: "failed" }), after(1, found("other"))])).toEqual({ status: "failed" });
  expect(await firstFound<string>([after(1, empty), after(1, { status: "failed" })])).toEqual({ status: "failed" });
  // One after the answer does not matter.
  expect(await firstFound<string>([after(1, found("ok")), after(1, { status: "failed" })])).toEqual(found("ok"));
});

test("a late read says so at the deadline and goes on behind", async () => {
  const kept: Promise<unknown>[] = [];
  let finished = false;
  const work = after(60, "list").then((v) => { finished = true; return v; });
  expect(await orLate<string | null>(work, () => "late", 10, (w) => { kept.push(w); })).toBe("late");
  expect(finished).toBe(false);
  expect(kept).toHaveLength(1);
  await kept[0];
  expect(finished).toBe(true);
  expect(await orLate<string | null>(after(1, null), () => "late", 50, (w) => { kept.push(w); })).toBeNull();
  expect(kept).toHaveLength(1);
});

test("a list kept for hours says «Abierto ahora» for this moment and leaves out the places that are gone", async () => {
  const place = (slug: string, openNow: boolean | null) => ({ kind: "place", slug, openNow }) as PlaceSearchItem;
  const hours = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, opens: "08:00", closes: "17:00" }));
  const list = [place("a", true), place("gone", true), place("no-hours", true)];
  const at = (hourCR: number) => new Date(Date.UTC(2026, 11, 22, hourCR + 6));
  const read = (hour: number) => freshPlaces(list, true, { a: { hours } }, new Set(["gone"]), at(hour)).map((p) => [p.slug, p.openNow]);
  expect(read(10)).toEqual([["a", true], ["no-hours", null]]);
  expect(read(20)).toEqual([["a", false], ["no-hours", null]]);
  expect(freshPlaces(list, false, {}, new Set(["gone"]))).toBe(list);
});
