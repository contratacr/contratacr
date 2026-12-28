import { claveDeTramo, rangoDePrefijo } from "@/lib/marketplace-url";
import { perfilesBloqueadosPor } from "@/lib/queries/bloqueos";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCategoryLabel } from "@/lib/data/categories";
import { getCantonById, getProvinceById } from "@/lib/data/cr-geography";
import { repairVisibleText } from "@/lib/text/repair-visible-text";
import { primerNombre, type ProyectoPublico } from "@/lib/proyectos";
import { describeGuidedAnswers } from "@/lib/projects/guided-questions";
import { getLocale } from "next-intl/server";
import { requestsFromCopy } from "@/lib/marketplace/d1/boards";
import { lectorDeSolicitudes, solicitudesEnCopia, unaSolicitud } from "@/lib/projects/copia";

/**
 * Desde cuándo hay tablero público de proyectos. Lo publicado antes salió con
 * otra promesa y se queda fuera; ver la nota dentro de la consulta.
 */
export const TABLERO_PUBLICO_DESDE = "2026-09-15T00:00:00Z";

/**
 * Los proyectos abiertos, tal como salen al tablero público.
 *
 * Se lee con el cliente de servicio porque la tabla `projects` solo deja leer al
 * dueño (o a un profesional que calce con la profesión), y aquí la lista es
 * pública. Lo que se devuelve está recortado a mano: título, qué necesita, zona,
 * fecha, el nombre de quien publica y su foto de cuenta. El teléfono, el
 * correo, la cédula y la identidad del beneficiario no salen nunca de aquí.
 */
export async function cargarProyectosPublicos(limite = 100): Promise<ProyectoPublico[]> {
  try { return (await cargarProyectosPublicosConAutor(limite, await getLocale(), 0, undefined, true)).map(({ client_id: _author, ...item }) => { void _author; return item; }); }
  catch (error) { console.error("Could not load public projects", error); return []; }
}

/** Server-only ownership metadata; callers must strip client_id before serialization. `shared`: the answer is kept for everybody (sitemap, picture of a link). */
export async function cargarProyectosPublicosConAutor(limite: number, locale: string, offset = 0, tramo?: string, shared = false): Promise<DelTablero[]> {
  return (await tableroDeSolicitudes(limite, locale, offset, tramo, shared)).solicitudes;
}
type DelTablero = ProyectoPublico & { client_id: string };
/**
 * The same, for whoever reads them by parts. The requests of a closed account are left out after reading them: `hayMas` looks at how many were read, and
 * `cerrada` says that something was left out (docs/infra/tableros-d1.md).
 */
export async function tableroDeSolicitudes(limite: number, locale: string, offset = 0, tramo?: string, shared = false): Promise<{ solicitudes: DelTablero[]; hayMas: boolean; cerrada: boolean }> {
  const copied = await requestsFromCopy(limite, offset, tramo, { shared });
  if (copied) return { solicitudes: copied.map((fila) => ({ ...aProyectoPublico(fila, cuentaPublica(fila.account as Record<string, unknown>), locale), client_id: String(fila.client_id ?? "") })), hayMas: copied.length >= limite, cerrada: false };
  const db = createAdminClient();
  const clave=tramo?claveDeTramo(tramo):null;
  if(tramo&&!clave?.id&&!clave?.prefijo)return { solicitudes: [], hayMas: false, cerrada: false };
  const columnas = "id, title, description, category_id, provincia_id, canton_id, created_at, client_name_snapshot, client_id, status";
  const consulta = (extra: string, porPermiso: boolean) => {
    const selection: string=columnas+extra;
    let base=db.from("projects").select(selection).eq("status","open");
    base=porPermiso?base.eq("allow_direct_contact",true):base.gte("created_at",TABLERO_PUBLICO_DESDE);
    // Asked to ONE professional: never on the board, whatever its permission says. One with both was listed for everybody and
    // answered «Solicitud no encontrada» to every proposal (2026-12-24). The column came with contact_mode (650).
    if(extra.includes("contact_mode"))base=base.is("target_professional_id",null);
    if(clave?.id)base=base.eq("id",clave.id);
    else if(clave?.prefijo){const rango=rangoDePrefijo(clave.prefijo);base=base.gte("id",rango.desde).lte("id",rango.hasta);}
    return base.order("created_at",{ascending:false}).order("id",{ascending:false}).range(offset,offset+limite-1);
  };
  // Older schemas lack the explicit permission column; retain the launch-date
  // privacy boundary rather than exposing projects created under older rules.
  const consultaVieja = (extra:string)=>consulta(extra,false);

  // guided_answers viene de la misma migración 650 que contact_mode: las dos caen juntas al esquema anterior.
  let { data, error } = await consulta(", allow_direct_contact, allow_phone_contact, contact_mode, guided_answers", true);
  // Sin la migración 650 todavía: el tablero de antes, sin el modo de contacto.
  if (error?.code === "42703") ({ data, error } = await consulta(", allow_direct_contact, allow_phone_contact", true));
  if (error?.code === "42703") ({ data, error } = await consultaVieja(""));
  if (error) {
    throw new Error(`public-projects-unavailable: ${error.code}`);
  }

  const filas = (data ?? []) as unknown as Array<Record<string, unknown>>;

  // La foto y el nombre de la cuenta, en una sola consulta aparte. Se lee así
  // —y no con un join— para no depender del nombre de la llave foránea, que
  // cambia entre entornos. Si falla, el tablero sigue saliendo con el nombre
  // que se guardó al publicar.
  const idsDeClientes = [...new Set(filas.map((fila) => String(fila.client_id ?? "")).filter(Boolean))];
  const cerradas = new Set<string>();
  const cuentas = new Map<string, { nombre: string | null; foto: string | null; verificada?: boolean }>();
  if (idsDeClientes.length > 0) {
    const { data: perfiles } = await db.from("profiles").select("id, full_name, avatar_url, client_identity_status, is_disabled").in("id", idsDeClientes);
    for (const perfil of (perfiles ?? []) as Array<Record<string, unknown>>) {
      if (perfil.is_disabled) cerradas.add(String(perfil.id));
      cuentas.set(String(perfil.id), cuentaPublica(perfil));
    }
  }

  const visibles = filas.filter((fila) => !cerradas.has(String(fila.client_id ?? "")));
  return {
    solicitudes: visibles.map((fila) => ({...aProyectoPublico(fila, cuentas.get(String(fila.client_id ?? "")), locale),client_id:String(fila.client_id??"")})),
    hayMas: filas.length >= limite,
    cerrada: visibles.length < filas.length,
  };
}

