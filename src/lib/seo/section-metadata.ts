import type { Metadata } from "next";
import { alternativasDeIdioma } from "@/lib/seo/alternates";
import { rutaDeImagenDeSeccion, tarjetaSocial } from "@/lib/seo/imagen-social";
import { placeRowHref, placeViewLabel, TREE_SECTIONS, viewRow } from "@/lib/directory/group-tree";

type Params = Record<string, string | string[] | undefined>;
const VIEW_KEYS = ["kind", "cuisine", "soda", "q"];

/** Address of the category a section page shows (/cafes?kind=bakery), or null: the whole section or another filter. */
export function sectionViewPath(section: string, params: Params): string | null {
  const values = Object.fromEntries(VIEW_KEYS.map((k) => [k, typeof params[k] === "string" ? (params[k] as string) : undefined]));
  const row = viewRow(section, values);
  return row && (!values.q || row.q) ? placeRowHref(row, TREE_SECTIONS) : null;
}

/**
 * Metadata of a section page (/cafes, /talleres…). Each category is its own page (owner 2026-12-26): /cafes?kind=bakery is
 * «Panaderías en Costa Rica», with its own address for the search engines; with a place, the title says it. Any other parameter
 * (a filter, a place, a page) stays out of the index, as before.
 */
export function sectionMetadata(section: string, locale: string, params: Params, title: string, description: string): Metadata {
  const en = locale === "en", path = sectionViewPath(section, params), text = (k: string) => (typeof params[k] === "string" ? (params[k] as string).trim().slice(0, 60) : "");
  const values = Object.fromEntries(VIEW_KEYS.map((k) => [k, text(k) || undefined])), label = placeViewLabel(section, values);
  const place = text("canton") || text("province");
  const name = label ? `${en ? label.en : label.es} ${en ? "in" : "en"} Costa Rica` : title;
  const full = place ? name.replace(/Costa Rica$/, place) : name;
  const about = label ? (en ? `${label.en} in ${place || "Costa Rica"} with location, hours and phone.` : `${label.es} en ${place || "Costa Rica"} con ubicación, horario y teléfono.`) : description;
  const own = path ? [...new URLSearchParams(path.split("?")[1])].length : 0;
  const filtered = Object.keys(params).length > own;
  return { title: `${full} | ContrataCR`, description: about, ...(filtered ? { robots: { index: false, follow: true } } : {}), alternates: alternativasDeIdioma(locale, path ?? `/${section}`), ...tarjetaSocial(locale, full, about, rutaDeImagenDeSeccion(section)) };
}
