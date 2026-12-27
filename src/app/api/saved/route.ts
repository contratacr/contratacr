import { todayCopy } from "@/lib/professionals/d1";
import { cuentaCerrada, cuentaNoPuedeEscribir, lectorConCopia } from "@/lib/notifications/copia";
import { cualesGuardados, favoritosEnCopia, itemsGuardados, profesionalesGuardados } from "@/lib/saved/copia";
import { guardadosMandanEnD1, guardarItem, guardarProfesionales, quitarItem, quitarProfesional } from "@/lib/saved/escritura";
import { isObject, isUuid, ownDbFail, ownFail, ownJson, ownReader, ownWriter } from "@/lib/session/own-rows";

export const dynamic = "force-dynamic";

/**
 * MIS FAVORITOS: promociones, empleos y solicitudes (`saved_items`) y
 * profesionales (`saved_professionals`). Los negocios van en /api/listas.
 *
 * GET ?tipo=items | ?tipo=profesionales | ?claves=job:<id>,offer:<id>
 * POST   {item:{tipo,id,snapshot}} | {profesionales:[{id,snapshot}]}
 * DELETE {item:{tipo,id}} | {profesional:id}
 *
 * With the copy in D1 on (docs/infra/favoritos-d1.md), the account is checked live before anything; what the copy does not
 * answer is asked to the database, as always. The writes: src/lib/saved/escritura.ts.
 */
const TIPOS = ["offer", "job", "project"];
const MAX = 50;
const invalida = (req: Request) => ownFail(400, "Solicitud inválida.", req);
type Item = { tipo: string; id: string; snapshot?: unknown };
const esItem = (v: unknown): v is Item => isObject(v) && TIPOS.includes(String(v.tipo)) && isUuid(v.id);

/** A closed account writes nothing (asked here, not by ownWriter); when D1 saves first, neither does whoever lacks the second factor. */
const noPuede = async ({ db, person }: Exclude<Awaited<ReturnType<typeof ownWriter>>, Response>, req: Request) =>
  guardadosMandanEnD1() ? cuentaNoPuedeEscribir(db, person, req) : cuentaCerrada(person, req);

export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const copia = favoritosEnCopia();
  const mio = copia ? await lectorConCopia(req, true) : await ownReader({ sensitive: false, req });
  if (mio instanceof Response) return mio;
  const { db, userId } = mio;

  const claves = params.get("claves")?.split(",");
  if (claves) {
    const items = claves.map((clave) => { const [tipo, id] = clave.split(":"); return { tipo, id }; });
    if (items.length > MAX || !items.every(esItem)) return invalida(req);
    let guardadas = copia ? await cualesGuardados(userId, items.map((i) => i.id)) : null;
    if (!guardadas) {
      const { data, error } = await db.from("saved_items").select("item_type,item_id").eq("user_id", userId).in("item_id", items.map((i) => i.id));
      if (error) return ownDbFail(error, req);
      guardadas = new Set(data.map((f) => `${f.item_type}:${f.item_id}`));
    }
    const suyas = guardadas;
    return ownJson({ claves: claves.filter((clave) => suyas.has(clave.toLowerCase())) });
  }

  const tipo = params.get("tipo");
  const consulta = tipo === "items" ? db.from("saved_items").select("id,item_type,item_id,snapshot").eq("user_id", userId)
    : tipo === "profesionales" ? db.from("saved_professionals").select("professional_id,snapshot").eq("client_id", userId)
      : null;
  if (!consulta) return invalida(req);
  const copiados = copia ? await (tipo === "items" ? itemsGuardados : profesionalesGuardados)(userId) : null;
  const { data, error } = copiados ? { data: copiados, error: null } : await consulta.order("created_at", { ascending: false });
  if (error) return ownDbFail(error, req);
  if (tipo === "items") return ownJson({ items: data });
  // With the saved professionals, what their public profile says today (the saved copy may be old).
  const ids = (data as { snapshot?: { id?: unknown } | null }[]).map((row) => row.snapshot?.id).filter(isUuid);
  const copiadas = ids.length ? await todayCopy(ids).catch(() => null) ?? [] : [], estan = new Set(copiadas.map((p) => p.id));
  const faltan = ids.filter((id) => !estan.has(id.toLowerCase()));
  const { data: actuales } = faltan.length
    ? await db.from("professionals").select("id, business_name, videoconsulta, coverage_country").in("id", faltan)
    : { data: null };
  return ownJson({ items: data, current: [...copiadas, ...actuales ?? []] });
}

export async function POST(req: Request) {
  const mio = await ownWriter(req, "favoritos", { maxBytes: 524_288, closedToo: true });
  if (mio instanceof Response) return mio;
  const { db, userId, body } = mio;
  const negada = await noPuede(mio, req);
  if (negada) return negada;
  const { item, profesionales } = body;
  if (esItem(item) && isObject(item.snapshot)) {
    const { error } = await guardarItem(db, userId, { tipo: item.tipo, id: item.id, snapshot: item.snapshot });
    return error ? ownDbFail(error, req) : ownJson({ ok: true });
  }
  if (!Array.isArray(profesionales) || !profesionales.length || profesionales.length > MAX
    || !profesionales.every((p) => isObject(p) && isUuid(p.id) && isObject(p.snapshot))) return invalida(req);
  const { error } = await guardarProfesionales(db, userId, profesionales);
  return error ? ownDbFail(error, req) : ownJson({ ok: true });
}

export async function DELETE(req: Request) {
  const mio = await ownWriter(req, "favoritos", { closedToo: true });
  if (mio instanceof Response) return mio;
  const { db, userId, body } = mio;
  const negada = await noPuede(mio, req);
  if (negada) return negada;
  const { item, profesional } = body;
  if (!esItem(item) && !isUuid(profesional)) return invalida(req);
  const { error } = await (esItem(item) ? quitarItem(db, userId, item) : quitarProfesional(db, userId, profesional as string));
  return error ? ownDbFail(error, req) : ownJson({ ok: true });
}
