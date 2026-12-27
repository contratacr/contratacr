import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";

const js = ts.transpileModule(readFileSync(new URL("../../src/lib/tecla-enviar.ts", import.meta.url), "utf8"), { compilerOptions: { module: "ESNext", target: "ES2022" } }).outputText;
const { teclaEnvia } = await import(`data:text/javascript,${encodeURIComponent(js)}`);
const tecla = (key, shiftKey, isComposing = false) => ({ key, shiftKey, nativeEvent: { isComposing } });

test("on a phone the send key sends, also with the capitals on; on a computer Shift+Enter is a new line", () => {
  for (const [telefono, conMayuscula] of [[true, true], [false, false]]) {
    globalThis.window = { matchMedia: () => ({ matches: telefono }) };
    assert.equal(teclaEnvia(tecla("Enter", false)), true);
    assert.equal(teclaEnvia(tecla("Enter", true)), conMayuscula);
    assert.equal(teclaEnvia(tecla("Enter", false, true)), false);
    assert.equal(teclaEnvia(tecla("a", false)), false);
  }
  delete globalThis.window;
});
