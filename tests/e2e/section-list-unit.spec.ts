import { expect, test } from "playwright/test";
import { mainTradeFirst, sectionList } from "../../src/lib/directory/section-list";

// One list per category (owner 2026-12-22): reviewed first, then the ones with their profile in ContrataCR, then the rest.
const place = (id: string, count = 0, average: number | null = null, verificationLevel = "none") => ({ id, rating: { count, average }, verificationLevel });
const account = (id: string, reviewCount = 0, ratingAvg = 0) => ({ id, reviewCount, ratingAvg });
const ids = (l: ReturnType<typeof sectionList<ReturnType<typeof place>, ReturnType<typeof account>>>) => l.map((e) => (e.kind === "place" ? e.place.id : e.account.id));

test("reviewed, then owned, then the rest; the places keep their order", () => {
  const places = [place("p-20x4.8", 20, 4.8), place("p-3x3", 3, 3), place("p-claimed", 0, null, "claimed"), place("p-a"), place("p-b")];
  expect(ids(sectionList(places, [account("new"), account("one5", 1, 5), account("many5", 30, 5)]))).toEqual(["many5", "p-20x4.8", "one5", "p-3x3", "p-claimed", "new", "p-a", "p-b"]);
});
test("another order leaves the places as asked and closes with the accounts", () => {
  expect(ids(sectionList([place("a"), place("b", 5, 5)], [account("x", 9, 5), account("y")], false))).toEqual(["a", "b", "x", "y"]);
});
test("nobody is lost when one side is empty", () => {
  expect(ids(sectionList([], [account("x"), account("y", 2, 4)]))).toEqual(["y", "x"]);
  expect(ids(sectionList([place("a")], []))).toEqual(["a"]);
});
test("whoever has the category as main trade goes before whoever only adds it", () => {
  const list = mainTradeFirst([{ id: "garden", trade: "jardineria" }, { id: "wash-a", trade: "lavacar" }, { id: "wash-b", trade: "lavacar" }], (a) => a.trade === "lavacar");
  expect(list.map((a) => a.id)).toEqual(["wash-a", "wash-b", "garden"]);
});
