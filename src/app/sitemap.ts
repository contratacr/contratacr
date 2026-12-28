import type { MetadataRoute } from "next";
import { isMixedSection, placeRowsOn } from "@/lib/directory/group-tree";
import { HOME_PLACE_COUNTS } from "@/lib/data/home-place-counts";
import { MIN_VALUE_PLACES } from "@/lib/directory/section-filters";
import { createAdminClient } from "@/lib/supabase/admin";
import { tramoFicha } from "@/lib/marketplace-url";
import { rutaConIdioma } from "@/lib/prefijo-de-idioma";
import { cargarProyectosPublicos } from "@/lib/queries/proyectos-publicos";
import { sinOcultos } from "@/lib/queries/sin-ocultos";
import { getSupplyCounts, MIN_SUPPLY_FOR_LANDING } from "@/lib/queries/supply";
import { rutaDeBusqueda } from "@/lib/buscar-url";
import { getAllCategories } from "@/lib/data/categories";
import { canonicalServiceId } from "@/lib/data/service-id-aliases";
import { PRICE_GUIDES, PRICE_GUIDES_UPDATED, priceGuidePath } from "@/lib/price-guides/guides";
import { sitemapSections } from "@/lib/directory/sitemap-sections";
import { autorNoDisponible } from "@/lib/jobs/empleador";
import { embedEmpleadorCliente } from "@/lib/jobs/empleador-server";

const APP_URL = process.env.NEXT_PUBLIC_APP_URL || "https://contratacr.com";
// El sitio es bilingüe con hreflang: el mapa tiene que decir las dos direcciones
// de cada página, no solo la española. Sin /en, la mitad del sitio era invisible.
const IDIOMAS = ["es", "en"] as const;

