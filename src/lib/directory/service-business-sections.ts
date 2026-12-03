// Owner decision 2026-12-03: under a service category (/servicios/plomeria) the businesses that offer that service appear in
// the SAME list as the professionals. Businesses carry no service tag, so the link is this small, reviewed map:
//  - direct: the category IS what the section lists (a barber shop, a vet, a workshop): the section's businesses qualify, with
//    or without the category word in their name.
//  - related: a business that sells or does the work but is not the same trade (a hardware store for plumbing): it qualifies
//    only when its own text names the service.
// Order is never by payment or sponsorship: it is the section search's own order (relevance, then proximity/rating).
export type CategoryBusinessLink = { section: string; direct: boolean };

const GROUP_LINKS: Record<string, CategoryBusinessLink[]> = {
  hogar: [{ section: "ferreterias", direct: false }],
  jardin: [{ section: "ferreterias", direct: false }],
  tecnologia: [{ section: "tiendas", direct: false }],
  belleza: [{ section: "belleza", direct: true }],
  automotriz: [{ section: "talleres", direct: true }],
  turismo: [{ section: "tours", direct: false }, { section: "hospedaje", direct: false }],
  educacion: [{ section: "educacion", direct: false }],
  salud: [{ section: "salud", direct: false }],
};

const CATEGORY_LINKS: Record<string, CategoryBusinessLink[]> = {
  veterinaria: [{ section: "veterinarias", direct: true }],
  peluqueria_canina: [{ section: "veterinarias", direct: true }],
  cuido_mascotas: [{ section: "veterinarias", direct: false }],
  entrenamiento_personal: [{ section: "gimnasios", direct: true }],
  entrenamiento_deportivo: [{ section: "gimnasios", direct: true }],
  odontologia: [{ section: "salud", direct: true }],
  ortodoncia: [{ section: "salud", direct: true }],
  pediatria: [{ section: "salud", direct: true }],
  optometria: [{ section: "salud", direct: true }],
  laboratorio_clinico: [{ section: "salud", direct: true }],
  psicologia: [{ section: "salud", direct: true }],
  fisioterapia: [{ section: "salud", direct: true }],
  lavado_vehiculos: [{ section: "lavacar", direct: true }],
  detailing: [{ section: "lavacar", direct: true }],
  mecanica_bicicletas: [{ section: "tiendas", direct: false }],
  grua: [{ section: "talleres", direct: false }],
  clases_manejo: [{ section: "educacion", direct: false }],
  alquiler_vehiculos: [{ section: "talleres", direct: false }],
};

/** Business sections linked to a service category, best link first; empty when the category has no businesses to mix. */
export function businessLinksForCategory(categoryId: string, groupId?: string | null): CategoryBusinessLink[] {
  return CATEGORY_LINKS[categoryId] ?? (groupId ? GROUP_LINKS[groupId] : undefined) ?? [];
}
