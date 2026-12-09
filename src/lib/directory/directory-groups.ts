import type { LucideIcon } from "lucide-react";
import { SECTION_VISUAL_IDS, sectionIcon } from "@/lib/visuals/section-visuals";
import { DIRECTORY_SECTION_LABELS } from "@/lib/search/directory-search";
import { idiomaDe } from "@/lib/prefijo-de-idioma";
import { TREE_SECTIONS, treeGroup } from "./group-tree";

// Place sections of the directory: labels, blurbs and order. The GROUPS of the sections (which theme each one belongs to) are
// the group tree (lib/directory/group-tree.ts, taxonomy study 2026-12-09), the single tree used by every directory-on
// surface; the old DIRECTORY_GROUPS / PLACE_MENU_GROUPS maps that contradicted it are gone. A section that is not enabled
// (useSiteFeatures().directorySections / sitemapSections()) is filtered out and an empty group is hidden.
// Plain module (no "use client") so server pages and client menus can both import it.
/** Icon of each section — a read-only view of the single visuals module (lib/visuals/section-visuals.ts); new code calls
 * sectionIcon(id) / <SectionIcon id> there directly. Kept for existing importers. */
export const DIRECTORY_SECTION_ICONS: Readonly<Record<string, LucideIcon>> = Object.fromEntries(
  SECTION_VISUAL_IDS.filter((id) => !id.includes(":")).map((id) => [id, sectionIcon(id)]),
);
export type Bilingual = { es: string; en: string };

/** One line per section (hub cards). */
export const DIRECTORY_SECTION_BLURBS: Record<string, Bilingual> = {
  restaurantes: { es: "Sodas, restaurantes y comida para llevar", en: "Sodas, restaurants and takeout" },
  cafes: { es: "Cafeterías, panaderías y bares", en: "Coffee shops, bakeries and bars" },
  supermercados: { es: "Supermercados y precios para comparar", en: "Supermarkets and prices to compare" },
  pulperias: { es: "Pulperías, minisúper y tiendas de barrio", en: "Corner stores and neighborhood shops" },
  ferreterias: { es: "Ferreterías y materiales de construcción", en: "Hardware stores and building supplies" },
  farmacias: { es: "Farmacias y horarios de atención", en: "Pharmacies and opening hours" },
  salud: { es: "Clínicas, consultorios y laboratorios", en: "Clinics, practices and labs" },
  veterinarias: { es: "Veterinarias y tiendas para mascotas", en: "Vets and pet shops" },
  belleza: { es: "Salones, barberías y spas", en: "Salons, barbers and spas" },
  gimnasios: { es: "Gimnasios y centros deportivos", en: "Gyms and sports centers" },
  gasolineras: { es: "Gasolineras y precios de combustible", en: "Fuel stations and fuel prices" },
  talleres: { es: "Talleres mecánicos, llantas y repuestos", en: "Auto repair, tires and parts" },
  hospedaje: { es: "Hoteles, cabinas y alojamientos", en: "Hotels, cabins and lodging" },
  tours: { es: "Tours, museos y agencias de viajes", en: "Tours, museums and travel agencies" },
  bancos: { es: "Bancos y cajeros automáticos", en: "Banks and ATMs" },
  parqueos: { es: "Parqueos públicos, techados y para motos", en: "Public, covered and motorcycle parking" },
  lavacar: { es: "Lavacar, autolavado y detallado", en: "Car washes, self-service and detailing" },
  atracciones: { es: "Cataratas, playas, miradores y parques nacionales", en: "Waterfalls, beaches, viewpoints and national parks" },
  tiendas: { es: "Ropa, celulares, electrónica, muebles y más", en: "Clothing, phones, electronics, furniture and more" },
  "centros-comerciales": { es: "Centros y plazas comerciales", en: "Malls and shopping plazas" },
  "mercados-y-carnicerias": { es: "Carnicerías, pescaderías, mercados y ferias", en: "Butchers, fish markets and farmers markets" },
  tramites: { es: "Municipalidades, Correos, tribunales y oficinas públicas", en: "Municipalities, post offices, courts and public offices" },
  educacion: { es: "Universidades, colegios, escuelas e idiomas", en: "Universities, schools and language schools" },
  transporte: { es: "Terminales, aeropuertos y alquiler de carros", en: "Bus stations, airports and car rental" },
};

/** Every place section in the order of the group tree. */
export const CURATED_PLACE_SECTIONS: readonly string[] = TREE_SECTIONS;

/** The place sections that are enabled, in tree order. */
export function curatedPlaces(enabled: readonly string[]): { section: string; label: Bilingual }[] {
  return CURATED_PLACE_SECTIONS.filter((s) => enabled.includes(s) && DIRECTORY_SECTION_LABELS[s]).map((s) => ({ section: s, label: DIRECTORY_SECTION_LABELS[s] }));
}

/** Service categories that duplicate a place section (production catalogue entries): kept for the visuals guard
 * (scripts/verify-section-visuals.mjs). Directory-on screens hide a service whose providers are listed inside an enabled
 * section through LEGACY_BUSINESS_CATEGORIES (service-business-sections.ts). */
export const SERVICE_MENU_HIDE: ReadonlySet<string> = new Set(["restaurantes_comida", "cafeterias", "farmacias", "gasolineras", "supermercados_minisuper", "ferreterias"]);

/** The enabled place sections of a tree group, in tree order. */
export function groupPlaces(groupId: string, enabled: readonly string[]): { section: string; label: Bilingual }[] {
  return (treeGroup(groupId)?.categories ?? []).flatMap((c) => (c.section && enabled.includes(c.section) && DIRECTORY_SECTION_LABELS[c.section] ? [{ section: c.section, label: DIRECTORY_SECTION_LABELS[c.section] }] : []));
}

export const pick = (value: Bilingual, locale: string): string => value[idiomaDe(locale)];
