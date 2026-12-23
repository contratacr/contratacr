import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

// Dueño, 2026-12-23: con una ventana abierta solo resalta la ventana. Dibujada dentro de la página, el encabezado y el menú de
// abajo le quedan encima, sin oscurecer. Toda ventana va en <body>: AlCuerpo, Modal, createPortal o el portal de Radix.
const REVISADAS = {
  "src/app/[locale]/publicar-solicitud/loading.tsx": "pantalla completa de una ruta sin encabezado",
  "src/components/auth/social-signup-buttons.tsx": "pantalla de carga, no es ventana",
  "src/components/directory/assistant-screen.tsx": "pantalla completa propia",
  "src/components/directory/more-categories.tsx": "pantalla completa, sin fondo oscurecido",
  "src/components/directory/search-entry.tsx": "pantalla completa, sin fondo oscurecido",
  "src/components/directory/places-search-controls.tsx": "solo en computadora, donde la página no encierra capas",
  "src/components/global-action-loading.tsx": "montada en el layout, fuera de la página",
  "src/components/landing/landing-navbar.tsx": "menú del propio encabezado, por encima de él",
  "src/components/search/search-pending-screen.tsx": "montada en el layout, fuera de la página",
};
const archivos = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
  e.isDirectory() ? archivos(join(dir, e.name)) : e.name.endsWith(".tsx") ? [join(dir, e.name)] : []);

test("toda ventana se dibuja fuera de la página", () => {
  const sueltas = archivos("src").filter((f) => {
    const s = readFileSync(f, "utf8");
    return /fixed inset-0/.test(s) && !/<AlCuerpo>|createPortal\(|\.Portal\b/.test(s) && !(f in REVISADAS);
  });
  assert.deepEqual(sueltas, [], "Envuélvala en <AlCuerpo> (src/components/ui/al-cuerpo.tsx)");
});
