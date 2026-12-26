import type { ToolContext } from "@/lib/asistente/types";
import type { Carta, CvDocumento } from "@/lib/cv/documento";
import { servidor } from "@/lib/asistente/tools/crear/_comun";
import { UUID, di } from "./_comun";

/**
 * GUARDAR LOS DOCUMENTOS DE LA CONVERSACIÓN. Cada escritura comprueba en el
 * servidor que el documento es de la cuenta que tiene la sesión; repetir el mismo
 * id actualiza ese documento. Los tests reemplazan estas funciones por dobles.
 */
export type Cuenta = { nombre: string; correo: string; telefono: string; ubicacion: string; enlace: string };
type Fallo = { ok: false; error: string; href?: string };
const NO_GUARDADO = (ctx: ToolContext): Fallo => ({ ok: false, error: di(ctx, "No se pudo guardar. Intente de nuevo; no se va a repetir.", "It could not be saved. Try again; it will not be duplicated.") });

/** Huella del contenido, sin importar el orden de las claves (Postgres las reordena). */
export function huella(v: unknown): string {
  const fijo = (x: unknown): unknown => (Array.isArray(x) ? x.map(fijo) : x && typeof x === "object" ? Object.fromEntries(Object.entries(x).filter(([, y]) => y !== undefined).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, y]) => [k, fijo(y)])) : x);
  let h = 5381;
  for (const c of JSON.stringify(fijo(v))) h = ((h * 33) ^ c.codePointAt(0)!) >>> 0;
  return h.toString(36);
}

const cuentas = new WeakMap<ToolContext, Promise<Cuenta | null>>(), curriculums = new WeakMap<ToolContext, Promise<CvDocumento | null>>();
function unaPorTurno<T>(mapa: WeakMap<ToolContext, Promise<T | null>>, ctx: ToolContext, leer: () => Promise<T | null>): Promise<T | null> {
  let p = mapa.get(ctx);
  if (!p) { p = leer().catch(() => null); mapa.set(ctx, p); }
  return p;
}
/** ¿El documento guardado es de esta cuenta? */
export const suyo = (tipo: "cv" | "carta" | "cotizacion", id: string, ctx: ToolContext) => servidorDeDocumentos.esSuyo(tipo, id, ctx);

