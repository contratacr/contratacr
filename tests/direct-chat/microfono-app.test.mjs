import assert from "node:assert/strict";
import test from "node:test";
import { build } from "esbuild";

// La app de tienda sin permiso de micrófono se cierra en iPhone si la web lo pide: ahí no se ofrece nunca.
const out = await build({ entryPoints: ["src/lib/voz/grabador.ts"], bundle: true, write: false, format: "esm" });
const { tipoDeGrabacion } = await import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString("base64")}`);

function telefono({ app, userAgent }) {
  class MediaRecorder { static isTypeSupported(tipo) { return tipo === "audio/mp4"; } }
  globalThis.MediaRecorder = MediaRecorder;
  globalThis.window = { MediaRecorder, ...(app ? { Capacitor: { isNativePlatform: () => true } } : {}) };
  globalThis.document = { documentElement: { classList: { contains: () => false } } };
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: { userAgent, mediaDevices: { getUserMedia() {} } } });
  return tipoDeGrabacion();
}
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148";

test("a phone browser records", () => assert.equal(telefono({ app: false, userAgent: IPHONE }), "audio/mp4"));
test("an app without the permission never offers the microphone", () => assert.equal(telefono({ app: true, userAgent: IPHONE }), null));
test("the app that declares the permission records", () => assert.equal(telefono({ app: true, userAgent: `${IPHONE} ContrataCRMic/1` }), "audio/mp4"));
