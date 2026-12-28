import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

// With a window open nothing behind it moves (owner, 2026-12-23). `Modal`, `Dialog` and `AlCuerpo` already lock the page;
// a window drawn by hand has to call the shared lock, and nobody writes `overflow` on the body on their own: two owners of
// the same style left the page stuck when they closed in a different order.
const SRC = join(process.cwd(), "src");
const archivos = readdirSync(SRC, { recursive: true }).filter((f) => f.endsWith(".tsx")).map((f) => join(SRC, f));
const CANDADO = /<CandadoDeFondo|useCandadoDeFondo\(|lockBodyScroll\(|<AlCuerpo|<Modal\b|<DialogContent|<SheetContent|DialogPrimitive/;
// They only look for an open window; none of them draws one.
const SOLO_BUSCAN = new Set(["components/asistente/globito.tsx", "components/landing/app-download.tsx", "components/mobile/mobile-app-bridge.tsx", "components/reviews/whatsapp-review-followup.tsx", "components/pro/assistant/pro-assistant-fab.tsx"]);

test("every window locks what is behind it", () => {
  const faltan = archivos.filter((f) => {
    const s = readFileSync(f, "utf8");
    return /aria-modal=|app-modal-screen/.test(s) && !CANDADO.test(s) && !SOLO_BUSCAN.has(relative(SRC, f));
  }).map((f) => relative(SRC, f));
  assert.deepEqual(faltan, []);
});

test("only the shared lock writes overflow on the body", () => {
  const sueltos = archivos.filter((f) => /document\.body\.style\.overflow\s*=/.test(readFileSync(f, "utf8"))).map((f) => relative(SRC, f));
  assert.deepEqual(sueltos, []);
});
