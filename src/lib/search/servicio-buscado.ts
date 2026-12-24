import { filtrosDeRuta } from "@/lib/buscar-url";
import { esServicioDelCatalogo } from "@/lib/data/categories";

/** The service of a search address (/profesionales/electricidad/alajuela, ?categoria=electricidad), or undefined. */
export function servicioDeLaBusqueda(address: string | null | undefined): string | undefined {
  if (!address?.startsWith("/")) return undefined;
  const [path, query = ""] = address.split("#")[0].split("?");
  const id = new URLSearchParams(query).get("categoria") || filtrosDeRuta(path, esServicioDelCatalogo)?.categoria;
  return id && id !== "todas" && esServicioDelCatalogo(id) ? id : undefined;
}

/** The service of the results on screen. The first drawing happens on the server, where there is no address to read. */
export function servicioEnPantalla(): string | undefined {
  return typeof window === "undefined" ? undefined : servicioDeLaBusqueda(window.location.pathname + window.location.search);
}
