import { test, expect } from "playwright/test";
import { conReintentoTransitorio, esFallaTransitoria } from "../../src/lib/supabase/reintento-transitorio";

// QA prod 2026-12-21: /empleos showed «No pudimos cargar» after one passing failure. One quick retry for transient errors only.
test("transient failures are recognised; faults in the request are not", () => {
  for (const e of [new Error("marketplace-unavailable: "), new Error("marketplace-unavailable: PGRST002"), new Error("marketplace-unavailable: 57014"),
    Object.assign(new Error("x"), { name: "AbortError" }), new TypeError("fetch failed"), { code: "503" }, new Error("Supabase request timed out")]) expect(esFallaTransitoria(e), String((e as Error).message ?? JSON.stringify(e))).toBe(true);
  for (const e of [new Error("marketplace-unavailable: 42703"), new Error("marketplace-unavailable: PGRST116"), { code: "42501" }, new Error("Cannot read properties of undefined"), null])
    expect(esFallaTransitoria(e)).toBe(false);
});

test("retries once after a transient failure, never after a fault", async () => {
  let calls = 0;
  await expect(conReintentoTransitorio(async () => { if (++calls === 1) throw new Error("marketplace-unavailable: "); return "ok"; }, 1)).resolves.toBe("ok");
  expect(calls).toBe(2);
  calls = 0;
  await expect(conReintentoTransitorio(async () => { calls++; throw new Error("marketplace-unavailable: "); }, 1)).rejects.toThrow("marketplace-unavailable");
  expect(calls).toBe(2);
  calls = 0;
  await expect(conReintentoTransitorio(async () => { calls++; throw new Error("marketplace-unavailable: 42703"); }, 1)).rejects.toThrow("42703");
  expect(calls).toBe(1);
});
