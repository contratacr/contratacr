// The names of Mi panel's sections, in one place: the panel itself and its loading skeleton title the same screen, so the
// header is right from the first paint (it needs the address only, never the account's data).
export const PANEL_TAB_LABELS: Record<string, { es: string; en: string }> = {
  pro_agenda:{es:"Citas",en:"Appointments"},
  pro_expenses:{es:"Gastos",en:"Expenses"},
  pro_billing:{es:"Cobros",en:"Invoices"},
  pro_payments:{es:"Pagos",en:"Payments"},
  pro_clients:{es:"Clientes",en:"Customers"},
  pro_quotes:{es:"Cotizaciones",en:"Quotes"},
  pro_inventory:{es:"Inventario",en:"Inventory"},
  pro_social:{es:"Difusión",en:"Promotion history"},
  pro: {es:"Mi negocio",en:"My business"},
  pro_tools: {es:"Mi negocio",en:"My business"},
  pro_company:{es:"Negocio",en:"Business"},
  pro_projects:{es:"Proyectos",en:"Projects"},
  pro_files:{es:"Archivos",en:"Files"},
  pro_tasks:{es:"Tareas",en:"Tasks"},
  pro_hours:{es:"Horas",en:"Timesheets"},
  pro_notifications:{es:"Avisos",en:"Notifications"},
  pro_leads:{es:"Solicitudes",en:"Leads"},
  pro_team:{es:"Equipo",en:"Team"},
  pro_editions:{es:"Edición",en:"Edition"},
  pro_estimates:{es:"Cotizaciones",en:"Quotes"},
  pro_reports:{es:"Estadísticas de mi negocio",en:"My business statistics"},
  statistics: { es: "Estadísticas de mi perfil", en: "My profile statistics" },
  quotes: { es: "Cotizaciones", en: "Quotes" },
  received_requests: { es: "Solicitudes de clientes", en: "Client requests" },
  sent_projects: { es: "Mis solicitudes", en: "My requests" },
  appointments: {es:"Mis citas",en:"My appointments"},
  applications: { es: "Mis postulaciones", en: "My applications" },
  connections: { es: "Volver a contratar", en: "Hire again" },
  photos: { es: "Casos de éxito", en: "Success stories" },
  services: { es: "Categorías y servicios", en: "Categories and services" },
  saved: { es: "Favoritos", en: "Favorites" },
  mis_reservas: { es: "Mis reservas", en: "My reservations" },
  soporte: { es: "Soporte", en: "Support" },
  profile: { es: "Mi perfil", en: "My profile" },
  publicaciones: { es: "Mis publicaciones", en: "My posts" },
  jobs: { es: "Empleos", en: "Jobs" },
  offers: { es: "Promociones", en: "Promotions" },
  completion: { es: "Complete su perfil", en: "Complete your profile" },
  guides: { es: "Guías", en: "Guides" },
  // El CV y la carta de presentación: para postularse a un empleo, con o sin ficha.
  cv: { es: "CV", en: "Resume" },
  carta: { es: "Carta de presentación", en: "Cover letter" },
  tools: { es: "Herramientas", en: "Tools" },
};

// Old addresses the panel still answers (mi-panel.tsx, `normalizedTab`).
const DIRECCIONES_VIEJAS: Record<string, string> = { pro_quotes: "quotes", verificacion: "profile", proposals: "received_requests" };

export type CabeceraDelPanel = { title: string; raiz: boolean };

/**
 * The phone header of Mi panel while the session or the account's record is still loading: the panel's name on its
 * home, arrow and section name on a section opened by its address. `traducir` reads `proPanel` (`null` when the key is
 * missing). `tituloDeNegocio`: the business sections' own title (pro-menu.ts), given by the panel, which already carries
 * that module; the route skeleton falls back to the section's plain name.
 */
export function cabeceraDelPanelEnEspera(
  params: { get: (key: string) => string | null },
  en: boolean,
  traducir: (key: string) => string | null,
  tabFijo?: string | null,
  tituloDeNegocio?: (tab: string) => string | null,
): CabeceraDelPanel {
  const inicio = { title: traducir("panelHeading") ?? "", raiz: true };
  const pedido = tabFijo !== undefined ? tabFijo : params.get("tab");
  if (!pedido || pedido === "home" || pedido === "guides" || pedido === "pro_social") return inicio;
  const tab = pedido === "cv" && params.get("doc") === "carta" ? "carta" : DIRECCIONES_VIEJAS[pedido] ?? pedido;
  const title = tituloDeNegocio?.(tab) ?? PANEL_TAB_LABELS[tab]?.[en ? "en" : "es"] ?? traducir(`tabs.${tab}`);
  return title ? { title, raiz: false } : inicio;
}
