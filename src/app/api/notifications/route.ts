import { areaRead, writeArea } from "@/lib/data-d1";
import { cuentaCerrada, lectorConCopia } from "@/lib/notifications/copia";
import { avisar } from "@/lib/realtime/emitir";
import { idList, isUuid, ownDbFail, ownFail, ownJson, ownReader, ownWriter } from "@/lib/session/own-rows";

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
 * Se escribe siempre en la base; la lectura puede salir de la copia en D1 (docs/infra/avisos-d1.md), salvo con `fresco=1`.
 */
const COLUMNAS = "id,type,title,message,data,read,created_at";
const MAX_IDS = 100;

export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const vista = params.get("vista") ?? "lista";
  // With the copy on, a closed account gets nothing. Right after a change the browser asks with `fresco`: the database answers.
  const mio = areaRead("avisos") ? await lectorConCopia(req, params.get("fresco") === "1") : await ownReader({ req });
  if (mio instanceof Response) return mio;
  const { db, userId } = mio;
  // What the database does by itself (RLS) and the copy does not: notices of the panel, only for an active administrator.
  const sinPanel = "admin" in mio && !mio.admin;
  const leer = (columnas: string) => {
    const consulta = db.from("notifications").select(columnas).eq("user_id", userId);
    return sinPanel ? consulta.neq("type", "admin_attention") : consulta;
  };
  const contar = () => {
    const consulta = db.from("notifications").select("id", { count: "exact", head: true }).eq("user_id", userId).eq("read", false);
    return sinPanel ? consulta.neq("type", "admin_attention") : consulta;
  };

  if (vista === "total" || vista === "desde") {
    let consulta = contar();
    if (vista === "desde") {
      const fecha = Date.parse(params.get("fecha") ?? "");
      if (!Number.isFinite(fecha)) return ownFail(400, "Solicitud inválida.", req);
      consulta = consulta.gt("created_at", new Date(fecha).toISOString());
    }
    const { count, error } = await consulta;
    return error || typeof count !== "number" ? ownDbFail(error ?? {}, req) : ownJson({ count });
  }

  const recientes = (n: number) => leer(COLUMNAS).order("created_at", { ascending: false }).limit(n);
  const limite = Math.min(100, Math.max(1, Math.trunc(Number(params.get("limite"))) || 20));
  const consulta = vista === "lista" ? recientes(limite)
    : vista === "sin-leer" ? leer("id,type,data").eq("read", false)
      : vista === "ultima" ? recientes(1).eq("read", false)
        : vista === "resena" ? leer("id,created_at").eq("type", "resena_google").eq("read", false).limit(1)
          : null;
  if (!consulta) return ownFail(400, "Solicitud inválida.", req);
  const { data, error } = await consulta;
  return error ? ownDbFail(error, req) : ownJson({ items: data });
}

export async function PATCH(req: Request) {
  const mio = await ownWriter(req, "avisos");
  if (mio instanceof Response) return mio;
  const { db, userId, body } = mio;
  const cerrada = areaRead("avisos") ? await cuentaCerrada(userId, req) : null;
  if (cerrada) return cerrada;
  const marcar = db.from("notifications").update({ read: true }).eq("user_id", userId);
  const ids = idList(body.ids, MAX_IDS);
  const consulta = body.todas === true ? marcar.eq("read", false)
    : ids ? marcar.in("id", ids)
      : isUuid(body.ticketId) ? marcar.eq("type", "support_reply").eq("read", false).contains("data", { ticketId: body.ticketId })
        : null;
  if (!consulta) return ownFail(400, "Solicitud inválida.", req);
  // In the database first, then in the copy, before answering.
  const { error } = await writeArea("avisos", () => consulta);
  if (!error) avisar(userId, { tema: "avisos", que: "cambio" }); // the person's other tabs and devices
  return error ? ownDbFail(error, req) : ownJson({ ok: true });
}

export async function DELETE(req: Request) {
  const mio = await ownWriter(req, "avisos");
  if (mio instanceof Response) return mio;
  const { db, userId, body } = mio;
  const cerrada = areaRead("avisos") ? await cuentaCerrada(userId, req) : null;
  if (cerrada) return cerrada;
  const borrar = db.from("notifications").delete().eq("user_id", userId);
  const ids = idList(body.ids, MAX_IDS);
  const consulta = body.todas === true ? borrar : ids ? borrar.in("id", ids) : null;
  if (!consulta) return ownFail(400, "Solicitud inválida.", req);
  // In the database first, then in the copy, before answering.
  const { error } = await writeArea("avisos", () => consulta);
  if (!error) avisar(userId, { tema: "avisos", que: "cambio" }); // the person's other tabs and devices
  return error ? ownDbFail(error, req) : ownJson({ ok: true });
}
