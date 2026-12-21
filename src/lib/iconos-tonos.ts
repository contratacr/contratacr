// Los dos tonos del icono mejorado (dueño, 2026-12-16): «cielo» es el degradado vivo de «Ofrezco servicios» y «hielo» el
// pálido de «Busco servicios», las dos tarjetas de «¿Cómo quiere empezar?». Los degradados viven una sola vez en
// globals.css (--ccr-tono-cielo / --ccr-tono-hielo); este archivo solo decide QUÉ tono lleva cada cosa.
//
// Regla: el tono va por SIGNIFICADO y es ESTABLE. La misma sección, categoría o fila lleva el mismo tono en todas partes
// (portada, /servicios, menús, Mi panel), igual que su foto y su ícono.
//  · cielo: acciones principales, crear u ofrecer (nueva cotización, publicar una solicitud, Mi negocio, ofrecer
//    servicios) y los estados de éxito.
//  · hielo: explorar, información y ajustes (buscar, ayuda, avisos, cuenta) y lo que no está en el mapa.
//  · Grupos de pares (categorías, secciones, grupos de Herramientas): un mapa fijo por id que alterna en el orden en que
//    se muestran, para que no queden dos vecinos iguales donde se puede.
//  · Menús (teléfono, cuenta, «Explorar», «Yo») y filas de Mi panel NO usan este mapa: alternan por posición visible
//    (src/lib/tonos-de-menu.ts, dueño 2026-12-21), porque lo que ve cada persona cambia (admin, Mi negocio...).
// Sin imports: lo usan piezas de servidor y de cliente sin cargar los mapas de íconos.

export type TonoIcono = "cielo" | "hielo";

const C = "cielo" as const;
const H = "hielo" as const;

/** Grupos de servicios (lib/directory/group-tree.ts), alternando en el orden alfabético en que salen en /servicios, en el
 * menú «Categorías» y en el selector de servicios: una sola columna, así que nunca hay dos vecinos iguales. */
const GRUPOS: Record<string, TonoIcono> = {
  agricultura: C, // Agro
  moda_y_cuidado_personal: H, // Arreglos de ropa, calzado y joyas
  belleza: C,
  comer: H, // Comida y bebida
  restaurantes: H, // grupo de producción con el mismo rótulo que «Comida y bebida»
  comercios: C, // Compras
  construccion_ingenieria: H,
  cuidado: C, // Cuidado de personas
  dinero: H, // Dinero y seguros
  educacion: C,
  eventos: H,
  hogar: C,
  limpieza: H,
  creatividad: C, // Marketing, diseño y medios
  mascotas: H,
  salud: C,
  seguridad: H,
  profesional: C, // Servicios para negocios
  tecnologia: H,
  "servicios-publicos": C, // Trámites y gobierno
  turismo: H,
  automotriz: C, // Vehículos y transporte
  otros: H,
};

/** Secciones de lugares (el bloque «Negocios» de la portada es una cuadrícula de 2 columnas en el teléfono): el patrón
 * cielo/hielo va en damero sobre el orden de la lista. Belleza, Salud y Educación comparten id con su grupo de
 * servicios y por eso llevan el mismo tono que en /servicios. */
const SECCIONES: Record<string, TonoIcono> = {
  restaurantes: H, cafes: C,
  supermercados: C, pulperias: H,
  farmacias: H, ferreterias: C,
  gasolineras: C, talleres: H,
  hospedaje: H, tours: C,
  belleza: C, gimnasios: H,
  veterinarias: H, salud: C,
  bancos: C, parqueos: H,
  lavacar: H, atracciones: C,
  tiendas: C, tramites: H,
  educacion: C, transporte: H,
};

/** Herramientas y Mi negocio: grupos, herramientas (claves de lib/pro/tools-catalog.ts y hub-sections.ts) y la fila
 * «Mi negocio». Las cotizaciones y Mi negocio son crear/ofrecer: siempre cielo. */
