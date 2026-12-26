import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const leer = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), "utf8");

test("a quote opened from the search of a service does not ask for it again", () => {
  const form = leer("src/components/professionals/solicitar-cotizacion.tsx");
  assert.match(form, /useState\(services\.length > 1 && \(previo\?\.conServicio \?\? !buscado\)\)/);
  assert.match(form, /data-cotizacion-servicio-sabido/);
  // The three doors: the result card and the profile (professional-schedule) and the card of the map.
  assert.equal(leer("src/components/professionals/professional-schedule.tsx").match(/servicioBuscado=\{activeCategory\}/g)?.length, 2);
  assert.match(leer("src/components/maps/search-map-panel.tsx"), /servicioBuscado=\{servicioEnPantalla\(\)\}/);
  // The results are drawn on the server first: reading the address there answered with an error page.
  assert.match(leer("src/lib/search/servicio-buscado.ts"), /typeof window === "undefined" \? undefined/);
  // The profile reads the service of the results it was opened from, from the return address it keeps: the bar loses ?from=.
  assert.match(leer("src/app/[locale]/profesionales/[slug]/profile-client.tsx"), /servicioDeLaBusqueda\(profileReturnHref\)/);
});
