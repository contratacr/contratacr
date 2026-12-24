import assert from "node:assert/strict";
import test from "node:test";
import { build } from "esbuild";

// La app de tienda sin permiso de micrófono se cierra en iPhone si la web lo pide: ahí no se ofrece nunca.
const out = await build({ entryPoints: ["src/lib/voz/grabador.ts"], bundle: true, write: false, format: "esm" });
const { tipoDeGrabacion, appSinMicrofonoSegun, AUDIO_DE_VOZ, COLA_MS } = await import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString("base64")}`);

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

// The server paints the microphone: it must reach the same answer from the request as the phone does from itself.
test("the server hides the microphone only for the store app without the permission", () => {
  assert.equal(appSinMicrofonoSegun(true, IPHONE), true);
  assert.equal(appSinMicrofonoSegun(true, null), true);
  assert.equal(appSinMicrofonoSegun(true, `${IPHONE} ContrataCRMic/1`), false);
  assert.equal(appSinMicrofonoSegun(false, IPHONE), false);
  for (const [app, userAgent] of [[true, IPHONE], [true, `${IPHONE} ContrataCRMic/1`], [false, IPHONE]])
    assert.equal(appSinMicrofonoSegun(app, userAgent), telefono({ app, userAgent }) === null);
});

test("the microphone is asked for one channel, with preferences that cannot make it fail, and keeps a short tail", () => {
  assert.deepEqual(AUDIO_DE_VOZ, { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 });
  for (const valor of Object.values(AUDIO_DE_VOZ)) assert.notEqual(typeof valor, "object");
  assert.ok(COLA_MS >= 100 && COLA_MS <= 300);
});
