import { areaRead, writeArea } from "@/lib/data-d1";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cuentaCerrada, faltaSegundoFactor, lectorConCopia, lectorPrimero } from "@/lib/notifications/copia";
import { avisosAlDia, avisosPrimero, cambiarPrimero, leerPrimero } from "@/lib/notifications/primero";
import { avisarCopiado } from "@/lib/realtime/emitir";
import { idList, isUuid, ownDbFail, ownFail, ownJson, ownReader, ownWriter } from "@/lib/session/own-rows";
import type { Person } from "@/lib/supabase/get-user";

export const dynamic = "force-dynamic";

/**
 * MIS AVISOS. Leer los propios, marcarlos como leídos y borrarlos; nada más: el
 * texto, el tipo y la fecha los escribe el servidor.
 *
 * GET ?vista=lista[&limite=100] | sin-leer | total | desde&fecha=ISO | ultima | resena    [&fresco=1]
 * PATCH  {todas:true} | {ids:[…]} | {ticketId}
 * DELETE {todas:true} | {ids:[…]}
 *
 * Los mensajes del chat también están: un aviso por conversación, que se lee al abrir el chat (migración 806).
 * Se escribe en la base; la lectura puede salir de la copia en D1 (docs/infra/avisos-d1.md), salvo con `fresco=1`. Para quien
 * tiene sus avisos primero en D1 (docs/infra/avisos-primero-d1.md), ahí se lee y se escribe, y la base lo recibe después.
 */
const COLUMNAS = "id,type,title,message,data,read,created_at";
const MAX_IDS = 100;
const VISTAS = new Set(["lista", "sin-leer", "total", "desde", "ultima", "resena"]);

export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const vista = params.get("vista") ?? "lista";
  const fecha = Date.parse(params.get("fecha") ?? ""), limite = Math.min(100, Math.max(1, Math.trunc(Number(params.get("limite"))) || 20));
  // `sinPanel`: what the database does by itself (RLS) and the copy does not: notices of the panel, only for an active administrator.
  const pedir = (db: Pick<SupabaseClient, "from">, userId: string, sinPanel: boolean) => {
    const leer = (columnas: string) => {
      const consulta = db.from("notifications").select(columnas).eq("user_id", userId);
      return sinPanel ? consulta.neq("type", "admin_attention") : consulta;
    };
    const contar = () => {
      const consulta = db.from("notifications").select("id", { count: "exact", head: true }).eq("user_id", userId).eq("read", false);
      return sinPanel ? consulta.neq("type", "admin_attention") : consulta;
    };
    const recientes = (n: number) => leer(COLUMNAS).order("created_at", { ascending: false }).limit(n);
    return vista === "total" ? contar()
      : vista === "desde" ? contar().gt("created_at", new Date(fecha).toISOString())
        : vista === "lista" ? recientes(limite)
          : vista === "sin-leer" ? leer("id,type,data").eq("read", false)
            : vista === "ultima" ? recientes(1).eq("read", false)
              : leer("id,created_at").eq("type", "resena_google").eq("read", false).limit(1);
  };
  const cuenta = vista === "total" || vista === "desde", valida = VISTAS.has(vista) && (vista !== "desde" || Number.isFinite(fecha));
  const contestar = ({ data, count, error }: { data: unknown; count: number | null; error: { code?: string; message?: string } | null }) =>
    error || (cuenta && typeof count !== "number") ? ownDbFail(error ?? {}, req) : ownJson(cuenta ? { count } : { items: data });

  const quien = avisosPrimero() ? await lectorPrimero(req) : undefined;
  if (quien instanceof Response) return quien;
  if (quien && valida) {
    const { id } = quien.person, r = await leerPrimero(id, (db) => pedir(db, id, true));
    if (r) return r === "espera" ? ownFail(503, undefined, req) : contestar(r);
  }
  // With the copy on, a closed account gets nothing. Right after a change the browser asks with `fresco`: the database answers.
  const mio = areaRead("avisos") ? await lectorConCopia(req, params.get("fresco") === "1", quien) : await ownReader({ req });
  if (mio instanceof Response) return mio;
  if (!valida) return ownFail(400, "Solicitud inválida.", req);
  if (!await avisosAlDia(mio.userId)) return ownFail(503, undefined, req);
  return contestar(await pedir(mio.db as Pick<SupabaseClient, "from">, mio.userId, "admin" in mio && !mio.admin));
}

/** Marks or deletes in D1 when it is first for this person. Null: the database does it, as always. */
async function enD1({ db, userId, person }: { db: SupabaseClient; userId: string; person: Person }, req: Request, que: "leer" | "borrar", cuales: { ids?: string[]; caso?: string }): Promise<Response | null> {
  if (!avisosPrimero()) return await avisosAlDia(userId) ? null : ownFail(503, undefined, req);
  if (await faltaSegundoFactor(db, person)) return ownDbFail({ message: "MFA_REQUIRED" }, req);
  const r = await cambiarPrimero(userId, que, cuales);
  if (r === "base") return null;
  if (r === "espera") return ownFail(503, undefined, req);
  avisarCopiado(userId, { tema: "avisos", que: "cambio" });
  return ownJson({ ok: true });
}

export async function PATCH(req: Request) {
  const mio = await ownWriter(req, "avisos", { closedToo: true });
  if (mio instanceof Response) return mio;
  const { db, userId, body } = mio;
  const marcar = db.from("notifications").update({ read: true }).eq("user_id", userId);
  const ids = idList(body.ids, MAX_IDS);
  const consulta = body.todas === true ? marcar.eq("read", false)
    : ids ? marcar.in("id", ids)
      : isUuid(body.ticketId) ? marcar.eq("type", "support_reply").eq("read", false).contains("data", { ticketId: body.ticketId })
        : null;
  if (!consulta) return ownFail(400, "Solicitud inválida.", req);
  const hecho = await enD1(mio, req, "leer", body.todas === true ? {} : ids ? { ids } : { caso: body.ticketId as string });
  if (hecho) return hecho;
  const cerrada = areaRead("avisos") ? await cuentaCerrada(mio.person, req) : null;
  if (cerrada) return cerrada;
  // In the database first, then in the copy, before answering.
  const { error } = await writeArea("avisos", () => consulta);
  if (!error) avisarCopiado(userId, { tema: "avisos", que: "cambio" }); // the person's other tabs and devices
  return error ? ownDbFail(error, req) : ownJson({ ok: true });
}

export async function DELETE(req: Request) {
  const mio = await ownWriter(req, "avisos", { closedToo: true });
  if (mio instanceof Response) return mio;
  const { db, userId, body } = mio;
  const borrar = db.from("notifications").delete().eq("user_id", userId);
  const ids = idList(body.ids, MAX_IDS);
  const consulta = body.todas === true ? borrar : ids ? borrar.in("id", ids) : null;
  if (!consulta) return ownFail(400, "Solicitud inválida.", req);
  const hecho = await enD1(mio, req, "borrar", ids && body.todas !== true ? { ids } : {});
  if (hecho) return hecho;
  const cerrada = areaRead("avisos") ? await cuentaCerrada(mio.person, req) : null;
  if (cerrada) return cerrada;
  // In the database first, then in the copy, before answering.
  const { error } = await writeArea("avisos", () => consulta);
  if (!error) avisarCopiado(userId, { tema: "avisos", que: "cambio" }); // the person's other tabs and devices
  return error ? ownDbFail(error, req) : ownJson({ ok: true });
}
