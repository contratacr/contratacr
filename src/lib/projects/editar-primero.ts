import "server-only";
import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { refreshAreas } from "@/lib/data-d1";
import { database, refusedText, saveFirst } from "@/lib/data-d1/copy";
import { arg } from "@/lib/data-d1/first";
import { avisarNoSeGuardo } from "@/lib/notifications/no-se-guardo";
import { sinSancion } from "@/lib/moderation/sanciones-copia";
import { withPromiseTimeout } from "@/lib/promise-timeout";

// A client corrects their own request, saved first in D1, and Supabase right after (docs/infra/publicaciones-primero-d1.md, section 8). The same way as closing it
// (cerrar-primero.ts). Only what they wrote: service, text and place. Supabase takes the words only while this note says that they are of an edit, and only
// when nobody changed the request later (901): the row that goes with a closing never brings back an old text.
const AREA = "solicitudes", ESPERA_MS = 2_500, MINUTO = 60_000;
/** In `proposal_tells`: this request was edited here, and Supabase may not have it yet. Only whoever wrote it hears, if it was not saved in the end. */
export const EDICION = "editar:";
const CAMPOS = ["category_id", "description", "title", "provincia_id", "canton_id"] as const;
export type Cambios = Record<(typeof CAMPOS)[number], string | null>;
export type SolicitudVista = Cambios & { client_id: string; contact_mode: string | null; status: string; updated_at: string | null };

/** What they wrote, without its words. */
const huella = (c: Record<string, unknown>) => createHash("sha256").update(JSON.stringify(CAMPOS.map((x) => c[x] ?? null))).digest("hex");
const momento = (ms: number) => new Date(ms).toISOString().replace(/\.?0*Z$/, "+00:00");
async function leer(id: string): Promise<(SolicitudVista & { espera: number }) | null> {
  const db = await database();
  if (!db) return null;
  const { results } = await withPromiseTimeout(db.prepare(`select j.client_id,j.contact_mode,j.status,j.updated_at,${CAMPOS.map((c) => `j.${c}`).join(",")},exists(select 1 from pending_writes w where w.area='${AREA}' and w.k=json_array('projects',j.id)) espera from projects j where j._k=json_array(?1)`).bind(id.toLowerCase()).all<SolicitudVista & { espera: number }>(), ESPERA_MS, "read timeout");
  return results[0] ?? null;
}

/** The request as D1 has it, only for its client. Null: not by this way. Whether it can be edited is looked at again when it is saved. */
export const paraEditar = (id: string, userId: string): Promise<SolicitudVista | null> => leer(id).then((r) => (r?.client_id === userId.toLowerCase() ? r : null), () => null);

/** True: saved. False: not by this way, and the usual way saves it: an edit that D1 kept without saying so is older, and Supabase leaves it out. */
export async function editarPrimero(id: string, userId: string, vista: SolicitudVista, cambios: Cambios): Promise<boolean> {
  id = id.toLowerCase(); userId = userId.toLowerCase();
  if (refusedText(cambios)) return false;
  const ahora = Date.now(), nota = `${EDICION}${id}`;
  try {
    const r = await saveFirst(AREA, id, {
      act: `${nota}:${vista.updated_at}`, input: huella(cambios), wait: true,
      args: { user: userId, visto: vista.updated_at, at: momento(ahora), ms: ahora, next: ahora + MINUTO, nota, huella: huella(cambios), ...cambios },
      when: `exists(select 1 from projects j where j.id=?1 and j.client_id=${arg("user")} and j.updated_at is ${arg("visto")}) and not exists(select 1 from pending_writes w where w.owner=?1 and w.area='${AREA}')${sinSancion(arg("user"), { tipo: "project", id: "?1" }, ahora)}`,
      keys: ["json_array('projects',?1)"],
      steps: [
        (done) => `insert into proposal_tells(id,project_id,professional_id,data,at,next) select ${arg("nota")},?1,'',json_object('at',${arg("at")},'user',${arg("user")},'huella',${arg("huella")}),${arg("ms")},${arg("next")} where ${done} on conflict(id) do update set data=excluded.data,at=excluded.at,next=excluded.next,tries=0`,
        (done) => `update projects as j set _h='',${CAMPOS.map((c) => `${c}=${arg(c)}`).join(",")},updated_at=${arg("at")} where j.id=?1 and ${done}`,
      ],
      answer: "1",
    });
    if (typeof r === "string" || !("value" in r)) return false;
    const queda = await leer(id);
    if (queda?.espera) return true;
    await quitarEdicion(nota);
    if (!queda || CAMPOS.some((c) => (queda[c] ?? null) !== cambios[c])) return false;
    await refreshAreas("tableros");
    return true;
  } catch (error) {
    console.warn("[projects] not edited first in D1", error instanceof Error ? error.message.slice(0, 160) : "failed");
    return false;
  }
}

/** Supabase has it, or did not take it. */
export async function quitarEdicion(nota: string) { await (await database())!.prepare("delete from proposal_tells where id=?1").bind(nota).run(); }

/** A note of `proposal_tells` that this file left, once nothing of the request is on its way. True: there is nothing left to do. What the database has is asked there. */
export async function contarEdicionEnEspera(admin: SupabaseClient, t: { id: string; project_id: string; data: string; at: number }): Promise<boolean> {
  const nota = JSON.parse(t.data) as { user?: string; huella?: string };
  // From before this, it does not say what was written.
  if (!nota.user || !nota.huella) return true;
  const { data, error } = await admin.from("projects").select(`client_id,${CAMPOS.join(",")}`).eq("id", t.project_id).maybeSingle();
  if (error) return false;
  const fila = data as unknown as Record<string, unknown> | null;
  if (fila?.client_id !== nota.user || huella(fila) === nota.huella) return true;
  return avisarNoSeGuardo(admin, { que: "correccion", llave: `${t.id}:${t.at}`, userId: nota.user, nombre: (fila.title as string | null) || null, link: `/solicitudes/${t.project_id}`, data: { project_id: t.project_id } });
}

/** They saved it again by the usual way: nobody has to hear about the one before. The note stays: with it, what waits is sent. */
export async function olvidarEdicion(id: string): Promise<void> {
  if (!process.env.REQUESTS_D1_WRITE) return;
  try { const db = await database(); if (db) await withPromiseTimeout(db.prepare("update proposal_tells set data=json_remove(data,'$.user') where id=?1").bind(`${EDICION}${id.toLowerCase()}`).run(), ESPERA_MS, "write timeout"); }
  catch (error) { console.warn("[projects] note of an edit not changed", error instanceof Error ? error.message.slice(0, 160) : "failed"); }
}
