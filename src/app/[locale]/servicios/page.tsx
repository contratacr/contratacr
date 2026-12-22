import { catalogoParaElCliente } from "@/lib/data/server-category-catalog";
import { treeGroup } from "@/lib/directory/group-tree";
import { sitemapSections } from "@/lib/directory/sitemap-sections";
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
 */
export default async function ServiciosPage({ searchParams }: { searchParams: Promise<{ grupo?: string | string[] }> }) {
  // A heading of the category tree has its own address (home tiles): the page is drawn opened on it from the first paint.
  const [{ grupo }, catalogo] = await Promise.all([searchParams, catalogoParaElCliente()]);
  const grupoInicial = sitemapSections().length > 0 && typeof grupo === "string" ? treeGroup(grupo)?.id ?? null : null;
  return <ServiciosClient key={grupoInicial ?? ""} catalogoInicial={catalogo} grupoInicial={grupoInicial} />;
}
