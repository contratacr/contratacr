import "server-only";
import { createHash } from "node:crypto";
import { areaRead, queryArea, refreshAreas } from "@/lib/data-d1";
import { despuesDeResponder } from "@/lib/after-response";
import { withPromiseTimeout } from "@/lib/promise-timeout";
import { createAdminClient } from "@/lib/supabase/admin";
import type { HiloLeido, ObjetoDeConversacion } from "./objeto-reglas";
import { alDiaPara } from "./sin-leer-copia";

// What the object of a conversation keeps, good for ten more minutes without reading it again from Supabase (docs/infra/mensajes-do.md, section 23). Loaded only with CHAT_CHECK_D1
// in 1 and `renew` in `compare` or `on` in D1 (0068).
//  · What passes through the site is told to the object before it is written. This is only for what does not (the console, a trigger): the copy in D1 has it within a minute, so if the
//    copy says the same as the object, nothing happened. Not one difference, and not one doubt: otherwise Supabase is read, as always.
//  · No text goes to the object: only the fingerprint of what the copy says. The object checks who asks again, and that nothing changed meanwhile.
//  · Who confirms readings is not in D1. The marks of `propia` say whether the two accounts changed; if they did, or it is not known, only that is asked.
//  · Supabase is read whole at least once an hour, whatever the copy says: the text does not stay longer than that in the object.

type Fila = Record<string, unknown>;
type Marcas = [string, string] | null;
const LEER_MS = 800, FRESCA_MS = 3 * 60_000, LARGA = 1_000;
const DE_CONVERSACION = ["id", "client_id", "professional_profile_id", "status", "client_deleted_at", "professional_deleted_at", "client_unread_count", "professional_unread_count"];
const DE_MENSAJE = ["id", "conversation_id", "sender_id", "body", "attachment_urls", "read_at", "delivered_at", "created_at", "edited_at", "deleted_at", "reply_to_id", "card", "message_type", "voice_duration_ms", "hidden_for"];

/** The same text for the same value, whatever the order of its keys. */
const texto = (v: unknown): string => (Array.isArray(v) ? `[${v.map(texto)}]` : v && typeof v === "object" ? `{${Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => `${JSON.stringify(k)}:${texto(x)}`)}}` : JSON.stringify(v ?? null));
/** Everything that decides what the two are given, and to whom. */
export const huellaDelHilo = (conversacion: Fila, mensajes: readonly Fila[]) => createHash("sha256").update(texto([
  DE_CONVERSACION.map((k) => conversacion[k]),
  mensajes.map((m) => DE_MENSAJE.map((k) => (k === "hidden_for" ? [...(m[k] as string[] | null) ?? []].sort() : m[k]))).sort((a, b) => (String(a[0]) < String(b[0]) ? -1 : 1)),
])).digest("base64");

/** One mark for each of the two accounts, of now, and as of when. Null: not known. */
async function marcasDe(partes: readonly [string, string]): Promise<{ marcas: [string, string]; de: number } | null> {
  if (!areaRead("propia")) return null;
  const filas = await withPromiseTimeout(queryArea("propia", "receipts", [{
    sql: `select o.id,o.rev,cast(f.v as integer) de from own_row_stamps o join copy_state s on s.area='propia' and s.k='scope' and s.v='all' join copy_state f on f.area='propia' and f.k='fresh_at' and cast(f.v as integer)>=?3 where o.id in(?1,?2)`,
    args: [...partes, Date.now() - FRESCA_MS],
  }]), LEER_MS, "receipts timeout").catch(() => null);
  const de = (id: string) => filas?.[0]?.find((r) => r.id === id), [a, b] = partes.map(de);
  return a && b ? { marcas: [String(a.rev), String(b.rev)], de: Number(a.de) } : null;
}
/** BEFORE the two are asked whether they confirm readings: what is written down is never newer than that answer. */
export const marcasDeAntes = async (partes: readonly [string, string]): Promise<Marcas> => (await marcasDe(partes))?.marcas ?? null;

