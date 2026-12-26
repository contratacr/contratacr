import "server-only";
import { createHash } from "node:crypto";
import { refreshAreas } from "@/lib/data-d1";
import { database, refusedText, saveFirst } from "@/lib/data-d1/copy";
import { arg } from "@/lib/data-d1/first";
import { sinSancion } from "@/lib/moderation/sanciones-copia";
import { withPromiseTimeout } from "@/lib/promise-timeout";

// A client corrects their own request, saved first in D1, and Supabase right after (docs/infra/publicaciones-primero-d1.md, section 8). The same way as closing it
// (cerrar-primero.ts). Only what they wrote: service, text and place. Supabase takes the words only while this note says that they are of an edit, and only
// when nobody changed the request later (901): the row that goes with a closing never brings back an old text.
const AREA = "solicitudes", ESPERA_MS = 2_500, MINUTO = 60_000;
/** In `proposal_tells`: this request was edited here, and Supabase may not have it yet. Nobody is told. */
export const EDICION = "editar:";
const CAMPOS = ["category_id", "description", "title", "provincia_id", "canton_id"] as const;
export type Cambios = Record<(typeof CAMPOS)[number], string | null>;
export type SolicitudVista = Cambios & { client_id: string; contact_mode: string | null; status: string; updated_at: string | null };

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
      act: `${nota}:${vista.updated_at}`, input: createHash("sha256").update(JSON.stringify(CAMPOS.map((c) => cambios[c]))).digest("hex"), wait: true,
      args: { user: userId, visto: vista.updated_at, at: momento(ahora), ms: ahora, next: ahora + MINUTO, nota, ...cambios },
      when: `exists(select 1 from projects j where j.id=?1 and j.client_id=${arg("user")} and j.updated_at is ${arg("visto")}) and not exists(select 1 from pending_writes w where w.owner=?1 and w.area='${AREA}')${sinSancion(arg("user"), { tipo: "project", id: "?1" }, ahora)}`,
      keys: ["json_array('projects',?1)"],
      steps: [
        (done) => `insert into proposal_tells(id,project_id,professional_id,data,at,next) select ${arg("nota")},?1,'',json_object('at',${arg("at")}),${arg("ms")},${arg("next")} where ${done} on conflict(id) do update set data=excluded.data,at=excluded.at,next=excluded.next,tries=0`,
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
