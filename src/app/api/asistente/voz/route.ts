import { enforceRateLimit, enforceRateLimitKey } from "@/lib/rate-limit";
import { idiomaDeLaPeticion } from "@/lib/api-errors";
import { validarNotaDeVoz, VOZ_MAX_BYTES } from "@/lib/direct-chat/voz";
import { limpiarDictado } from "@/lib/voz/texto-dictado";

// Dictation: the audio becomes text with Workers AI and is dropped. Nothing is stored and neither the audio nor the text is
// logged. The phone's own recognition (Web Speech) was replaced on 2026-12-23: on the iPhone the second dictation heard nothing.
export const runtime = "nodejs";
const headers = { "Cache-Control": "no-store, private" };
const MODELO = "@cf/openai/whisper-large-v3-turbo";
/** Many phones share one address (mobile networks): wide per address, and a total per day for the whole app. */
const POR_MINUTO = 30, POR_DIA = 600, TOPE_DIARIO = 1500;
// Compared on 2026-12-23 with short synthetic clips (docs/testing-notes.md): this model writes what it hears, letter by
// letter, and neither the guide phrase nor a wider beam changes one word. `vad_filter` stays: without it, two seconds of
// room noise came back as "Gracias.". Deepgram Nova-3 costs ten times more per minute and also misspelled a clip.
const GUIA = { es: "Hola, necesito un plomero en Alajuela, cerca de Heredia.", en: "Hi, I need a plumber in Alajuela, near Heredia." };

type Ai = { run(model: string, input: Record<string, unknown>): Promise<unknown> };
async function ai(): Promise<Ai | null> {
  try { const { getCloudflareContext } = await import("@opennextjs/cloudflare"); return (getCloudflareContext().env as { AI?: Ai }).AI ?? null; } catch { return null; }
}

export async function POST(req: Request) {
  const en = idiomaDeLaPeticion(req) === "en";
  const falla = (status: number, es: string, ingles: string) => Response.json({ error: en ? ingles : es }, { status, headers });
  const host = req.headers.get("host") || new URL(req.url).host;
  if (req.headers.get("origin") !== `${new URL(req.url).protocol}//${host}`) return falla(403, "No disponible.", "Not available.");
  const limited = await enforceRateLimit(req, "asistente-voz", POR_MINUTO, 60_000) ?? await enforceRateLimit(req, "asistente-voz-dia", POR_DIA, 86_400_000);
  if (limited) return limited;
  if (Number(req.headers.get("content-length") ?? 0) > VOZ_MAX_BYTES + 64 * 1024) return falla(413, "El audio es demasiado largo.", "The recording is too long.");
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!file || typeof file === "string") return falla(400, "No se recibió el audio.", "The recording did not arrive.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const nota = validarNotaDeVoz({ mime: file.type, size: bytes.byteLength, bytes, durationMs: form?.get("durationMs") });
  if (!nota.ok) return falla(400, nota.error, "The recording is not valid.");
  const noPudo = () => falla(503, "No pudimos pasar el audio a texto. Intente de nuevo o escriba el mensaje.", "We could not turn the recording into text. Try again or type the message.");
  const modelo = await ai();
  if (!modelo || await enforceRateLimitKey("asistente-voz-global:" + new Date().toISOString().slice(0, 10), TOPE_DIARIO, 86_400_000)) return noPudo();
  const idioma = form?.get("lang") === "en" ? "en" : "es";
  try {
    const { Buffer } = await import("node:buffer");
    const salida = await modelo.run(MODELO, { audio: Buffer.from(bytes).toString("base64"), language: idioma, vad_filter: true, initial_prompt: GUIA[idioma] }) as { text?: unknown };
    return Response.json({ text: limpiarDictado(salida?.text) }, { headers });
  } catch (e) {
    console.error("[asistente-voz]", e instanceof Error ? e.name : "error");
    return noPudo();
  }
}
