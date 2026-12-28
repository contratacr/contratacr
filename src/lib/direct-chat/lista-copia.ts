import "server-only";
import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { queryArea } from "@/lib/data-d1";
import { FRESH_PUSH_DAYS } from "@/lib/direct-chat/availability";
import { alDiaPara } from "./sin-leer-copia";

// The list of Mensajes, open or archived, from the copies in D1 (docs/infra/lista-mensajes-d1.md). Off unless PEOPLE_D1_SYNC, PEOPLE_D1_READ and
// CHAT_UNREAD_D1 are 1 (with those of `chat` and `solicitudes`) and `scope` is `all` in D1. Null: the route asks the database, as always.
// It is of the moment for the same reason as the unread number: whoever changes a conversation notes it before (sin-leer-copia.ts), and until the copy has
// that change the database answers those two people. The copy has no permissions of its own: `userId` is the person of the session, and every query is
// about their conversations only.

type Row = Record<string, unknown>;
type Db = Pick<SupabaseClient, "from">;
/** The name of each account and the WhatsApp of each professional are not copied (docs/infra/datos-personales-en-d1.md): of these people only, whom the caller has already seen that are in
 * the conversations of whoever asks. Null: somebody is missing, or the database does not answer. */
async function comoSeLlaman(db: Db, gente: Row[]): Promise<{ nombres: Map<unknown, unknown>; numeros: Map<unknown, unknown> } | null> {
  const cuentas = gente.map((p) => p.id as string), fichas = gente.flatMap((p) => (p.professional_id ? [p.professional_id as string] : []));
  const [nombres, numeros] = await Promise.all([db.from("profiles").select("id, full_name, is_disabled").in("id", cuentas), fichas.length ? db.from("professionals").select("id, whatsapp, is_banned").in("id", fichas) : { data: [], error: null }]);
  if (nombres.error || numeros.error || nombres.data?.length !== cuentas.length || numeros.data?.length !== fichas.length) return null;
  // The WhatsApp of a professional who is suspended or closed their account is not given.
  const cerradas = new Set(nombres.data.filter((p) => p.is_disabled).map((p) => p.id)), suya = new Map(gente.map((p) => [p.professional_id, p.id]));
  return { nombres: new Map(nombres.data.map((p) => [p.id, p.full_name])), numeros: new Map(numeros.data.map((p) => [p.id, p.is_banned || cerradas.has(suya.get(p.id) as string) ? null : p.whatsapp])) };
}
/**
 * The mark of the names of a list: of whom it is, which conversations and people are in it, and when D1 last heard that each of them had changed. The source notes every change of a name or
 * a WhatsApp (853), so another name is another mark; neither of them is in it. Whoever sends back the mark of the names that they already hold is not given them again.
 */
const marcaDe = (persona: string, filas: Row[], gente: Row[]) => createHash("sha256").update(JSON.stringify([persona, filas.map((c) => String(c.id)).sort(), gente.map((p) => `${p.id}:${p._at}`).sort()])).digest("hex").slice(0, 32);
export type ListaDeLaCopia = {
  /** The mark of the names, when it is a list; `mismos`: whoever asks already holds them, and they are not here. */
  marca?: string; mismos?: boolean;
  conversaciones: Row[]; clientes: Row[]; solicitudes: Row[]; propuestas: Row[]; conApp: Set<string>;
  /** Of these, the ones with something not marked as delivered yet. */
  sinRecibir: string[];
};
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

