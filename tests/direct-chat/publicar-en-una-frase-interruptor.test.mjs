import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const leer = (ruta) => readFileSync(ruta, "utf8");
const workflow = leer(".github/workflows/cloudflare-compatibility.yml");

test("REQUEST_SENTENCE_ENABLED: a server variable, off unless set to true", () => {
  assert.match(leer("src/lib/directory/feature-flags.ts"), /REQUEST_SENTENCE_ENABLED=process\.env\.REQUEST_SENTENCE_ENABLED==='true';/);
  assert.doesNotMatch(leer("wrangler.jsonc"), /REQUEST_SENTENCE/);
});

test("on in the test Worker and the suites only", () => {
  assert.match(workflow, /REQUEST_SENTENCE_ENABLED: \$\{\{ env\.EFFECTIVE_LISTINGS_ENABLED \}\}/);
  assert.equal(workflow.match(/--var "REQUEST_SENTENCE_ENABLED:\$EFFECTIVE_LISTINGS_ENABLED"/g).length, 2);
  assert.match(leer(".github/workflows/regression-tests.yml"), /echo "REQUEST_SENTENCE_ENABLED=true"/);
});

test("off: both forms are the previous ones; on: the new ones", () => {
  for (const [ruta, nuevo, anterior] of [
    ["src/components/projects/publish-project-modal.tsx", "PublicarEnPocosPasos", "PublishProjectModalAnterior"],
    ["src/components/professionals/solicitar-cotizacion.tsx", "CotizarDeUnaFrase", "SolicitarCotizacionAnterior"],
  ]) assert.match(leer(ruta), new RegExp(`requestSentence \\? <${nuevo} \\{\\.\\.\\.props\\} /> : <${anterior} \\{\\.\\.\\.props\\} />`));
  assert.match(leer("src/app/api/asistente/frase/route.ts"), /if \(!REQUEST_SENTENCE_ENABLED\) return new NextResponse\(null, \{ status: 404 \}\);/);
});

test("the previous forms do not ask for the sentence", () => {
  for (const ruta of ["src/components/projects/publish-project-modal-anterior.tsx", "src/components/professionals/solicitar-cotizacion-anterior.tsx"])
    assert.doesNotMatch(leer(ruta), /asistente\/frase|pedirPropuesta|de-una-frase/);
});