const cuentaPublica = (perfil: Record<string, unknown>) => ({
  nombre: perfil.full_name ? repairVisibleText(String(perfil.full_name)) : null,
  foto: perfil.avatar_url ? String(perfil.avatar_url) : null,
  verificada: perfil.client_identity_status === "verified",
});

/** A public shared link is resolved directly, never through the first list page. */
export async function cargarProyectoPublico(tramo:string,userId?:string):Promise<ProyectoPublico|null>{
  return (await buscarProyectoPublico(tramo,userId)).proyecto;
}
/** `cerrada`: it is on the board, but whoever published it closed their account. */
export async function buscarProyectoPublico(tramo:string,userId?:string):Promise<{proyecto:ProyectoPublico|null;cerrada:boolean}>{
  const [{solicitudes,cerrada},blocked]=await Promise.all([tableroDeSolicitudes(1,await getLocale(),0,tramo),perfilesBloqueadosPor(userId)]);
  const row=solicitudes[0];if(!row||blocked.has(row.client_id))return {proyecto:null,cerrada};
  const {client_id:_author,...item}=row;void _author;return {proyecto:item,cerrada:false};
}

/**
 * Una fila de `projects` como la ve el tablero. Estaba dentro del `.map` de la
 * consulta pública; se saca aquí para que la ficha de UN proyecto —la del
 * dueño, que puede estar finalizado o cancelado— salga exactamente igual y no
 * haya dos versiones del mismo recorte.
 */
function aProyectoPublico(
  fila: Record<string, unknown>,
  cuenta: { nombre: string | null; foto: string | null; verificada?: boolean } | undefined,
  locale: string,
): ProyectoPublico {
    const provinciaId = (fila.provincia_id as string | null) ?? null;
    const cantonId = (fila.canton_id as string | null) ?? null;
    const provincia = provinciaId ? getProvinceById(provinciaId)?.name ?? null : null;
    const canton = cantonId ? getCantonById(cantonId)?.name ?? null : null;
    const categoryId = (fila.category_id as string | null) ?? null;
    // El nombre de la cuenta manda sobre el que se guardó al publicar: si
    // alguien lo corrigió después, el tablero muestra el corregido.
    const nombreDeLaCuenta = cuenta?.nombre || repairVisibleText(String(fila.client_name_snapshot ?? ""));
    return {
      id: String(fila.id),
      title: repairVisibleText(String(fila.title ?? "")),
      description: repairVisibleText(String(fila.description ?? "")),
      category_id: categoryId,
      category_name: categoryId ? getCategoryLabel(categoryId, locale) : null,
      provincia_id: provinciaId,
      canton_id: cantonId,
      location_label: canton && provincia ? `${canton}, ${provincia}` : provincia,
      created_at: String(fila.created_at),
      client_first_name: primerNombre(nombreDeLaCuenta),
      client_name: nombreDeLaCuenta || primerNombre(nombreDeLaCuenta),
      client_avatar_url: cuenta?.foto ?? null,
      client_verified: cuenta?.verificada === true,
      allow_direct_contact: fila.allow_direct_contact !== false,
      // Apagado por omisión, y también cuando la columna todavía no existe:
      // que a alguien le llamen se concede, no se asume.
      allow_phone_contact: fila.allow_phone_contact === true,
      contact_mode: fila.contact_mode === "proposals" ? "proposals" : "whatsapp_direct",
      ...(fila.guided_answers ? { answer_chips: resumenDeRespuestas(categoryId, fila.guided_answers, repairVisibleText(String(fila.title ?? "")), locale) } : {}),
    } satisfies ProyectoPublico;
}