/**
 * Antes /sitemap.xml devolvía la página de inicio: Google no tenía mapa del
 * sitio. Lista el home, los tableros, las búsquedas por servicio con oferta y
 * los perfiles públicos.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // Fuera de producción no hay mapa que ofrecer: armarlo recorre categorías,
  // oferta por provincia y los 283 perfiles, y solo servía para que los
  // buscadores entraran a un entorno de pruebas.
  if (!/^https:\/\/(www\.)?contratacr\.com$/.test(APP_URL.replace(/\/$/, ""))) return [];
  const out: MetadataRoute.Sitemap = [];

  // `lastModified` tiene que ser una fecha REAL. Antes las páginas fijas y las
  // de oficio llevaban `new Date()`, o sea el instante de la consulta: Google
  // veía 1 586 direcciones que decían haber cambiado todas justo en ese
  // segundo, en CADA lectura del mapa. Un dato que siempre dice «cambié ahora»
  // no distingue nada, así que el buscador aprende a ignorarlo —y de paso
  // gasta rastreo volviendo a páginas que no se tocaron, que en un sitio
  // chico es rastreo que les falta a las que sí importan.
  //
  // Lo que de verdad cambia en una página de oficio es su lista de
  // profesionales, así que la fecha sale del último perfil actualizado. Si no
  // se puede leer, se omite: no poner fecha es honesto; poner una inventada,
  // no.
  let ultimoCambio: Date | undefined;
  try {
    const { data } = await sinOcultos((excluirOcultos) => {
      const q = createAdminClient()
        .from("professionals")
        .select("updated_at")
        .eq("is_banned", false)
        .order("updated_at", { ascending: false })
        .limit(1);
      return (excluirOcultos ? q.eq("oculto_del_buscador", false) : q).maybeSingle();
    });
    const crudo = (data as { updated_at?: string } | null)?.updated_at;
    if (crudo) ultimoCambio = new Date(crudo);
  } catch { /* sin fecha es mejor que una fecha falsa */ }
  const fijos = ["", "/servicios", "/promociones", "/empleos", "/solicitudes", "/como-funciona", "/ayuda", "/mejorar-mi-perfil", "/verificacion-de-identidad", "/terminos", "/privacidad"];
  for (const p of fijos) for (const l of IDIOMAS) out.push({ url: `${APP_URL}${rutaConIdioma(l, `${p}` || "/")}`, lastModified: ultimoCambio, changeFrequency: "daily", priority: p === "" ? 1 : 0.8 });

  // /profesionales a secas no va: responde noindex. Sí sus páginas por servicio y por servicio y provincia, solo donde hay
  // oferta real: la misma cuenta que ya está en caché para toda la app (supply.ts), sin una consulta más por página.
  const oferta = await getSupplyCounts();
  const servicios = new Set(getAllCategories().map((c) => c.id));
  const conOferta = (cuenta: Record<string, number>) => Object.entries(cuenta).filter(([, n]) => n >= MIN_SUPPLY_FOR_LANDING).map(([clave]) => clave.split("|"));
  const paginas = [...conOferta(oferta.byCategory), ...conOferta(oferta.byCategoryProvince)]
    // A duplicate id redirects to its live service: only the live one is listed.
    .filter(([categoria]) => servicios.has(categoria) && canonicalServiceId(categoria) === categoria)
    .map(([categoria, provincia]) => rutaDeBusqueda({ categoria, provincia }));
  for (const ruta of new Set(paginas)) for (const l of IDIOMAS) out.push({ url: `${APP_URL}${rutaConIdioma(l, ruta)}`, lastModified: ultimoCambio, changeFrequency: "daily", priority: 0.7 });

  // Guías de precios: datos fijos del repo, con la fecha real de la última lectura.
  for (const p of ["/guias-de-precios", ...PRICE_GUIDES.map((g) => priceGuidePath(g.service))]) for (const l of IDIOMAS) out.push({ url: `${APP_URL}${rutaConIdioma(l, p)}`, lastModified: new Date(PRICE_GUIDES_UPDATED), changeFrequency: "monthly", priority: 0.7 });

  // Directorio (2026-11-18): las páginas de sección (/restaurantes, /cafes…) mientras DIR_ENABLED esté encendido, sin
  // Salud con DIR_HEALTH_ENABLED apagado. Las fichas van en /sitemap-directorio/sitemap/<sección>.xml (robots.ts las
  // lista). Sin fecha: la lista cambia con cada importación y no hay una fecha honesta por sección.
  // Each category is its own page (owner 2026-12-26): /cafes?kind=bakery, not the page that mixes bakeries, cafés and bars.
  const secciones = sitemapSections().map((s) => s.section as string);
  const categorias = [...secciones.filter((s) => !isMixedSection(s)).map((s) => `/${s}`), ...placeRowsOn(secciones).filter((r) => r.href.includes("?") && (HOME_PLACE_COUNTS[r.key] ?? 0) >= MIN_VALUE_PLACES).map((r) => r.href)];
  for (const ruta of new Set(categorias)) for (const l of IDIOMAS) out.push({ url: `${APP_URL}${rutaConIdioma(l, ruta)}`, changeFrequency: "daily", priority: 0.7 });

  try {
    const supabase = createAdminClient();
    const { data } = await sinOcultos((excluirOcultos) => {
      const q = supabase
        .from("professionals")
        .select("slug, updated_at, profiles(is_disabled)")
        .eq("is_banned", false)
        .neq("verification_status", "rejected")
        .not("slug", "is", null)
        .limit(5000);
      return excluirOcultos ? q.eq("oculto_del_buscador", false) : q;
    });
    for (const row of (data ?? []) as { slug: string; updated_at?: string | null; profiles?: unknown }[]) {
      if (autorNoDisponible({ professionals: row })) continue;
      for (const l of IDIOMAS) out.push({ url: `${APP_URL}${rutaConIdioma(l, `/profesionales/${row.slug}` || "/")}`, lastModified: row.updated_at ? new Date(row.updated_at) : ultimoCambio, changeFrequency: "weekly", priority: 0.6 });
    }
  } catch (err) {
    console.error("[sitemap] perfiles:", err);
  }

  // Las FICHAS de empleos y promociones vivas: son lo que la gente busca en
  // Google («vacante de X en Y»), y no estaban en el mapa —solo los tableros—.
  try {
    const supabase = createAdminClient();
    const hoy = new Date().toISOString().slice(0, 10);
    const [{ data: empleos }, { data: ofertas }] = await Promise.all([
      supabase.from("job_posts").select(`id, title, updated_at, professionals!job_posts_employer_id_fkey(is_banned,profiles(is_disabled))${await embedEmpleadorCliente("cuenta")}` as "*").eq("status", "published").limit(2000),
      supabase.from("professional_offers").select("id, title, updated_at, professionals!professional_offers_professional_id_fkey(is_banned,profiles(is_disabled))").eq("status", "published").or(`valid_until.is.null,valid_until.gte.${hoy}`).limit(2000),
    ]);
    // El sitemap publica el MISMO enlace que el canonical y el botón de
    // compartir: título + 8 caracteres. Publicaba el UUID mientras el resto del
    // app repartía la forma corta, y Google veía dos direcciones para lo mismo.
    for (const row of (empleos ?? []) as { id: string; title?: string | null; updated_at?: string | null }[]) {
      if (autorNoDisponible(row)) continue;
      for (const l of IDIOMAS) out.push({ url: `${APP_URL}${rutaConIdioma(l, `/empleos/${tramoFicha(row.title ?? "", row.id)}` || "/")}`, lastModified: row.updated_at ? new Date(row.updated_at) : ultimoCambio, changeFrequency: "weekly", priority: 0.7 });
    }
    for (const row of (ofertas ?? []) as { id: string; title?: string | null; updated_at?: string | null }[]) {
      if (autorNoDisponible(row)) continue;
      for (const l of IDIOMAS) out.push({ url: `${APP_URL}${rutaConIdioma(l, `/promociones/${tramoFicha(row.title ?? "", row.id)}` || "/")}`, lastModified: row.updated_at ? new Date(row.updated_at) : ultimoCambio, changeFrequency: "weekly", priority: 0.6 });
    }
  } catch (err) {
    console.error("[sitemap] empleos/ofertas:", err);
  }
  // Los proyectos abiertos también son páginas públicas con título propio; no
  // estaban en el sitemap.
  try {
    const proyectos = await cargarProyectosPublicos(2000);
    for (const proyecto of proyectos) {
      for (const l of IDIOMAS) out.push({ url: `${APP_URL}${rutaConIdioma(l, `/solicitudes/${tramoFicha(proyecto.title ?? "", proyecto.id)}` || "/")}`, lastModified: proyecto.created_at ? new Date(proyecto.created_at) : ultimoCambio, changeFrequency: "weekly", priority: 0.6 });
    }
  } catch (err) {
    console.error("[sitemap] proyectos:", err);
  }
  return out;
}