export const servidorDeDocumentos = {
  /** Nombre y contacto de la cuenta. null sin sesión. Una lectura por mensaje. */
  cuenta: (ctx: ToolContext): Promise<Cuenta | null> => unaPorTurno(cuentas, ctx, async () => {
    if (!ctx.user) return null;
    const db = await servidor.db();
    const { data: { user } } = await db.auth.getUser();
    if (!user || user.id !== ctx.user.id) return null;
    const [perfil, pro] = await Promise.all([
      db.from("profiles").select("full_name").eq("id", user.id).maybeSingle(),
      // El teléfono no se lee de la tabla con la sesión (permisos por columna): esta función da solo la ficha propia.
      db.rpc("get_my_professional").maybeSingle(),
    ]);
    const [{ getCantonById, getProvinceById }, { formatFullPersonName }] = await Promise.all([import("@/lib/data/cr-geography"), import("@/lib/display-name")]);
    const p = (pro.data ?? {}) as Record<string, string | null>;
    const lugar = [getCantonById(String(p.canton_id ?? ""))?.name, getProvinceById(String(p.provincia_id ?? ""))?.name].filter(Boolean).join(", ");
    return {
      nombre: formatFullPersonName(String(perfil.data?.full_name ?? "")) || "", correo: String(user.email ?? ""), telefono: String(p.whatsapp || p.call_phone || "").replace(/^\+?506(?=\d{8}$)/, ""),
      ubicacion: lugar ? `${lugar}, Costa Rica` : "", enlace: p.slug ? `contratacr.com/profesionales/${p.slug}` : "",
    };
  }),

  /** Su currículum más reciente, para escribir la carta. */
  ultimoCv: (ctx: ToolContext): Promise<CvDocumento | null> => unaPorTurno(curriculums, ctx, async () => {
    if (!ctx.user) return null;
    const { data } = await (await servidor.db()).from("cv_documents").select("datos").eq("user_id", ctx.user.id).eq("tipo", "cv").order("updated_at", { ascending: false }).limit(1);
    const { normalizarCv } = await import("@/lib/cv/normalizar");
    return normalizarCv((data as { datos?: { cv?: Partial<CvDocumento> } }[] | null)?.[0]?.datos?.cv);
  }),

  async esSuyo(tipo: "cv" | "carta" | "cotizacion", id: string, ctx: ToolContext): Promise<boolean> {
    if (!ctx.user || !UUID.test(id)) return false;
    const db = await servidor.db();
    if (tipo !== "cotizacion") return !!(await db.from("cv_documents").select("id").eq("id", id).eq("user_id", ctx.user.id).eq("tipo", tipo).maybeSingle()).data;
    const { data: pro } = await db.from("professionals").select("id").eq("profile_id", ctx.user.id).maybeSingle();
    return !!pro && !!(await db.from("quotes").select("id").eq("id", id).eq("professional_id", pro.id).maybeSingle()).data;
  },

  async guardarCotizacion(body: Record<string, unknown>, ctx: ToolContext): Promise<{ ok: true; id: string; numero: string; archivo: string } | Fallo> {
    const r = await servidor.ruta(async () => (await import("@/app/api/quotes/route")).POST as never, "/api/quotes", body, ctx);
    const q = r.data.quote as import("@/lib/quotes").Quote | undefined;
    if (!r.ok || !q?.id) return typeof r.data.error === "string" && r.status < 500 && r.status >= 400 ? { ok: false, error: r.data.error } : NO_GUARDADO(ctx);
    const { idiomaDeQuote, nombreArchivoCotizacion, numeroCotizacion } = await import("@/lib/quotes");
    return { ok: true, id: q.id, numero: numeroCotizacion(q), archivo: `${nombreArchivoCotizacion(q, q.professional_full_name || q.professional_name || "", idiomaDeQuote(q, ctx.locale) === "en")}.pdf` };
  },

  /** Un currículum o una carta en Mi panel (cv_documents, solo de la cuenta: RLS y el filtro por user_id). */
  async guardarDocumento(o: { id: string; tipo: "cv" | "carta"; titulo: string; cv: CvDocumento; carta: Carta }, ctx: ToolContext): Promise<{ ok: true } | Fallo> {
    if (!UUID.test(o.id)) return NO_GUARDADO(ctx);
    const db = await servidor.db();
    const { data: { user } } = await db.auth.getUser();
    if (!user || user.id !== ctx.user?.id) return { ok: false, error: di(ctx, "Su sesión expiró. Entre de nuevo; lo que contestó sigue aquí.", "Your session expired. Sign in again; your answers are still here.") };
    const contenido = { cv: o.cv, carta: o.carta }, datos = { ...contenido, ...(o.tipo === "cv" ? { etiqueta: o.titulo } : {}), asistente: huella(contenido) };
    const previo = await db.from("cv_documents").select("tipo, datos").eq("id", o.id).eq("user_id", user.id).maybeSingle();
    if (previo.error) return NO_GUARDADO(ctx);
    if (!previo.data) {
      const { error } = await db.from("cv_documents").insert({ id: o.id, tipo: o.tipo, titulo: o.titulo.slice(0, 120), datos });
      if (!error) return { ok: true };
      return /cv_documents_limit/.test(String(error.message ?? "")) ? { ok: false, error: di(ctx, "Ya llegó al máximo de currículums y cartas guardados. Borre uno en Mi panel y toque el botón otra vez.", "You reached the maximum of saved resumes and letters. Delete one in My panel and tap the button again.") } : NO_GUARDADO(ctx);
    }
    // Si lo cambió en Mi panel, no se le pasa por encima.
    const antes = previo.data.datos as { cv?: unknown; carta?: unknown; asistente?: string };
    if (previo.data.tipo !== o.tipo || antes.asistente !== huella({ cv: antes.cv, carta: antes.carta })) return { ok: false, error: di(ctx, "Este documento ya se cambió en Mi panel. Ábralo ahí para no perder esos cambios.", "This document was already changed in My panel. Open it there so those changes are not lost."), href: `${di(ctx, "", "/en")}/dashboard/profesional?tab=${o.tipo}` };
    // Una postulación que va en camino lleva el documento como estaba al enviarla.
    if (!await (await import("@/lib/jobs/asentar")).asentarPostulacionesDe(user.id)) return NO_GUARDADO(ctx);
    const { data, error } = await db.from("cv_documents").update({ titulo: o.titulo.slice(0, 120), datos }).eq("id", o.id).eq("user_id", user.id).select("id").maybeSingle();
    return error || !data ? NO_GUARDADO(ctx) : { ok: true };
  },
};