type Consulta = { sql: string; args: unknown[] };
/** Who is in the conversations of `suyas` (a query that says whose they are) and what each one is about. */
export function deQuienesSon(suyas: string, args: unknown[]): Consulta[] {
  // What a conversation is about, now and before (`contexts`).
  const de = (columna: string, dato: string) => `with l as(${suyas}) select ${columna} from l union select json_extract(x.value,'$.${dato}') from l,json_each(l.contexts) x`;
  return [
    { sql: "select 1 x from copy_state where area='personas' and k='scope' and v='all'", args: [] },
    { sql: `with l as(${suyas}) select * from chat_people where id in(select client_id from l union select professional_profile_id from l)`, args },
    { sql: `select id,title,status from projects where id in(${de("project_id", "projectId")})`, args },
    { sql: `select id,status from proposals where id in(${de("proposal_id", "proposalId")})`, args },
  ];
}
/** The conversations with what `deQuienesSon` found. Null: the database is asked. */
export async function conQuienes(db: Db, filas: Row[], [encendida, personas, solicitudes, propuestas]: Row[][], quien?: { persona: string; tiene: string | null }): Promise<Omit<ListaDeLaCopia, "sinRecibir"> | null> {
  if (!encendida?.length) return null;
  const { decodeRow } = await import("@/lib/data-d1/tables");
  const gente = personas!.map((r) => decodeRow("chat_people", r)), cuentas = new Map(gente.map((p) => [p.id, p])), fichas = new Map(gente.map((p) => [p.professional_id, p]));
  // The copy knows the day that the app was opened and the database the hour: whoever is right on the limit is asked about there.
  const limite = new Date(Date.now() - FRESH_PUSH_DAYS * 86_400_000).toISOString().slice(0, 10);
  if (gente.some((p) => !p.whole || p.seen_on === limite)) return null;
  const conversaciones: Row[] = [];
  for (const fila of filas) {
    const c = decodeRow("direct_conversations", fila), p = fichas.get(c.professional_id);
    // Somebody that the copy does not have yet, or a professional profile that changed hands: the database.
    if (!p || !cuentas.has(c.client_id) || !cuentas.has(c.professional_profile_id)) return null;
    conversaciones.push({ ...c, professionals: { id: p.professional_id, slug: p.slug, business_name: p.business_name, public_business_name_only: p.public_business_name_only, profiles: { avatar_url: p.avatar_url } } });
  }
  // Before the names are read: one that changes in between comes with the old mark, and is asked again.
  const marca = quien && marcaDe(quien.persona, filas, personas!), mismos = !!marca && quien.tiene === marca;
  const datos = mismos ? { nombres: new Map(), numeros: new Map() } : await comoSeLlaman(db, gente);
  if (!datos) return null;
  for (const { professionals: pro, professional_profile_id: cuenta } of conversaciones as { professionals: Row & { profiles: Row }; professional_profile_id: unknown }[]) {
    pro.whatsapp = datos.numeros.get(pro.id);
    pro.profiles.full_name = datos.nombres.get(cuenta);
  }
  return {
    ...(marca ? { marca, mismos } : {}), conversaciones, solicitudes: solicitudes!, propuestas: propuestas!,
    clientes: gente.map((p) => ({ id: p.id, full_name: datos.nombres.get(p.id), avatar_url: p.avatar_url })),
    conApp: new Set(gente.filter((p) => String(p.seen_on ?? "") > limite).map((p) => String(p.id))),
  };
}

export async function listaDeLaCopia(db: Db, userId: string, archivadas: boolean, tiene: string | null = null): Promise<ListaDeLaCopia | null> {
  const alDia = UUID.test(userId) ? alDiaPara(userId) : null;
  if (!alDia) return null;
  const estado = archivadas ? "is not null" : "is null";
  // The same as the query of the route: not blocked, not deleted on their side, the latest 50.
  const suyas = `select * from direct_conversations where (client_id=?1 or professional_profile_id=?1) and status<>'blocked'
    and (client_id=?1 and client_archived_at ${estado} or professional_profile_id=?1 and professional_archived_at ${estado})
    and (client_id=?1 and client_deleted_at is null or professional_profile_id=?1 and professional_deleted_at is null)
    order by last_message_at desc nulls last,created_at desc limit 50`;
  const filas = await queryArea("personas", "list", [
    ...alDia(["chat", "personas", "solicitudes"]),
    { sql: suyas, args: [userId] },
    { sql: `with l as(${suyas}) select distinct m.conversation_id id from l join direct_messages m on m.conversation_id=l.id
      where case when l.client_id=?1 then l.client_unread_count else l.professional_unread_count end>0 and m.sender_id<>?1 and m.delivered_at is null`, args: [userId] },
    ...deQuienesSon(suyas, [userId]),
  ]);
  if (!filas?.[0]!.length || filas[1]!.length) return null;
  const lista = await conQuienes(db, filas[2]!, filas.slice(4), { persona: userId, tiene });
  return lista && { ...lista, sinRecibir: filas[3]!.map((r) => String(r.id)) };
}