const HERRAMIENTAS: Record<string, TonoIcono> = {
  "grupo:sales": C, "grupo:work": H, "grupo:money": C, "grupo:company": H, "grupo:free": C, "grupo:directory": H,
  // Gratis (Herramientas, raíz): Cotizaciones · Crear currículum · Crear carta · Mi negocio.
  "quotes-free": C, cv: H, letter: C, "mi-negocio": C,
  // Clientes y ventas
  leads: H, customers: C, agenda: H, quotes: C,
  // Proyectos y trabajo
  projects: C, tasks: H, hours: C, assistant: H, preparation: C,
  // Finanzas
  payments: H, billing: C, expenses: H, statistics: C,
  // Ajustes del negocio
  company: C, team: H, suppliers: C, files: H, catalog: C, services: H, editions: C,
};

/** Filas de «Mi panel» (pestañas de dashboard/profesional/mi-panel.tsx), alternando dentro de cada bloque en el orden de
 * PANEL_GROUPS. Ayuda, avisos y cuenta son hielo; publicar, Mi negocio y cotizar, cielo. Las que son la misma cosa que
 * una herramienta llevan su tono (pro_clients = customers, carta = letter...). */
const PANEL: Record<string, TonoIcono> = {
  // Lo que uno publica y atiende
  sent_projects: C, appointments: H, jobs: H, offers: C, publicaciones: C,
  pro_agenda: H, pro_clients: C, pro_inventory: H, pro_billing: C, pro_expenses: H,
  // Herramientas y Mi negocio
  tools: H, pro_tools: C, pro: C,
  // La ficha
  photos: C, services: H, statistics: C, profile: H, completion: C,
  // Guardado
  saved: H, mis_reservas: C,
  // Ayuda, avisos y cuenta
  soporte: H, guides: H, cuenta: H, notifications: H, chat: H, connections: H, verificacion: H,
  // Lo mismo que en Herramientas
  quotes: C, pro_quotes: C, cv: H, carta: C, pro_payments: H, pro_company: C, pro_projects: C, pro_files: H, pro_tasks: H, pro_hours: C,
  home: H, applications: H, pro_social: H,
};

/** Acciones y pantallas sueltas por significado (menús, «Yo», hojas). */
const ACCIONES: Record<string, TonoIcono> = {
  // Menú «Explorar» de la computadora y hoja «Más» del teléfono, en ese orden: Categorías · Empleos · Promociones ·
  // Solicitudes · Mensajes / Herramientas.
  categorias: H, profesionales: H, empleos: C, promociones: H, solicitudes: C, herramientas: H,
  publicar: C, "mi-panel": C, "nueva-cotizacion": C, ofrecer: C, exito: C, "mi-negocio": C, crear: C,
  buscar: H, ayuda: H, soporte: H, notificaciones: H, cuenta: H, ajustes: H, perfil: H, guardados: H, mensajes: H,
  admin: H, descargar: H, informacion: H, vacio: H,
};

export const TONOS = { grupo: GRUPOS, seccion: SECCIONES, herramienta: HERRAMIENTAS, panel: PANEL, accion: ACCIONES } as const;
export type DominioTono = keyof typeof TONOS;

/** Tono fijo de un id en su dominio; lo que no está en el mapa es hielo. Una variante de sección («cafes:bares») usa el
 * tono de su sección. */
export function tonoDe(dominio: DominioTono, id: string | null | undefined, porDefecto: TonoIcono = "hielo"): TonoIcono {
  if (!id) return porDefecto;
  const mapa: Record<string, TonoIcono> = TONOS[dominio];
  return mapa[id] ?? mapa[id.split(":")[0]] ?? porDefecto;
}

/** Clase de la caja con su tono: la base `.ccr-caja-icono` (hielo) y el modificador `.ccr-tono-cielo`. */
export function claseTono(tono: TonoIcono = "hielo"): string {
  return tono === "cielo" ? "ccr-caja-icono ccr-tono-cielo" : "ccr-caja-icono";
}