/**
 * Hasta tres respuestas de la solicitud guiada (2026-12-10), para la tarjeta de la lista: «Casa», «Esta semana». Solo
 * el texto de la opción elegida, nunca el JSON. La primera respuesta ya va en el título («Plomería: una fuga»), así
 * que se salta la que el título ya dice, y también «Otro», que no informa nada. Son las mismas respuestas que la ficha
 * muestra a cualquiera; las fotos del problema NO viajan aquí (solo dueño y profesionales las ven).
 */
function resumenDeRespuestas(categoryId: string | null, respuestas: unknown, titulo: string, locale: string): string[] {
  const enTitulo = titulo.toLocaleLowerCase("es");
  return [...new Set(describeGuidedAnswers(categoryId, respuestas, locale === "en" ? "en" : "es")
    .map((fila) => fila.value.trim())
    .filter((valor) => valor && !/^(otro|otra|other)$/i.test(valor) && !enTitulo.includes(valor.toLocaleLowerCase("es"))))]
    .slice(0, 3);
}

// The name kept with the request is not in the copy (docs/infra/datos-personales-en-d1.md): with the copy on it is read from the database, and only
// for an account without a name of its own.
const nombreEnLaFila = () => (solicitudesEnCopia() ? "" : ", client_name_snapshot");
async function conSuNombre(db: SupabaseClient, fila: Record<string, unknown>, nombre: string | null | undefined): Promise<Record<string, unknown>> {
  if (nombre || "client_name_snapshot" in fila) return fila;
  const { data } = await db.from("projects").select("client_name_snapshot").eq("id", String(fila.id)).maybeSingle();
  return { ...fila, client_name_snapshot: (data as { client_name_snapshot?: string | null } | null)?.client_name_snapshot ?? null };
}

/**
 * UN proyecto, el de su dueño, en cualquier estado.
 *
 * El tablero público solo sirve los abiertos, así que abrir desde el panel un
 * proyecto ya finalizado o cancelado daba «página no encontrada». Quien lo
 * publicó tiene que poder mirarlo siempre: es suyo. Se lee con el cliente de
 * servicio —la tabla solo deja leer al dueño o a un profesional que calce— y se
 * comprueba a mano que `client_id` sea quien pregunta; sin eso, no devuelve
 * nada. Sale con el MISMO recorte que el tablero: ni teléfono, ni correo, ni
 * cédula.
 */
// Acepta el enlace corto (título + 8): «Ver solicitud» del panel lo usa, y con
// solo el id completo una cerrada por inactividad daba «página no encontrada»
// a su propio dueño (18-nov-2026). Con el prefijo se busca SOLO entre las suyas.
export async function cargarProyectoDelDueno(tramo: string, userId: string | null | undefined): Promise<ProyectoPublico | null> {
  const clave = claveDeTramo(tramo);
  if ((!clave.id && !clave.prefijo) || !userId) return null;
  const locale = await getLocale();
  const db = createAdminClient();
  const columnas = "id, title, description, category_id, provincia_id, canton_id, created_at, client_id, status" + nombreEnLaFila();
  const consulta = (extra: string) => unaSolicitud<unknown>((copia) => {
    const base = copia.from("projects").select(`${columnas}${extra}`).eq("client_id", userId);
    if (clave.id) return base.eq("id", clave.id).maybeSingle();
    const { desde, hasta } = rangoDePrefijo(clave.prefijo!);
    return base.gte("id", desde).lte("id", hasta).limit(1).maybeSingle();
  });
  let { data, error } = await consulta(", allow_direct_contact, contact_mode");
  if (error?.code === "42703") ({ data, error } = await consulta(", allow_direct_contact"));
  if (error?.code === "42703") ({ data, error } = await consulta(""));
  if (error) throw new Error(`own-project-unavailable: ${error.code}`);
  if (!data) return null;
  const fila = data as unknown as Record<string, unknown>;
  if (String(fila.client_id ?? "") !== userId) return null;
  const { data: perfil } = await db.from("profiles").select("full_name, avatar_url, client_identity_status").eq("id", userId).maybeSingle();
  const p = perfil as { full_name?: string | null; avatar_url?: string | null; client_identity_status?: string | null } | null;
  return {
    ...aProyectoPublico(await conSuNombre(db, fila, p?.full_name), {
      nombre: p?.full_name ? repairVisibleText(String(p.full_name)) : null,
      foto: p?.avatar_url ? String(p.avatar_url) : null,
      verificada: p?.client_identity_status === "verified",
    }, locale),
    status: String(fila.status ?? ""),
  };
}

