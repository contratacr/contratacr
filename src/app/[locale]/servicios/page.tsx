import { cleanCache } from "@/lib/edge-cache/clean-cache";
import { catalogoParaElCliente } from "@/lib/data/server-category-catalog";
import { DIR_ENABLED } from "@/lib/directory/feature-flags";
import { PLACE_SECTIONS } from "@/lib/directory/place-verticals";
import { countDirectoryPlaces } from "@/lib/directory/search-server";
import type { SearchVertical } from "@/lib/directory/search-schemas";
import { createAdminClient } from "@/lib/supabase/admin";
import { ServiciosClient } from "./servicios-client";

/**
 * La envoltura de servidor de /servicios.
 *
 * La pantalla es de cliente —buscador, grupos, vistas de teléfono—, pero su
 * CONTENIDO es el catálogo de servicios, y ese catálogo vive en la base. Una
 * página de cliente no lo ve al pre-renderizarse (ver `catalogoParaElCliente`),
 * así que salía con el catálogo fijo y se rehacía entera al hidratar. Aquí se
 * trae en el servidor y se le entrega como dato: el primer pintado ya es el
 * completo, no cambia después, y es lo que lee Google.
 *
 * Con el directorio encendido también se trae el total de negocios de cada
 * sección (las baldosas de "Empresas"). Si la cuenta falla, la baldosa se pinta
 * sin número: nunca un "0" inventado. Una falla total lanza y no se guarda.
 */
const placeTotals = cleanCache(async () => {
  const entries = await Promise.all(PLACE_SECTIONS.map(async (s) => [s.section, await countDirectoryPlaces(s.section as SearchVertical, {})] as const));
  if (entries.every(([, n]) => n === null)) throw new Error("sin conteos");
  return Object.fromEntries(entries) as Record<string, number | null>;
}, ["servicios-place-totals-v1"], { revalidate: 600 });

/** Published professionals (same rule as the public listings), for the "Profesionales" tile. Null when the count fails. */
const professionalsTotal = cleanCache(async () => {
  const { count, error } = await createAdminClient().from("professionals").select("id", { count: "exact", head: true })
    .eq("is_banned", false).eq("oculto_del_buscador", false).neq("verification_status", "rejected");
  if (error) throw new Error("professionals total failed"); // never kept: the caller shows no total this time
  return count;
}, ["servicios-professionals-total-v1"], { revalidate: 600 });

export default async function ServiciosPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  // Carga inmediata (2026-11-29, docs/qa/carga-inmediata-2026-11-29.md): `?vista=negocios` used to be read only in the browser, so the
  // page hydrated on the "Servicios" tab and then switched to "Negocios". The server reads it now and the client starts
  // on the right tab (this makes the page dynamic; the catalogue and counts stay in unstable_cache).
  const vista = (await searchParams).vista;
  const vistaInicial = vista === "negocios" ? "negocios" : null;
  const [catalogoInicial, placeTotalsBySection, prosTotal] = await Promise.all([
    catalogoParaElCliente(),
    DIR_ENABLED ? placeTotals().catch(() => ({} as Record<string, number | null>)) : Promise.resolve({} as Record<string, number | null>),
    DIR_ENABLED ? professionalsTotal().catch(() => null) : Promise.resolve(null),
  ]);
  return <ServiciosClient catalogoInicial={catalogoInicial} placeTotals={placeTotalsBySection} prosTotal={prosTotal} vistaInicial={vistaInicial} />;
}
