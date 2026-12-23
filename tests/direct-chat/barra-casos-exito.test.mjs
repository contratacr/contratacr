import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");

// globals.css sets `* { box-sizing: border-box }` outside any layer, so a content-box utility class never applies: a fixed
// height plus the clock padding left the bar of the case photos hidden behind the photo in the iPhone app.
test("the bar of the case photos grows with the clock area", () => {
  assert.match(read("src/app/globals.css"), /\n\* \{\s+box-sizing: border-box;/);
  const source = read("src/components/professionals/case-showcase.tsx");
  const bar = source.match(/<div className="([^"]+)" data-case-detail-bar>/)?.[1] ?? "";
  assert.ok(bar.includes("min-h-[calc(3.5rem+env(safe-area-inset-top))]"), bar);
  assert.ok(bar.includes("pt-[env(safe-area-inset-top)]"));
  assert.doesNotMatch(bar, /(^| )h-14( |$)|content-box/);
});
