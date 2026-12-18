import { SELF_PROFILE_EVENT_TYPES } from "@/lib/analytics/self-interaction";
import { contactSegment, isContactClick, summarizeContacts, type ContactEvent, type ContactBreakdown } from "@/lib/analytics/contact-segments";
import { createHash } from "node:crypto";
import { readAllAdminRows } from "@/lib/admin/read-all-rows";
import { createAdminClient } from "@/lib/supabase/admin";
import { getProvinceById } from "@/lib/data/cr-geography";
import { getCategoryLabel } from "@/lib/data/categories";

// ── Comprehensive admin analytics ("Analítica"). Real aggregation across users,
// professionals, marketplace activity, interactions and support.
// Best-effort per section (try/catch) so a missing table/column never 500s.

/**
 * La página de entrada, con la dirección que tiene HOY. Se guardó tal cual
 * entró cada persona, así que la misma página aparecía repetida con nombres
 * viejos: /es y /, /es/registro/profesional y /registro/profesional, /es/buscar
 * y /profesionales. El español dejó de llevar /es (28-sep-2026), la búsqueda
 * pasó de /buscar a /profesionales (29-sep-2026) y Ofertas se llama
 * Promociones. Sin la consulta (?…) ni el ancla (#…).
 */
function paginaDeEntradaActual(ruta: string): string {
  let limpia = ruta.split(/[?#]/)[0] || "/";
  limpia = limpia.replace(/^\/es(?=\/|$)/i, "") || "/";
  limpia = limpia.replace(/^(\/en)?\/buscar(?=\/|$)/i, "$1/profesionales");
  limpia = limpia.replace(/^(\/en)?\/ofertas(?=\/|$)/i, "$1/promociones");
  return limpia.length > 1 ? limpia.replace(/\/$/, "") : limpia;
}

export type RuntimeAnalyticsRow = {
  runtime: string; sessions: number; visitors: number; users: number;
  accesses: number; screens: number; first_uses: number; registrations: number;
  recent_accounts: { id: string; full_name: string | null; last_seen: string; sessions: number }[];
  actions: Record<string, number>; top_screens: { path: string; tab: string | null; views: number }[];
};
export type RuntimeAnalytics = { since: string | null; days: number; rows: RuntimeAnalyticsRow[] };
export type Count = { label: string; value: number };
type RegPoint = { date: string; pros: number; clients: number };
type ActPoint = { date: string; proyectos: number };
type InteractionPoint = { date: string; total: number };
type ProfessionalInteraction = {
  professionalId: string;
  slug: string;
  professionalName: string;
  total: number;
  profileViews: number;
  whatsappClicks: number;
  phoneClicks: number;
  availabilityActions: number;
  favorites: number;
  serviceRequestsCreated: number;
  proposalsSent: number;
  proposalsAccepted: number;
  reviewsReceived: number;
  uniqueVisitors: number;
};

export type WeekCompare = { now: number; prev: number };
type DemandRow = { id: string; label: string; demand: number; searches: number; projects: number; supply: number; gap: boolean };
type EmptySearch = { label: string; count: number };
type SearchQuality = {
  total: number;
  empty: number;
  /** What people typed (or the place they filtered by) and found nobody. */
  topEmpty: EmptySearch[];
};
type AdminInsights = {
  week: { pros: WeekCompare; clients: WeekCompare; searches: WeekCompare; requests: WeekCompare; contacts: WeekCompare; quotes: WeekCompare; projectLeads: WeekCompare };
  funnel: { searches: number; profileViews: number; contactAttempts: number; contacts: number; requests: number; projectLeads: number };
  followups: { asked: number; hired: number; notHired: number; pending: number };
  /** When contact_gate_shown started being recorded — before it, attempts are undercounted. */
  gateSince: string | null;
  demand: DemandRow[];
  searchQuality: SearchQuality;
  platform: { web: number; native: number };
  tracking: { since: string | null; events14d: number };
};

type AcquisitionRow = { key: string; label: string; pros: number; clients: number; pros30: number; clients30: number };
type AcquisitionCampaign = { label: string; source: string; pros: number; clients: number };
export type AdminAcquisition = {
  // Registrations that carry an origin vs. those created before tracking existed.
  tracked: number;
  untracked: number;
  tracked30: number;
  untracked30: number;
  since: string | null;
  rows: AcquisitionRow[];
  campaigns: AcquisitionCampaign[];
  /** Por qué PÁGINA entraron. Es lo que dice si las páginas por oficio traen
   *  gente o si todo llega por la portada. */
  landings: Count[];
  /** De qué SITIO venían. Google, Facebook, Instagram, ChatGPT… */
  referrers: Count[];
};
export type AdminReports = {
  reportingPeriod?: "week" | "all";
  analyticsAvailable?: boolean;
  insights: AdminInsights;
  runtimeUsage: RuntimeAnalytics | null;
  contactBreakdown: { last7: ContactBreakdown; last30: ContactBreakdown; declaredHires7: number | null; declaredHires30: number | null; allTime?: ContactBreakdown; declaredHiresAll?: number | null } | null;
  acquisition: AdminAcquisition;
  users: { total: number; clients: number; pros: number; verifiedPros: number; activeClients: number; reg30: RegPoint[] };
  pros: { total: number; verified: number; pending: number; unverified: number; rejected: number; byCategory: Count[]; byProvince: Count[]; traveling: number; fixed: number; withServices: number; withoutServices: number };
  activity: { proyectosTotal: number; proyectosByStatus: Count[]; topCategories: Count[]; series30: ActPoint[] };
  support: { total: number; byStatus: Count[]; series30: { date: string; tickets: number }[] };
  interactions: { total: number; uniqueVisitors: number; byType: Count[]; series30: InteractionPoint[]; professionals: ProfessionalInteraction[] };
};

const DAY = 86400000;
function dayKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function lastNDays(n: number, now: number): string[] {
  const t0 = new Date(now); t0.setHours(0, 0, 0, 0);
  return Array.from({ length: n }, (_, i) => dayKey(new Date(t0.getTime() - (n - 1 - i) * DAY)));
}
function bucketByDay(times: string[], days: string[]): Record<string, number> {
  const set = new Set(days);
  const out: Record<string, number> = Object.fromEntries(days.map((d) => [d, 0]));
  for (const t of times) { const k = (t || "").slice(0, 10); if (set.has(k)) out[k] += 1; }
  return out;
}
function tally(values: (string | null | undefined)[], labels: Record<string, string>): Count[] {
  const m = new Map<string, number>();
  for (const v of values) { const k = v ?? "—"; m.set(k, (m.get(k) ?? 0) + 1); }
  return [...m.entries()].sort((a, b) => b[1] - a[1]).map(([k, value]) => ({ label: labels[k] ?? k, value }));
}

// Plain-language name for an origin. utm_source is free text chosen when the ad
// link is built, so the common spellings are folded together; a paid medium
// (utm_medium=paid|cpc|ads, or a click id) reads as "Anuncios en …".
// UNA FUENTE, UN NOMBRE. Los enlaces etiquetados a mano y los dominios que
// manda el navegador llegan con muchas formas para el mismo sitio: «ig» e
// «instagram», cuatro dominios de Facebook, la app de Google en Android… y en
// el panel salían como filas distintas. Todo pasa por aquí antes de contarse.
const SOURCE_ALIASES: Record<string, string> = {
  ig: "instagram", fb: "facebook", "chatgpt.com": "chatgpt", openai: "chatgpt", tt: "tiktok", wa: "whatsapp",
};
const SOURCE_NAMES: Record<string, string> = {
  meta: "Meta (Facebook e Instagram)", instagram: "Instagram", facebook: "Facebook",
  tiktok: "TikTok", google: "Google", whatsapp: "WhatsApp", chatgpt: "ChatGPT", direct: "Directo", other: "Otros sitios",
};
const MEDIUM_NAMES: Record<string, string> = {
  outreach: "invitación directa", email: "correo", qr: "código QR",
};
const PAID_MEDIUMS = new Set(["paid", "cpc", "ads", "ad", "paid_social", "paidsocial", "ppc"]);
function fuenteCanonica(source: string): string {
  const s = source.trim().toLowerCase();
  return SOURCE_ALIASES[s] ?? s;
}
function acquisitionLabel(rawSource: string, medium: string | null): { key: string; label: string } {
  const source = fuenteCanonica(rawSource);
  const src = SOURCE_NAMES[source] ?? source;
  const paid = !!medium && PAID_MEDIUMS.has(medium);
  if (source === "direct") return { key: "direct", label: "Directo (escribieron la dirección o sin enlace de origen)" };
  if (source === "other") return { key: "other", label: "Otros sitios" };
  if (paid) return { key: `${source}:paid`, label: `Anuncios en ${src}` };
  if (medium === "organic" || medium === "social" || medium === "referral" || !medium) return { key: `${source}:organic`, label: `${src} (sin pagar)` };
  return { key: `${source}:${medium}`, label: `${src} (${MEDIUM_NAMES[medium] ?? medium})` };
}

// El sitio que los mandó, por su nombre: m./l./lm.facebook.com son Facebook,
// la búsqueda de la app de Google en Android es Google.
function sitioDeOrigen(host: string): string {
  const h = host.trim().toLowerCase().replace(/^www\./, "");
  if (/(^|\.)facebook\.com$|^fb\.(com|me)$/.test(h)) return "Facebook";
  if (/(^|\.)instagram\.com$/.test(h)) return "Instagram";
  if (/(^|\.)google\.[a-z.]+$|googlequicksearchbox$/.test(h)) return "Google";
  if (/(^|\.)tiktok\.com$/.test(h)) return "TikTok";
  if (/(^|\.)(whatsapp\.com|wa\.me)$/.test(h)) return "WhatsApp";
  if (/(^|\.)(chatgpt\.com|openai\.com)$/.test(h)) return "ChatGPT";
  if (/(^|\.)bing\.com$/.test(h)) return "Bing";
  if (/(^|\.)(t\.co|x\.com|twitter\.com)$/.test(h)) return "X (Twitter)";
  if (/(^|\.)contratacr\.com$/.test(h)) return "ContrataCR (otra página del sitio)";
  return h;
}

// La primera página, por su nombre y no por su ruta.
function nombreDePagina(ruta: string): string {
  const sinIdioma = ruta.replace(/^\/en(?=\/|$)/, "") || "/";
  const ingles = sinIdioma !== ruta ? " (inglés)" : "";
  const fijas: Record<string, string> = {
    "/": "Portada", "/registro/profesional": "Registro de profesional", "/registro/cliente": "Registro de cliente",
    "/registro": "Registro", "/login": "Iniciar sesión", "/profesionales": "Búsqueda de profesionales",
    "/servicios": "Lista de servicios", "/onboarding": "Bienvenida", "/promociones": "Promociones",
    "/empleos": "Empleos", "/solicitudes": "Solicitudes", "/publicar-solicitud": "Publicar solicitud", "/cotizar": "Hacer cotización",
    "/ayuda": "Ayuda", "/como-funciona": "Cómo funciona", "/mejorar-mi-perfil": "Mejorar mi perfil",
  };
  if (fijas[sinIdioma]) return fijas[sinIdioma] + ingles;
  if (/^\/dashboard(\/|$)/.test(sinIdioma)) return "Panel" + ingles;
  if (/^\/servicios\/[^/]+/.test(sinIdioma)) return `Página de servicio: ${sinIdioma.split("/")[2]}` + ingles;
  if (/^\/profesionales\/[^/]+-[a-z0-9]{8}$/.test(sinIdioma)) return "Perfil de un profesional" + ingles;
  if (/^\/profesionales\/[^/]+/.test(sinIdioma)) return `Búsqueda: ${sinIdioma.split("/").slice(2).join(" › ")}` + ingles;
  if (/^\/(promociones|empleos|solicitudes|proyectos)\/[^/]+/.test(sinIdioma)) return `Ficha de ${({ solicitudes: "solicitud", proyectos: "solicitud" } as Record<string, string>)[sinIdioma.split("/")[1]] ?? sinIdioma.split("/")[1].replace(/s$/, "")}` + ingles;
  return ruta;
}

export async function getAdminReports(locale = "es", period: "week" | "all" = "week"): Promise<AdminReports> {
  const admin = createAdminClient();
  const now = Date.now();
  const days30 = lastNDays(30, now);

  const allTime = period === "all";
  const empty: AdminReports = {
    reportingPeriod: period,
    analyticsAvailable: false,
    runtimeUsage: null,
    contactBreakdown: null,
    insights: {
      week: { pros: { now: 0, prev: 0 }, clients: { now: 0, prev: 0 }, searches: { now: 0, prev: 0 }, requests: { now: 0, prev: 0 }, contacts: { now: 0, prev: 0 }, quotes: { now: 0, prev: 0 }, projectLeads: { now: 0, prev: 0 } },
      funnel: { searches: 0, profileViews: 0, contactAttempts: 0, contacts: 0, requests: 0, projectLeads: 0 },
      followups: { asked: 0, hired: 0, notHired: 0, pending: 0 },
      gateSince: null,
      demand: [],
      searchQuality: { total: 0, empty: 0, topEmpty: [] },
      platform: { web: 0, native: 0 },
      tracking: { since: null, events14d: 0 },
    },
    acquisition: { tracked: 0, untracked: 0, tracked30: 0, untracked30: 0, since: null, rows: [], campaigns: [], landings: [], referrers: [] },
    users: { total: 0, clients: 0, pros: 0, verifiedPros: 0, activeClients: 0, reg30: days30.map((d) => ({ date: d, pros: 0, clients: 0 })) },
    pros: { total: 0, verified: 0, pending: 0, unverified: 0, rejected: 0, byCategory: [], byProvince: [], traveling: 0, fixed: 0, withServices: 0, withoutServices: 0 },
    activity: { proyectosTotal: 0, proyectosByStatus: [], topCategories: [], series30: days30.map((d) => ({ date: d, proyectos: 0 })) },
    support: { total: 0, byStatus: [], series30: days30.map((d) => ({ date: d, tickets: 0 })) },
    interactions: { total: 0, uniqueVisitors: 0, byType: [], series30: days30.map((d) => ({ date: d, total: 0 })), professionals: [] },
  };

  // Raw timestamps and counts shared with the plain-language insights below.
  let proCreated: string[] = [];
  let clientCreated: string[] = [];
  let supplyByCategory = new Map<string, number>();
  // Solo proyectos: el KPI y el embudo ya no mezclan citas retiradas.
  let projectCreated: string[] = [];
  let adminProfileIds = new Set<string>();
  let identitiesAvailable = false;
  let professionalOwners = new Map<string, string>();
  let projectRowsForDemand: Array<{ created_at: string; category_id: string | null }> = [];

  // Todas las consultas son independientes entre sí: se lanzan juntas aquí
  // y cada bloque espera la suya. Antes iban en fila (6 viajes seguidos a la
  // base) y Analítica tardaba ~2 s en abrir. Un fallo de red se convierte en
  // `{ data: null, error }`, igual que un error de Supabase, para que ningún
  // rechazo quede sin manejar mientras otro bloque espera.
  const iniciar = <T,>(consulta: PromiseLike<T>) =>
    Promise.resolve(consulta).catch((error: unknown) => ({ data: null, error }) as unknown as T);
  const since30 = new Date(now - 30 * DAY).toISOString();
  const sinceInteractions = new Date(now - 29 * DAY);
  sinceInteractions.setHours(0, 0, 0, 0);
  const baseQ = iniciar(Promise.all([
    readAllAdminRows((from, to) => admin.from("profiles").select("id, role, created_at").order("id").range(from, to)),
    readAllAdminRows((from, to) => admin.from("professionals").select("id, profile_id, created_at, verification_status, category_id, provincia_id, professions, service_type, services").order("id").range(from, to)),
  ]));
  const acqQ = iniciar(readAllAdminRows((from, to) => admin
    .from("profiles")
    .select("id, role, created_at, acquisition_source, acquisition_medium, acquisition_campaign, acquisition_captured_at, acquisition_landing_path, acquisition_referrer_host").neq("role", "admin").order("id").range(from, to)));
  const projectsQ = iniciar(readAllAdminRows((from, to) => admin.from("projects").select("id, status, created_at, category_id, client_id").order("id").range(from, to)));
  const ticketsQ = iniciar(readAllAdminRows((from, to) => admin.from("support_tickets").select("status, created_at").order("id").range(from, to)));
  const insightsQ = iniciar(Promise.all([
    readAllAdminRows((from, to) => {
      const query = admin.from("interaction_events").select("event_type, source, created_at, category_id, metadata, professional_id, viewer_user_id, visitor_hash");
      return (allTime ? query : query.gte("created_at", since30)).order("id").range(from, to);
    }),
    admin.from("interaction_events").select("created_at").order("created_at", { ascending: true }).limit(1),
  ]));
  const hiresQ = iniciar(readAllAdminRows((from, to) => {
    const query = admin.from("growth_conversion_events").select("created_at, actor_hash").eq("is_baseline", false).eq("action", "service_hire_confirmed");
    return (allTime ? query : query.gte("created_at", since30)).order("event_id").range(from, to);
  }));
  const runtimeQ = iniciar(admin.rpc("get_admin_runtime_analytics", { p_days: allTime ? 0 : 7 }));
  const interactionsQ = iniciar(admin.rpc("get_admin_interaction_analytics", { p_since: sinceInteractions.toISOString() }));

  try {
    const { data, error } = await runtimeQ;
    if (!error && data && Array.isArray(data.rows)) empty.runtimeUsage = data as RuntimeAnalytics;
  } catch (error) { console.error("[reports] runtime usage", error); }

  // ── Users + professionals + clients ──
  try {
    const [{ data: profiles, error: profileError }, { data: pros, error: proError }] = await baseQ;
    if (profileError || proError) throw new Error("No se pudo verificar la exclusión de cuentas");
    identitiesAvailable = true;
    const allProfiles = (profiles ?? []).filter((profile) => profile.role !== "admin");
    adminProfileIds = new Set((profiles ?? []).filter((profile) => profile.role === "admin").map((profile) => profile.id));
    const proRows = (pros ?? []).filter((professional) => !adminProfileIds.has(professional.profile_id));
    professionalOwners = new Map((pros ?? []).map(p => [p.id, p.profile_id]));
    const professionalProfileIds = new Set(proRows.map((professional) => professional.profile_id).filter(Boolean));
    const clients = allProfiles.filter((profile) => profile.role === "client" && !professionalProfileIds.has(profile.id));

    empty.users.total = allProfiles.length;
    empty.users.clients = clients.length;
    empty.users.pros = proRows.length;
    empty.users.verifiedPros = proRows.filter((p) => p.verification_status === "verified").length;

    proCreated = proRows.map((p) => p.created_at as string);
    clientCreated = clients.map((c) => c.created_at as string);
    const proReg = bucketByDay(proRows.map((p) => p.created_at as string), days30);
    const cliReg = bucketByDay(clients.map((c) => c.created_at as string), days30);
    empty.users.reg30 = days30.map((d) => ({ date: d, pros: proReg[d], clients: cliReg[d] }));

    // Professionals breakdowns
    empty.pros.total = proRows.length;
    empty.pros.verified = proRows.filter((p) => p.verification_status === "verified").length;
    empty.pros.pending = proRows.filter((p) => p.verification_status === "pending" || p.verification_status === "under_appeal").length;
    empty.pros.rejected = proRows.filter((p) => p.verification_status === "rejected").length;
    empty.pros.unverified = proRows.length - empty.pros.verified - empty.pros.pending - empty.pros.rejected;
    empty.pros.traveling = proRows.filter((p) => String(p.service_type ?? "").includes("mobile")).length;
    empty.pros.fixed = proRows.length - empty.pros.traveling;
    empty.pros.withServices = proRows.filter((p) => Array.isArray(p.services) && p.services.length > 0).length;
    empty.pros.withoutServices = proRows.length - empty.pros.withServices;

    const catCounts = new Map<string, number>();
    for (const p of proRows) {
      const ids = new Set<string>();
      if (p.category_id) ids.add(p.category_id as string);
      for (const c of (p.professions as string[] | null) ?? []) if (c) ids.add(c);
      for (const id of ids) catCounts.set(id, (catCounts.get(id) ?? 0) + 1);
    }
    supplyByCategory = catCounts;
    empty.pros.byCategory = [...catCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([id, value]) => ({ label: getCategoryLabel(id, locale), value }));
    const provCounts = new Map<string, number>();
    for (const p of proRows) if (p.provincia_id) provCounts.set(p.provincia_id as string, (provCounts.get(p.provincia_id as string) ?? 0) + 1);
    empty.pros.byProvince = [...provCounts.entries()].sort((a, b) => b[1] - a[1]).map(([id, value]) => ({ label: getProvinceById(id)?.name ?? id, value }));

    // Where registrations come from (migration 177). Separate query so an older
    // schema only empties this section.
    try {
      const { data: acq, error: acqError } = await acqQ;
      if (acqError) throw acqError;
      const cut30 = now - 30 * DAY;
      const rows = new Map<string, AcquisitionRow>();
      const campaigns = new Map<string, AcquisitionCampaign>();
      const landings = new Map<string, number>();
      const referrers = new Map<string, number>();
      let since: string | null = null;
      for (const profile of acq ?? []) {
        const isPro = professionalProfileIds.has(profile.id);
        const isClient = profile.role === "client" && !isPro;
        if (!isPro && !isClient) continue;
        const recent = new Date(profile.created_at as string).getTime() >= cut30;
        const landing = (profile.acquisition_landing_path as string | null) ?? null;
        if (landing) {
          const pagina = nombreDePagina(paginaDeEntradaActual(landing));
          landings.set(pagina, (landings.get(pagina) ?? 0) + 1);
        }
        const referrer = (profile.acquisition_referrer_host as string | null) ?? null;
        if (referrer) {
          const sitio = sitioDeOrigen(referrer);
          referrers.set(sitio, (referrers.get(sitio) ?? 0) + 1);
        }
        const source = (profile.acquisition_source as string | null) ?? null;
        if (!source) {
          empty.acquisition.untracked += 1;
          if (recent) empty.acquisition.untracked30 += 1;
          continue;
        }
        empty.acquisition.tracked += 1;
        if (recent) empty.acquisition.tracked30 += 1;
        const captured = (profile.acquisition_captured_at as string | null) ?? (profile.created_at as string);
        if (!since || captured < since) since = captured;
        const { key, label } = acquisitionLabel(source, (profile.acquisition_medium as string | null) ?? null);
        const row = rows.get(key) ?? { key, label, pros: 0, clients: 0, pros30: 0, clients30: 0 };
        if (isPro) { row.pros += 1; if (recent) row.pros30 += 1; } else { row.clients += 1; if (recent) row.clients30 += 1; }
        rows.set(key, row);
        const campaign = (profile.acquisition_campaign as string | null) ?? null;
        if (campaign) {
          const fuente = fuenteCanonica(source);
          const ck = `${fuente}|${campaign}`;
          const c = campaigns.get(ck) ?? { label: campaign, source: SOURCE_NAMES[fuente] ?? fuente, pros: 0, clients: 0 };
          if (isPro) c.pros += 1; else c.clients += 1;
          campaigns.set(ck, c);
        }
      }
      empty.acquisition.since = since;
      empty.acquisition.rows = [...rows.values()].sort((a, b) => (b.pros + b.clients) - (a.pros + a.clients));
      empty.acquisition.campaigns = [...campaigns.values()].sort((a, b) => (b.pros + b.clients) - (a.pros + a.clients));
      const aLista = (m: Map<string, number>) => [...m.entries()]
        .map(([label, value]) => ({ label, value }))
        .sort((x, y) => y.value - x.value)
        .slice(0, 12);
      empty.acquisition.landings = aLista(landings);
      empty.acquisition.referrers = aLista(referrers);
    } catch { /* columns missing until migration 177 runs */ }
  } catch (e) { console.error("[reports] users/pros", e); }

  // ── Clientes activos + actividad del marketplace ──
  // Ya no se consulta `bookings`: las citas salieron del producto, y este
  // bloque cargaba la tabla ENTERA en cada visita a Analítica para calcular
  // unos campos que ningún componente pintaba. «Cliente activo» era «cliente
  // con al menos una cita», o sea cero; ahora es quien publicó un proyecto.
  try {
    const { data: projects } = await projectsQ;
    const pRows = (projects ?? []).filter((project) => !adminProfileIds.has(project.client_id));

    empty.users.activeClients = new Set(pRows.map((p) => p.client_id).filter(Boolean)).size;
    projectCreated = pRows.map((p) => p.created_at as string);
    projectRowsForDemand = pRows.map((p) => ({ created_at: p.created_at as string, category_id: (p.category_id as string | null) ?? null }));

    empty.activity.proyectosTotal = pRows.length;
    const pStatusLabels: Record<string, string> = { open: "Abierto", in_progress: "En curso", awaiting_confirmation: "Por confirmar", completed: "Completado", cancelled: "Cancelado" };
    empty.activity.proyectosByStatus = tally(pRows.map((p) => p.status as string), pStatusLabels);

    const catCounts = new Map<string, number>();
    for (const p of pRows) if (p.category_id) catCounts.set(p.category_id as string, (catCounts.get(p.category_id as string) ?? 0) + 1);
    empty.activity.topCategories = [...catCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([id, value]) => ({ label: getCategoryLabel(id, locale), value }));

    const pBucket = bucketByDay(pRows.map((p) => p.created_at as string), days30);
    empty.activity.series30 = days30.map((d) => ({ date: d, proyectos: pBucket[d] }));
  } catch (e) { console.error("[reports] activity", e); }

  // ── Support tickets ──
  try {
    const { data: tickets } = await ticketsQ;
    const tRows = tickets ?? [];
    empty.support.total = tRows.length;
    empty.support.byStatus = tally(tRows.map((t) => t.status as string), { open: "Pendiente", in_progress: "En proceso", resolved: "Resuelto" });
    const tBucket = bucketByDay(tRows.map((t) => t.created_at as string), days30);
    empty.support.series30 = days30.map((d) => ({ date: d, tickets: tBucket[d] }));
  } catch (e) { console.error("[reports] support", e); }

  // ── Plain-language insights: this week vs the previous one, the funnel,
  // demand vs supply per service and web vs app. Interaction rows of the last
  // 30 days are read once; weekly comparisons reuse the same rows.
  try {
    const [{ data: recent, error: eventError }, { data: oldest }] = await insightsQ;
    if (eventError) throw eventError;
    if (!identitiesAvailable) throw new Error("No se pudo verificar la exclusión de cuentas");
    const events = ((recent ?? []) as Array<ContactEvent & { category_id: string | null }>).filter(e => !adminProfileIds.has(e.viewer_user_id ?? "") && (!e.viewer_user_id || !SELF_PROFILE_EVENT_TYPES.has(e.event_type) || professionalOwners.get(e.professional_id ?? "") !== e.viewer_user_id));
    const demandEvents = events;
    const t7 = now - 7 * DAY;
    const inLast7 = (t: string) => new Date(t).getTime() >= t7 && new Date(t).getTime() <= now;
    const inPrev7 = (t: string) => { const v = new Date(t).getTime(); return v < t7 && v >= now - 14 * DAY; };
    const inPeriod = (t: string) => allTime ? new Date(t).getTime() <= now : inLast7(t);
    const countWeek = (times: string[]): WeekCompare => ({ now: times.filter(inPeriod).length, prev: allTime ? 0 : times.filter(inPrev7).length });
    const eventTimes = (types: string[]) => events.filter((e) => types.includes(e.event_type)).map((e) => e.created_at);
    // CONTACTO es lo que abre una conversación con el profesional: WhatsApp,
    // llamada o correo. Antes estaban aquí `service_request_started` —un clic
    // que solo ABRE la página de reservar, de las citas retiradas— y
    // `external_link_click`, que incluye los clics a Instagram y Facebook del
    // profesional: el KPI y el embudo contaban como contacto lo que no lo es.
    // Mensajes enviados se cuentan aparte: cada mensaje no es un contacto nuevo.
    const serviceEvents = events.filter(e => contactSegment(e) === "services");
    const contactTimes = serviceEvents.filter(isContactClick).map(e => e.created_at);
    const gateEvents = serviceEvents.filter((e) => e.event_type === "contact_gate_shown");
    const last30 = events.filter(e => new Date(e.created_at).getTime() >= now - 30 * DAY && new Date(e.created_at).getTime() <= now);
    const { data: hires, error: hireError } = await hiresQ;
    const excludedHashes = new Set([...adminProfileIds].map(id => createHash("sha256").update(id).digest("hex")));
    const declared = (hires ?? []).filter(h => !excludedHashes.has(h.actor_hash));
    empty.contactBreakdown = { last7: summarizeContacts(events.filter(e => inLast7(e.created_at))), last30: summarizeContacts(last30), declaredHires7: hireError ? null : declared.filter(h => inLast7(h.created_at)).length, declaredHires30: hireError ? null : declared.filter(h => new Date(h.created_at).getTime() >= now - 30 * DAY).length, ...(allTime ? { allTime: summarizeContacts(events), declaredHiresAll: hireError ? null : declared.length } : {}) };

    empty.insights.week = {
      pros: countWeek(proCreated),
      clients: countWeek(clientCreated),
      searches: countWeek(eventTimes(["search_performed"])),
      // Proyectos publicados, no «citas y proyectos»: las citas salieron del
      // producto y el KPI mezclaba dos cosas, una de ellas siempre en cero.
      requests: countWeek(projectCreated),
      contacts: countWeek(contactTimes),
      quotes: countWeek(eventTimes(["quote_created"])),
      // Cuántos profesionales le escribieron a un proyecto del tablero: la
      // única medida de si publicar sirve para algo.
      projectLeads: countWeek(eventTimes(["project_lead_whatsapp"])),
    };
    empty.insights.funnel = {
      searches: eventTimes(["search_performed"]).filter(inPeriod).length,
      profileViews: serviceEvents.filter(e => e.event_type === "profile_view" && inPeriod(e.created_at)).length,
      contactAttempts: [...contactTimes, ...gateEvents.map(e => e.created_at)].filter(inPeriod).length,
      contacts: contactTimes.filter(inPeriod).length,
      requests: projectCreated.filter(inPeriod).length,
      projectLeads: eventTimes(["project_lead_whatsapp"]).filter(inPeriod).length,
    };
    try {
      const { data: followupData } = await readAllAdminRows((from, to) => admin.from("whatsapp_contact_followups").select("status, created_at").order("id").range(from, to));
      const followupRows = (followupData ?? []) as { status: string | null; created_at: string }[];
      const inRange = followupRows.filter(r => inPeriod(r.created_at));
      empty.insights.followups = {
        asked: inRange.length,
        hired: inRange.filter(r => r.status === "hired").length,
        notHired: inRange.filter(r => r.status === "not_hired").length,
        pending: inRange.filter(r => r.status === "contacted" || r.status === "hire_intent").length,
      };
    } catch { /* la tabla de seguimiento es opcional para el resumen */ }
    empty.insights.gateSince = gateEvents.length > 0
      ? gateEvents.map((e) => e.created_at).sort()[0]
      : null;

    // A search that returns nobody is the clearest reason a visitor leaves: the
    // event carries `results`, so empty searches and what they asked for are
    // countable. This is what tells the owner which professionals to recruit.
    const searchRows = events.filter((e) => e.event_type === "search_performed" && inPeriod(e.created_at));
    const emptyLabels = new Map<string, number>();
    let emptyCount = 0;
    for (const row of searchRows) {
      const meta = (row.metadata ?? {}) as Record<string, unknown>;
      const results = Number(meta.results);
      if (!Number.isFinite(results) || results > 0) continue;
      emptyCount += 1;
      const typed = typeof meta.q === "string" ? meta.q.trim() : "";
      const category = row.category_id ? getCategoryLabel(row.category_id, locale) : "";
      const place = typeof meta.canton === "string" && meta.canton ? meta.canton : typeof meta.provincia === "string" ? meta.provincia : "";
      const label = [typed || category || "Búsqueda general", place].filter(Boolean).join(" · ");
      emptyLabels.set(label, (emptyLabels.get(label) ?? 0) + 1);
    }
    empty.insights.searchQuality = {
      total: searchRows.length,
      empty: emptyCount,
      topEmpty: [...emptyLabels.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([label, count]) => ({ label, count })),
    };
    const platform = { web: 0, native: 0 };
    for (const e of events) {
      if (!inPeriod(e.created_at)) continue;
      if (e.metadata && e.metadata.platform === "native") platform.native += 1; else platform.web += 1;
    }
    empty.insights.platform = platform;

    const demand = new Map<string, { searches: number; projects: number }>();
    const bump = (id: string | null | undefined, key: "searches" | "projects") => {
      if (!id) return;
      const entry = demand.get(id) ?? { searches: 0, projects: 0 };
      entry[key] += 1;
      demand.set(id, entry);
    };
    for (const e of (demandEvents ?? []) as Array<{ event_type: string; category_id: string | null }>) if (e.event_type === "search_performed") bump(e.category_id, "searches");
    for (const p of projectRowsForDemand) if (allTime || new Date(p.created_at).getTime() >= now - 30 * DAY) bump(p.category_id, "projects");
    empty.analyticsAvailable = true;
    empty.insights.demand = [...demand.entries()]
      .map(([id, d]) => {
        const supply = supplyByCategory.get(id) ?? 0;
        const total = d.searches + d.projects;
        return { id, label: getCategoryLabel(id, locale), demand: total, searches: d.searches, projects: d.projects, supply, gap: supply === 0 || total >= supply * 3 };
      })
      .sort((a, b) => b.demand - a.demand)
      .slice(0, 10);
    empty.insights.tracking = { since: (oldest?.[0] as { created_at?: string } | undefined)?.created_at ?? null, events14d: events.filter(e => new Date(e.created_at).getTime() >= now - 14 * DAY).length };
  } catch (e) { console.error("[reports] insights", e); }

  // First-party interaction analytics. Totals and per-professional values are
  // all-time; the compact trend remains limited to the last 30 days.
  try {
    const { data, error } = await interactionsQ;
    if (error) throw error;
    const payload = (data ?? {}) as Record<string, unknown>;
    const typeLabels: Record<string, string> = {
      profile_view: "Vistas de perfil",
      whatsapp_click: "WhatsApp",
      phone_click: "Llamadas",
      schedule_slot_selected: "Horarios seleccionados",
      favorite_add: "Perfiles agregados a favoritos",
      favorite_remove: "Perfiles eliminados de favoritos",
      profile_share: "Perfiles compartidos",
      external_link_click: "Clics a sus redes",
      email_click: "Correos",
      internal_message_sent: "Mensajes en la app",
      quote_created: "Cotizaciones enviadas",
      project_lead_whatsapp: "Contactos a proyectos por WhatsApp",
      project_lead_phone: "Clics en llamar de proyectos",
      project_view: "Visitas a proyectos",
      identity_verified: "Identidades verificadas",
      campaign_click: "Llegadas desde un correo o anuncio",
      project_published: "Proyectos creados",
      review_created: "Reseñas recibidas",
      search_performed: "Búsquedas",
      job_view: "Vistas de empleos",
      offer_view: "Vistas de ofertas",
      assistant_question: "Preguntas al asistente",
    };
    empty.interactions.total = Number(payload.total) || 0;
    empty.interactions.uniqueVisitors = Number(payload.uniqueVisitors) || 0;
    empty.interactions.byType = (Array.isArray(payload.byType) ? payload.byType : []).map((row) => {
      const item = row as Record<string, unknown>;
      const type = String(item.type ?? "");
      return { label: typeLabels[type] ?? type, value: Number(item.total) || 0 };
    });
    const seriesMap = new Map((Array.isArray(payload.series) ? payload.series : []).map((row) => {
      const item = row as Record<string, unknown>;
      return [String(item.date ?? ""), Number(item.total) || 0] as const;
    }));
    empty.interactions.series30 = days30.map((date) => ({ date, total: seriesMap.get(date) ?? 0 }));
    empty.interactions.professionals = (Array.isArray(payload.professionals) ? payload.professionals : []).map((row) => {
      const item = row as Record<string, unknown>;
      return {
        professionalId: String(item.professional_id ?? ""),
        slug: String(item.slug ?? ""),
        professionalName: String(item.professional_name ?? "Profesional"),
        total: Number(item.total) || 0,
        profileViews: Number(item.profile_views) || 0,
        whatsappClicks: Number(item.whatsapp_clicks) || 0,
        phoneClicks: Number(item.phone_clicks) || 0,
        availabilityActions: Number(item.availability_actions) || 0,
        favorites: Number(item.favorites) || 0,
        serviceRequestsCreated: Number(item.service_requests_created) || 0,
        proposalsSent: Number(item.proposals_sent) || 0,
        proposalsAccepted: Number(item.proposals_accepted) || 0,
        reviewsReceived: Number(item.reviews_received) || 0,
        uniqueVisitors: Number(item.unique_visitors) || 0,
      };
    });
  } catch (e) { console.error("[reports] interactions", e); }

  return empty;
}
