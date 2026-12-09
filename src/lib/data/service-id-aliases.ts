/**
 * Duplicate service ids → the one live id (taxonomy study 2026-12-09, rollout step 5, owner OK).
 *
 * The catalogue grew from free suggestions, so one concept sometimes has two or more ids ("cafeteria" and "cafeterias",
 * "cctv" and "camaras_seguridad") plus historical hidden ids ("fontaneria" for "plomeria"). Ids are NEVER renamed or
 * deleted (AGENTS.md: they keep their professionals). Instead, each duplicate points here to the live id:
 *  - the duplicate is hidden from menus (migration 700_taxonomy_cleanup.sql for the ones that were still visible);
 *  - a search for the live id also finds professionals whose category, professions or services use a duplicate
 *    (serviceIdsFor, professionals.ts);
 *  - the duplicate's label is the live label (getCategoryLabel);
 *  - an old URL with the duplicate redirects in ONE hop to the live id's URL (rutaDeBusqueda and the middleware).
 * Only clear duplicates are here. Ambiguous or multi-service ids (audio, freelance, software, mantenimiento, trasporte,
 * servicios_profesionales…) and test ids are NOT aliased: they need context, not an automatic synonym. "servicio_gas"
 * (gas cylinders) and "instalacion_y_certificacion_de_red_de_gl" (GLP network installation) are different trades and stay
 * apart. No imports: the middleware uses this file.
 */
export const SERVICE_ID_ALIASES: Readonly<Record<string, string>> = Object.freeze({
  // Duplicated concepts that were both visible (hidden by migration 700).
  cafeteria: "cafeterias",
  farmacia: "farmacias",
  gasolinera: "gasolineras",
  cctv: "camaras_seguridad",
  sistemas_de_seguridad: "alarmas",
  control_plagas: "fumigacion",
  sublimacion_y_personalizacion: "sublimaciones",
  sistemas_de_riego: "riego_automatizado",
  preparacion_para_examenes_de_admision: "preparacion_universitaria",
  quiropodia: "podologia",
  // Hidden historical ids (already hidden in the database) with an unambiguous live id.
  maestro_de_obras: "maestro_obras",
  fontaneria: "plomeria",
  entrenador_personl: "entrenamiento_personal",
  pedicure: "unhas",
  manicura: "unhas",
  manicure_y_pedicure: "unhas",
  casa_de_empeno_compra_y_venta: "casa_de_empenos",
  empenos_compra_y_venta: "casa_de_empenos",
  cerca_electrica: "cercas_electricas",
  alarmas_contra_robo: "alarmas",
  control_de_accseso: "control_acceso",
  alquiler_vacacional: "airbnb",
  videografia: "produccion_video",
  matematicas: "tutorias",
  paa_examen_admision_ucr_itct_colegio_onl: "preparacion_universitaria",
  clases_paa_ucr_itcr: "preparacion_universitaria",
  tecnico_electricista: "electricidad",
  mecanica_en_general: "mecanica",
  mecanica_rapida_a_domicilio: "mecanica",
  servicios_legales: "legal",
  operario_en_techos: "techos",
  cerrajeria_a_domicilio_y_en_vehiculos: "cerrajeria",
  apertura_de_vehiculo_por_llaves_adentro: "cerrajeria",
  tecnico_linea_blanca: "reparacion_electrodomesticos",
  servicio_tecnico_refrigeracion_y_cocina: "refrigeracion",
  servicios_electromecanicos: "electromecanica",
  servicios_de_electromecanica: "electromecanica",
  sistemas_de_bombeo: "bombas_agua",
  mantenimiento_generadores: "reparacion_de_plantas_electricas",
  velas_artesanales: "velas",
  ventaneria_y_puertas_de_bano: "ventanas_puertas",
  audiolo: "audiologia",
  nutricion_y_estilo_de_vida: "nutricion",
  manipulacion_alimentos_carnet_digital: "capacitacion_en_manipulacion_de_alimento",
  inspeccion_de_casas_apartamentos_y_local: "inspeccion_de_propiedades",
  construccion_llave_en_mano: "construccion",
  transporte_de_personas_modalidad_taxi: "transporte_privado",
});

/** The live id of a service id (itself when it is not a duplicate). */
export function canonicalServiceId(id: string): string {
  return SERVICE_ID_ALIASES[id] ?? id;
}

const ALIASES_OF = new Map<string, string[]>();
for (const [dup, live] of Object.entries(SERVICE_ID_ALIASES)) ALIASES_OF.set(live, [...(ALIASES_OF.get(live) ?? []), dup]);

/** Every id a search for `id` must match: its live id first, then the duplicates that point to it. */
export function serviceIdsFor(id: string): string[] {
  const live = canonicalServiceId(id);
  return [live, ...(ALIASES_OF.get(live) ?? [])];
}