/**
 * Los proyectos que publicó quien está mirando, para que su propia ficha no le
 * ofrezca escribirse por WhatsApp ni guardarse a sí mismo. Se lee con SU sesión:
 * la tabla solo le deja ver los suyos, así que no hace falta más filtro que ese.
 */
export async function idsDeMisProyectos(
  supabase: SupabaseClient,
  userId: string | null | undefined,
): Promise<string[]> {
  if (!userId) return [];
  // En cualquier estado: una cerrada también es suya, y su ficha no puede
  // ofrecerle escribirse a sí mismo (18-nov-2026).
  const { data, error } = await (solicitudesEnCopia() ? lectorDeSolicitudes() : supabase).from("projects").select("id").eq("client_id", userId);
  if (error) return [];
  return ((data ?? []) as Array<{ id: string }>).map((fila) => String(fila.id));
}

/**
 * UNA solicitud vista por un PROFESIONAL que tiene que ver con ella aunque ya no esté en el tablero (migración 650):
 * la "Solicitar cotización" que le mandaron a él (target_professional_id) o una a la que ya respondió con una
 * propuesta (para saber si le eligieron o si se cerró). Mismo recorte que el tablero: ni teléfono, ni correo, ni
 * cédula. Sin relación con la solicitud, no devuelve nada.
 */
export async function cargarProyectoParaProfesional(tramo: string, userId: string | null | undefined): Promise<ProyectoPublico | null> {
  const clave = claveDeTramo(tramo);
  if ((!clave.id && !clave.prefijo) || !userId) return null;
  const db = createAdminClient();
  const { data: pro, error: proError } = await db.from("professionals").select("id").eq("profile_id", userId).maybeSingle();
  if (proError) throw new Error(`pro-project-unavailable: ${proError.code}`);
  const proId = (pro as { id?: string } | null)?.id;
  if (!proId) return null;
  const columnas = "id, title, description, category_id, provincia_id, canton_id, created_at, client_id, status, allow_direct_contact, contact_mode, target_professional_id" + nombreEnLaFila();
  const { data, error } = await unaSolicitud<unknown>((copia) => {
    const base = copia.from("projects").select(columnas);
    return clave.id
      ? base.eq("id", clave.id).maybeSingle()
      : base.gte("id", rangoDePrefijo(clave.prefijo!).desde).lte("id", rangoDePrefijo(clave.prefijo!).hasta).limit(1).maybeSingle();
  });
  if (error) throw new Error(`pro-project-unavailable: ${error.code}`);
  if (!data) return null;
  const fila = data as unknown as Record<string, unknown>;
  if (String(fila.client_id ?? "") === userId) return null;
  let relacionado = fila.target_professional_id === proId;
  if (!relacionado) {
    const { data: propuesta } = await unaSolicitud((copia) => copia.from("proposals").select("id").eq("project_id", String(fila.id)).eq("professional_id", proId).maybeSingle());
    relacionado = Boolean(propuesta);
  }
  // Already closed but it was on the board: the link in their e-mail says it is closed instead of "not found".
  if (!relacionado) relacionado = !fila.target_professional_id && fila.allow_direct_contact === true && fila.status !== "open";
  if (!relacionado) return null;
  const blocked = await perfilesBloqueadosPor(userId);
  if (blocked.has(String(fila.client_id ?? ""))) return null;
  const { data: perfil } = await db.from("profiles").select("full_name, avatar_url, client_identity_status").eq("id", String(fila.client_id ?? "")).maybeSingle();
  const p = perfil as { full_name?: string | null; avatar_url?: string | null; client_identity_status?: string | null } | null;
  return {
    ...aProyectoPublico(await conSuNombre(db, fila, p?.full_name), {
      nombre: p?.full_name ? repairVisibleText(String(p.full_name)) : null,
      foto: p?.avatar_url ? String(p.avatar_url) : null,
      verificada: p?.client_identity_status === "verified",
    }, await getLocale()),
    status: String(fila.status ?? ""),
  };
}
