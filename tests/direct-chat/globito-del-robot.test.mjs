import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
const js = ts.transpileModule(readFileSync(new URL("../../src/lib/asistente/sugerencia-del-robot.ts", import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const { sugerenciaDelRobot, globitoDescansa, DESCANSO_DEL_GLOBITO_MS } = await import(`data:text/javascript;base64,${Buffer.from(js).toString("base64")}`);

test("offers something only where it helps", () => {
  const casos = { "/empleos": "empleos", "/empleos/chofer-957042d3": "empleos", "/solicitudes": "solicitudes", "/promociones": "promociones", "/servicios/san-jose": "resultados", "/buscar/electricidad": "resultados", "/profesionales": "resultados", "/herramientas": "herramientas" };
  for (const [ruta, cual] of Object.entries(casos)) assert.equal(sugerenciaDelRobot(ruta), cual, ruta);
});
test("never in forms, sign in, messages, panels or the profile of somebody", () => {
  for (const ruta of ["/", "/empleos/publicar", "/empleos/mis-empleos", "/empleos/x-1/postular", "/empleos/x-1/editar", "/promociones/publicar", "/promociones/mis-promociones", "/publicar-solicitud", "/login", "/mensajes", "/dashboard/profesional", "/profesionales/ana-1", "/negocios/x", "/pagar/1"]) assert.equal(sugerenciaDelRobot(ruta), null, ruta);
});
test("closed, it rests for 30 days; a damaged date does not silence it for ever", () => {
  const ahora = Date.now();
  assert.equal(globitoDescansa(String(ahora - DESCANSO_DEL_GLOBITO_MS + 1000), ahora), true);
  assert.equal(globitoDescansa(String(ahora - DESCANSO_DEL_GLOBITO_MS), ahora), false);
  assert.equal(globitoDescansa(null, ahora), false);
  assert.equal(globitoDescansa("x", ahora), false);
});
