import { cuentaCerrada } from "@/lib/direct-chat/cuenta-cerrada";
import { createClient } from "@/lib/supabase/server";
import { knownPerson } from "@/lib/supabase/get-user";
import { createAdminClient } from "@/lib/supabase/admin";
import { extDeLlave, leerRango, puedeEscucharVoz, tipoDeExt } from "@/lib/direct-chat/voz";
import { bucketDeVoz } from "@/lib/direct-chat/voz-r2";

// Reproduce una nota de voz (Worker aux). Se pide por id de MENSAJE, nunca por llave: solo las dos partes, nunca una
// nota eliminada o escondida «para mí». Soporta Range (206) para que la barra permita adelantar. Nunca se cachea.
export const runtime = "nodejs";

const NO_CACHE = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
const vacio = (status: number) => new Response(null, { status, headers: NO_CACHE });

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return vacio(404);
  const supabase = await createClient();
  const user = await knownPerson(supabase);
  if (!user || (await cuentaCerrada(user))) return vacio(401);
  const db = createAdminClient();
  const enVivo = async (): Promise<string | null> => {
    const { data: m } = await db.from("direct_messages")
      .select("conversation_id, message_type, voice_key, deleted_at, hidden_for").eq("id", id).maybeSingle();
    const mensaje = m as { conversation_id: string; message_type?: string; voice_key?: string | null; deleted_at?: string | null; hidden_for?: string[] | null } | null;
    if (!mensaje) return null;
    const { data: c } = await db.from("direct_conversations")
      .select("client_id, professional_profile_id, status").eq("id", mensaje.conversation_id).maybeSingle();
    return puedeEscucharVoz(c as { client_id: string; professional_profile_id: string } | null, mensaje, user.id) ? mensaje.voice_key! : null;
  };
  // From D1 when it says yes (docs/infra/mensajes-do.md, section 19). Off by default.
  const copia = process.env.CHAT_CHECK_D1 === "1" ? await import("@/lib/direct-chat/archivo-copia") : null;
  const key = await copia?.vozDeLaCopia(id, user, enVivo) ?? await enVivo();
  if (!key) return vacio(404);

  const bucket = await bucketDeVoz();
  if (!bucket) return vacio(503);
  const tipo = tipoDeExt(extDeLlave(key));
  const rangeHeader = req.headers.get("range");
  try {
    if (!rangeHeader) {
      const obj = await bucket.get(key);
      if (!obj) return vacio(404);
      return new Response(obj.body, { headers: { ...NO_CACHE, "Content-Type": tipo, "Content-Length": String(obj.size), "Accept-Ranges": "bytes" } });
    }
    const head = await bucket.head(key);
    if (!head) return vacio(404);
    const rango = leerRango(rangeHeader, head.size);
    if (rango === "invalido") return new Response(null, { status: 416, headers: { ...NO_CACHE, "Content-Range": `bytes */${head.size}` } });
    const obj = await bucket.get(key, rango ? { range: rango } : undefined);
    if (!obj) return vacio(404);
    if (!rango) return new Response(obj.body, { headers: { ...NO_CACHE, "Content-Type": tipo, "Content-Length": String(head.size), "Accept-Ranges": "bytes" } });
    return new Response(obj.body, {
      status: 206,
      headers: {
        ...NO_CACHE,
        "Content-Type": tipo,
        "Accept-Ranges": "bytes",
        "Content-Length": String(rango.length),
        "Content-Range": `bytes ${rango.offset}-${rango.offset + rango.length - 1}/${head.size}`,
      },
    });
  } catch {
    return vacio(503);
  }
}