type Copia = { huella: string; de: number };
/** What D1 has of this conversation, as of when. Null: not of the moment, or it is not of this person. */
async function deLaCopia(id: string, persona: string): Promise<Copia | null> {
  const alDia = alDiaPara(persona);
  if (!alDia) return null;
  const filas = await withPromiseTimeout(queryArea("chat", "renew", [
    ...alDia(["chat"]),
    { sql: "select cast(v as integer) de from copy_state where area='chat' and k='fresh_at'", args: [] },
    { sql: "select * from direct_conversations where id=?1 and (client_id=?2 or professional_profile_id=?2)", args: [id, persona] },
    { sql: `select m.* from direct_messages m join direct_conversations c on c.id=m.conversation_id where c.id=?1 and (c.client_id=?2 or c.professional_profile_id=?2) limit ${LARGA + 1}`, args: [id, persona] },
  ]), LEER_MS, "renew timeout").catch(() => null);
  if (!filas?.[0]!.length || filas[1]!.length || !filas[3]!.length || filas[4]!.length > LARGA) return null;
  const { decodeRow } = await import("@/lib/data-d1/tables");
  return { huella: huellaDelHilo(decodeRow("direct_conversations", filas[3]![0]!) as Fila, filas[4]!.map((r) => decodeRow("direct_messages", r) as Fila)), de: Number(filas[2]![0]?.de ?? 0) };
}

type De = { objeto: ObjetoDeConversacion; conversacion: string; persona: string; partes: [string, string]; sello: string; vuelta: string; marcas: Marcas };
/** The messages for this person, again from the object, or null: Supabase. */
export async function renovarHilo({ objeto, partes, marcas, ...de }: De): Promise<HiloLeido | null> {
  try {
    const [copia, ahora] = await Promise.all([deLaCopia(de.conversacion, de.persona), marcasDe(partes)]);
    if (!copia) return null;
    let confirma: [boolean, boolean] | undefined;
    if (!ahora || !marcas || ahora.marcas.some((m, i) => m !== marcas[i])) {
      const { data, error } = await withPromiseTimeout(createAdminClient().from("profiles").select("id, confirmaciones_de_lectura").in("id", partes), LEER_MS, "receipts timeout");
      const filas = data as { id: string; confirmaciones_de_lectura?: boolean }[] | null;
      if (error || partes.some((p) => !filas?.some((f) => f.id === p))) return null;
      confirma = partes.map((p) => filas!.find((f) => f.id === p)!.confirmaciones_de_lectura !== false) as [boolean, boolean];
    }
    const leido = await withPromiseTimeout(objeto.renovar({ ...de, huella: copia.huella, copiado: confirma ? copia.de : Math.min(copia.de, ahora!.de), confirma, marcas: ahora?.marcas ?? null }), LEER_MS, "renew timeout");
    return leido.mensajes ? leido : null;
  } catch (error) {
    console.warn("[mensajes-do] not renewed", error instanceof Error ? error.message.slice(0, 160) : "failed");
    return null;
  }
}

/** With `renew` in `compare`: whether the copy said the same as Supabase, that has just answered. Only counted; a difference says in which conversation, without a text or a person. */
export function compararRenovar(conversacion: string, persona: string, viva: string): void {
  despuesDeResponder((async () => {
    const copia = await deLaCopia(conversacion, persona);
    if (!copia) return;
    let que = "renovar_igual";
    if (copia.huella !== viva) {
      if (!await refreshAreas("chat")) return;
      const db = createAdminClient(), otra = await deLaCopia(conversacion, persona);
      const [c, m] = await Promise.all([db.from("direct_conversations").select("*").eq("id", conversacion).maybeSingle(), db.from("direct_messages").select("*").eq("conversation_id", conversacion)]);
      if (!otra || c.error || m.error || !c.data) return;
      que = otra.huella === huellaDelHilo(c.data as Fila, (m.data ?? []) as Fila[]) ? "renovar_tarde" : "dif_renovar";
    }
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    const { DATOS_D1: d1 } = getCloudflareContext().env as { DATOS_D1?: { prepare(sql: string): { bind(...v: unknown[]): unknown }; batch(list: unknown[]): Promise<unknown> } };
    await d1?.batch([
      d1.prepare("insert into message_shadow(day,what,n) values(?1,?2,1) on conflict(day,what) do update set n=n+1").bind(new Date().toISOString().slice(0, 10), que),
      ...(que === "dif_renovar" ? [d1.prepare("insert into message_shadow_differences(at,conversation_id,what) values(?1,?2,'renovar')").bind(Date.now(), conversacion)] : []),
    ]);
  })().catch((error) => console.warn("[mensajes-do] not compared", error instanceof Error ? error.message.slice(0, 160) : "failed")), "mensajes-do:renovar");
}
