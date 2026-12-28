import { enforceRateLimit, enforceRateLimitKey } from "@/lib/rate-limit";
import { idiomaDeLaPeticion } from "@/lib/api-errors";
import { LECTURA_CON_SERVIDOR, LECTURA_POR_DIA, LECTURA_POR_MINUTO, LECTURA_TOPE_DIARIO, recortarLectura, textoParaLeer, VOCES } from "@/lib/voz/texto-para-leer";

// Reads an answer aloud with Workers AI (Deepgram Aura). Nothing is stored and the text is never logged. It costs money per
// character: the limits and the worst day are in texto-para-leer.ts. Any refusal here makes the browser use the phone's voice.
export const runtime = "nodejs";
const headers = { "Cache-Control": "no-store, private" };
const CUERPO_MAX = 32 * 1024;

type Ai = { run(model: string, input: Record<string, unknown>, options: { returnRawResponse: true }): Promise<Response> };
async function ai(): Promise<Ai | null> {
  try { const { getCloudflareContext } = await import("@opennextjs/cloudflare"); return (getCloudflareContext().env as { AI?: Ai }).AI ?? null; } catch { return null; }
}

export async function POST(req: Request) {
  const en = idiomaDeLaPeticion(req) === "en";
  const falla = (status: number, es: string, ingles: string) => Response.json({ error: en ? ingles : es }, { status, headers });
  const host = req.headers.get("host") || new URL(req.url).host;
  if (req.headers.get("origin") !== `${new URL(req.url).protocol}//${host}`) return falla(403, "No disponible.", "Not available.");
  if (!LECTURA_CON_SERVIDOR) return falla(503, "No pudimos leer la respuesta en este momento.", "We could not read the answer right now.");
  const limited = await enforceRateLimit(req, "asistente-lectura", LECTURA_POR_MINUTO, 60_000) ?? await enforceRateLimit(req, "asistente-lectura-dia", LECTURA_POR_DIA, 86_400_000);
  if (limited) return limited;
  const largo = () => falla(413, "El texto es demasiado largo.", "The text is too long.");
  if (Number(req.headers.get("content-length") ?? 0) > CUERPO_MAX) return largo();
  const crudo = await req.text().catch(() => "");
  if (crudo.length > CUERPO_MAX) return largo();
  let cuerpo: { text?: unknown; lang?: unknown } | null = null;
  try { cuerpo = JSON.parse(crudo); } catch { /* answered below */ }
  const idioma = cuerpo?.lang === "en" ? "en" : "es";
  const text = recortarLectura(textoParaLeer(cuerpo?.text, idioma), idioma);
  if (!text) return falla(400, "No hay texto para leer.", "There is no text to read.");
  const noPudo = () => falla(503, "No pudimos leer la respuesta en este momento.", "We could not read the answer right now.");
  const modelo = await ai();
  // The daily total is taken last: only a request about to be charged counts.
  if (!modelo || await enforceRateLimitKey("asistente-lectura-global:" + new Date().toISOString().slice(0, 10), LECTURA_TOPE_DIARIO, 86_400_000)) return noPudo();
  try {
    const voz = VOCES[idioma];
    const audio = await modelo.run(voz.modelo, { text, speaker: voz.speaker, encoding: "mp3" }, { returnRawResponse: true });
    if (!audio.ok || !audio.body) { console.error("[asistente-lectura]", audio.status); return noPudo(); }
    return new Response(audio.body, { headers: { ...headers, "Content-Type": "audio/mpeg", "X-Content-Type-Options": "nosniff" } });
  } catch (e) {
    console.error("[asistente-lectura]", e instanceof Error ? e.name : "error");
    return noPudo();
  }
}
