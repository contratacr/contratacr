import { catalogoParaElCliente } from "@/lib/data/server-category-catalog";
import { DIR_ENABLED } from "@/lib/directory/feature-flags";
import { loadPlaceSubcategoryCounts } from "@/lib/directory/section-filters-server";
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
 * Con el directorio encendido también trae, en la misma respuesta, cuántos lugares tiene cada subcategoría de Tiendas,
 * Restaurantes y Cafés (lectura en caché de 10 minutos): las de menos de 5 no se muestran. Sin el directorio
 * (producción) no hay ninguna llamada extra.
 */
export default async function ServiciosPage() {
  const [catalogoInicial, subcategorias] = await Promise.all([
    catalogoParaElCliente(),
    DIR_ENABLED ? loadPlaceSubcategoryCounts() : Promise.resolve(null),
  ]);
  return <ServiciosClient catalogoInicial={catalogoInicial} subcategoryCounts={subcategorias} />;
}
