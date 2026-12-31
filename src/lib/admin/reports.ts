import { SELF_PROFILE_EVENT_TYPES } from "@/lib/analytics/self-interaction";
import { CONTACT_EVENT_TYPES, contactSegment, isContactClick, summarizeContacts, type ContactEvent, type ContactBreakdown } from "@/lib/analytics/contact-segments";
import { createHash } from "node:crypto";
import { readAllAdminRows, readAllRowsAfter } from "@/lib/admin/read-all-rows";
import { createAdminClient } from "@/lib/supabase/admin";
import { getProvinceById } from "@/lib/data/cr-geography";
import { getCategoryLabel } from "@/lib/data/categories";
import { readArea } from "@/lib/data-d1";
import { noResponseRulesOn } from "@/lib/contact/no-response";
import { affectedNow } from "@/lib/contact/no-response-server";
import { periodWindow, type AnalyticsPeriod } from "@/lib/admin/periods";
import { SERVER_CONTACT_COLUMNS, serverContact, type ServerContactRow } from "@/lib/admin/server-contacts";

// ── Comprehensive admin analytics ("Analítica"). Real aggregation across users,
// professionals, marketplace activity, interactions and support.
// Each block fails on its own and is named in `unavailable`: a number that could not be read is «No pudimos cargar» on
// the page, never a zero. Only what the page shows is read (2026-12-21: the per-professional RPC over the whole event
// history, and series nobody painted, were read on every visit).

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
  /** What CLIENTS answered to «¿Llegó a contratarlo?». `noReply`: they said the professional did not reply. `pending`: the client has not answered yet. */
  followups: { asked: number; hired: number; notHired: number; noReply: number; pending: number };
  /** Professionals that at least one client said did not reply, worst first. */
  silentPros: { id: string; name: string; slug: string; noReply: number; contacts: number; /** Now, whatever the period (lib/contact/no-response.ts). */ standing?: { level: "lowered" | "paused"; clients: number } }[];
  /** The equivalent period before (2026-12-31). */
  previous: { searches: number; profileViews: number; contactAttempts: number; contacts: number; requests: number; projectLeads: number; hired: number };
  /** When contact_gate_shown started being recorded — before it, attempts are undercounted. */
  gateSince: string | null;
  demand: DemandRow[];
  searchQuality: SearchQuality;
};

type AcquisitionRow = { key: string; label: string; pros: number; clients: number; pros30: number; clients30: number };
type AcquisitionCampaign = { label: string; source: string; pros: number; clients: number };
/** What the accounts that arrived by each campaign did in the period. `key` "none": accounts without a campaign;
 * "anonymous": contacts without an account, which carry no origin. Nothing new is stored to build it. */
export type CampaignOutcome = { key: string; label: string; source: string | null; accounts: number; whatsapp: number; calls: number; requests: number };
export type AdminAcquisition = {
  // Registrations that carry an origin vs. those created before tracking existed.
  tracked: number;
  untracked: number;
  tracked30: number;
  untracked30: number;
  since: string | null;
  rows: AcquisitionRow[];
  campaigns: AcquisitionCampaign[];
  outcomes?: CampaignOutcome[];
  /** Por qué PÁGINA entraron. Es lo que dice si las páginas por oficio traen
   *  gente o si todo llega por la portada. */
  landings: Count[];
  /** De qué SITIO venían. Google, Facebook, Instagram, ChatGPT… */
  referrers: Count[];
};
/** What could not be read. `accounts` = profiles + professionals: without them staff cannot be excluded, so whatever
 * depends on that exclusion (projects, activity) is unknown too. */
export type ReportBlock = "accounts" | "projects" | "support" | "activity" | "followups" | "runtime";
export type AdminReports = {
  reportingPeriod?: AnalyticsPeriod;
  unavailable: ReportBlock[];
  analyticsAvailable?: boolean;
  insights: AdminInsights;
  runtimeUsage: RuntimeAnalytics | null;
  contactBreakdown: { current?: ContactBreakdown; previous?: ContactBreakdown; last7: ContactBreakdown; last30: ContactBreakdown; declaredHires?: number | null; declaredHiresPrevious?: number | null; declaredHires7: number | null; declaredHires30: number | null; allTime?: ContactBreakdown; declaredHiresAll?: number | null } | null;
  acquisition: AdminAcquisition;
  users: { total: number; clients: number; pros: number; verifiedPros: number };
  pros: { total: number; verified: number; pending: number; unverified: number; rejected: number; byProvince: Count[]; withServices: number };
  support: { byStatus: Count[] };
};

const DAY = 86400000;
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

/** What the insights use. The rest of the history (job and promotion views, assistant, shares…) stays in the database. */
export const REPORT_EVENT_TYPES = ["search_performed", "profile_view", "contact_gate_shown", "quote_created", ...CONTACT_EVENT_TYPES] as const;

type Db = ReturnType<typeof createAdminClient>;
/** `remember` keeps a block for a few minutes; it must keep only what `complete` accepts (analytics.ts). */
export type Remember = <T>(key: string, load: () => Promise<T>, complete: (value: T) => boolean) => Promise<T>;
export type ReportDeps = { db?: Db; remember?: Remember };
type Core = Pick<AdminReports, "insights" | "contactBreakdown" | "acquisition" | "users" | "pros"> & { unavailable: ReportBlock[] };

function emptyCore(): Core {
  const zero = () => ({ now: 0, prev: 0 });
  return {
    unavailable: ["accounts", "projects", "activity", "followups"],
    contactBreakdown: null,
    insights: {
      week: { pros: zero(), clients: zero(), searches: zero(), requests: zero(), contacts: zero(), quotes: zero(), projectLeads: zero() },
      funnel: { searches: 0, profileViews: 0, contactAttempts: 0, contacts: 0, requests: 0, projectLeads: 0 },
      followups: { asked: 0, hired: 0, notHired: 0, noReply: 0, pending: 0 },
      silentPros: [],
      previous: { searches: 0, profileViews: 0, contactAttempts: 0, contacts: 0, requests: 0, projectLeads: 0, hired: 0 },
      gateSince: null,
      demand: [],
      searchQuality: { total: 0, empty: 0, topEmpty: [] },
    },
    acquisition: { tracked: 0, untracked: 0, tracked30: 0, untracked30: 0, since: null, rows: [], campaigns: [], landings: [], referrers: [] },
    users: { total: 0, clients: 0, pros: 0, verifiedPros: 0 },
    pros: { total: 0, verified: 0, pending: 0, unverified: 0, rejected: 0, byProvince: [], withServices: 0 },
  };
}

/** Nothing could be read at all. */
export function unavailableReports(period: AnalyticsPeriod): AdminReports {
  return { reportingPeriod: period, analyticsAvailable: false, runtimeUsage: null, support: { byStatus: [] }, ...emptyCore(), unavailable: ["accounts", "projects", "support", "activity", "followups", "runtime"] };
}

/** A network failure becomes `{ data: null, error }`, like an error of Supabase: no rejection is left unhandled while
 * another block waits. */
function start<T>(query: () => PromiseLike<T>): Promise<T> {
  return Promise.resolve().then(query).catch((error: unknown) => ({ data: null, error }) as unknown as T);
}

export async function getAdminReports(locale = "es", period: AnalyticsPeriod = "week", deps: ReportDeps = {}): Promise<AdminReports> {
  const db = deps.db ?? createAdminClient({ reports: true });
  const remember: Remember = deps.remember ?? ((_key, load) => load());
  const [runtimeUsage, support, core] = await Promise.all([
    remember(`runtime:${period}`, () => readRuntime(db, period), (value) => value !== null),
    remember("support", () => readSupport(db), (value) => value !== null),
    remember(`core:${period}:${locale}`, () => readCore(db, locale, period),
      (value) => value.unavailable.length === 0 && value.contactBreakdown?.declaredHires30 !== null),
  ]);
  return {
    ...core,
    reportingPeriod: period,
    analyticsAvailable: !core.unavailable.includes("activity"),
    runtimeUsage,
    support: support ?? { byStatus: [] },
    unavailable: [...core.unavailable, ...(support ? [] : ["support" as const]), ...(runtimeUsage || period === "yesterday" ? [] : ["runtime" as const])],
  };
}

async function readRuntime(db: Db, period: AnalyticsPeriod): Promise<RuntimeAnalytics | null> {
  // The database function only counts back from now: «Ayer» cannot be told apart and «Hoy» is the last 24 hours.
  if (period === "yesterday") return null;
  const { data, error } = await start(() => db.rpc("get_admin_runtime_analytics", { p_days: period === "all" ? 0 : period === "today" ? 1 : period === "30" ? 30 : 7 }));
  if (!error && data && Array.isArray(data.rows)) return data as RuntimeAnalytics;
  console.error("[reports] runtime usage", error);
  return null;
}

async function readSupport(db: Db): Promise<AdminReports["support"] | null> {
  const { data, error } = await start(() => readAllRowsAfter((after, limit) => {
    const query = db.from("support_tickets").select("id, status");
    return (after ? query.gt("id", after) : query).order("id").limit(limit);
  }, (row) => row.id));
  if (error || !data) { console.error("[reports] support", error); return null; }
  return { byStatus: tally(data.map((t) => t.status as string), { open: "Pendiente", in_progress: "En proceso", resolved: "Resuelto" }) };
}

async function readCore(db: Db, locale: string, period: AnalyticsPeriod): Promise<Core> {
  const now = Date.now();
  const allTime = period === "all";
  const range = periodWindow(period, now);
  // The period, the one before it and the 30 days of the comparison of contacts.
  const since = new Date(Math.min(range.prevFrom, now - 30 * DAY)).toISOString();
  const out = emptyCore();
  const ready = (block: ReportBlock) => { out.unavailable = out.unavailable.filter((b) => b !== block); };

  // Everything is asked for at once; the client lets a few requests through at a time (report-fetch.ts).
  const profilesQ = start(() => readAllRowsAfter((after, limit) => {
    const query = db.from("profiles").select("id, role, created_at, acquisition_source, acquisition_medium, acquisition_campaign, acquisition_captured_at, acquisition_landing_path, acquisition_referrer_host");
    return (after ? query.gt("id", after) : query).order("id").limit(limit);
  }, (row) => row.id));
  const prosQ = start(() => readAllRowsAfter((after, limit) => {
    const query = db.from("professionals").select("id, profile_id, created_at, verification_status, category_id, provincia_id, professions, services");
    return (after ? query.gt("id", after) : query).order("id").limit(limit);
  }, (row) => row.id));
  const projectsQ = start(() => readAllRowsAfter((after, limit) => {
    const query = db.from("projects").select("id, created_at, category_id, client_id");
    return (after ? query.gt("id", after) : query).order("id").limit(limit);
  }, (row) => row.id));
  const eventsQ = start(() => readAllRowsAfter((after, limit) => {
    let query = readArea("actividad", db).from("interaction_events").select("id, event_type, source, created_at, category_id, metadata, professional_id, viewer_user_id, visitor_hash").in("event_type", [...REPORT_EVENT_TYPES]);
    // Only «Todo el tiempo» needs the whole history.
    if (!allTime) query = query.gte("created_at", since);
    return (after ? query.gt("id", after) : query).order("id").limit(limit);
  }, (row) => row.id));
  const hiresQ = start(() => readAllAdminRows((from, to) => {
    const query = readArea("actividad", db).from("growth_conversion_events").select("created_at, actor_hash").eq("is_baseline", false).eq("action", "service_hire_confirmed");
    return (allTime ? query : query.gte("created_at", since)).order("event_id").range(from, to);
  }, { wave: 1 }));
  const followupsQ = start(() => readAllRowsAfter((after, limit) => {
    let query = db.from("whatsapp_contact_followups").select(SERVER_CONTACT_COLUMNS);
    if (!allTime) query = query.gte("created_at", since);
    return (after ? query.gt("id", after) : query).order("id").limit(limit);
  }, (row) => row.id));
  const [profilesR, prosR, projectsR, eventsR, hiresR, followupsR] = await Promise.all([profilesQ, prosQ, projectsQ, eventsQ, hiresQ, followupsQ]);

  const t7 = now - 7 * DAY;
  const at = (t: string) => new Date(t).getTime();
  const inLast7 = (t: string) => at(t) >= t7 && at(t) <= now;
  const inPrevious = (t: string) => !allTime && at(t) >= range.prevFrom && at(t) <= range.prevTo;
  const inPeriod = (t: string) => at(t) >= range.from && at(t) <= range.to;
  const countWeek = (times: string[]): WeekCompare => ({ now: times.filter(inPeriod).length, prev: times.filter(inPrevious).length });

  // Contacts to professionals come from what the server writes, not from the events that need the cookie choice.
  let contactRows: ServerContactRow[] = [];
  let previousHired = 0;
  if (followupsR.error || !followupsR.data) console.error("[reports] followups", followupsR.error);
  else {
    contactRows = followupsR.data as ServerContactRow[];
    previousHired = contactRows.filter((r) => inPrevious(r.created_at) && ["hired", "reviewed"].includes(r.status ?? "")).length;
    const inRange = contactRows.filter((r) => inPeriod(r.created_at));
    const count = (...states: string[]) => inRange.filter((r) => states.includes(r.status ?? "")).length;
    out.insights.followups = {
      asked: inRange.length,
      hired: count("hired", "reviewed"),
      notHired: count("dismissed"),
      noReply: count("no_response"),
      pending: count("contacted", "hire_intent"),
    };
    const silent = new Map<string, { noReply: number; contacts: number }>();
    for (const r of inRange) if (r.professional_id && r.status === "no_response") silent.set(r.professional_id, { noReply: (silent.get(r.professional_id)?.noReply ?? 0) + 1, contacts: 0 });
    for (const r of inRange) { const s = r.professional_id ? silent.get(r.professional_id) : undefined; if (s) s.contacts += 1; }
    // Whoever is lowered or paused right now is always in the list, also when the reports are older than the period.
    const nobody: Awaited<ReturnType<typeof affectedNow>> = new Map();
    const standing = noResponseRulesOn() ? await affectedNow(db).catch((error) => { console.error("[reports] standing", error); return nobody; }) : nobody;
    const rank = (id: string) => { const s = standing.get(id); return s ? (s.level === "paused" ? 1_000 : 0) + s.clients : 0; };
    for (const id of standing.keys()) if (!silent.has(id)) silent.set(id, { noReply: 0, contacts: inRange.filter((r) => r.professional_id === id).length });
    const worst = [...silent].sort((x, y) => rank(y[0]) - rank(x[0]) || y[1].noReply - x[1].noReply || y[1].contacts - x[1].contacts).slice(0, 50);
    if (worst.length) {
      const { data, error } = await db.from("professionals").select("id, slug, business_name, profiles(full_name)").in("id", worst.map(([id]) => id));
      if (error) console.error("[reports] silent professionals", error);
      const byId = new Map(((data ?? []) as unknown as { id: string; slug: string | null; business_name: string | null; profiles: { full_name: string | null } | null }[]).map((p) => [p.id, p]));
      out.insights.silentPros = worst.map(([id, s]) => ({ id, name: byId.get(id)?.business_name || byId.get(id)?.profiles?.full_name || "Sin nombre", slug: byId.get(id)?.slug ?? "", ...s,
        ...(standing.has(id) ? { standing: standing.get(id)! } : {}) }));
    }
    ready("followups");
  }

  // ── Users + professionals + clients ──
  if (profilesR.error || prosR.error || !profilesR.data || !prosR.data) {
    console.error("[reports] users/pros", profilesR.error ?? prosR.error);
    return out; // staff cannot be excluded: projects and activity are unknown too
  }
  const profiles = profilesR.data, pros = prosR.data;
  const adminProfileIds = new Set<string>(profiles.filter((profile) => profile.role === "admin").map((profile) => profile.id));
  const allProfiles = profiles.filter((profile) => profile.role !== "admin");
  const proRows = pros.filter((professional) => !adminProfileIds.has(professional.profile_id));
  const professionalOwners = new Map<string, string>(pros.map((p) => [p.id, p.profile_id]));
  const professionalProfileIds = new Set(proRows.map((professional) => professional.profile_id).filter(Boolean));
  const clients = allProfiles.filter((profile) => profile.role === "client" && !professionalProfileIds.has(profile.id));
  const verified = proRows.filter((p) => p.verification_status === "verified").length;
  const pending = proRows.filter((p) => p.verification_status === "pending" || p.verification_status === "under_appeal").length;
  const rejected = proRows.filter((p) => p.verification_status === "rejected").length;
  out.users = { total: allProfiles.length, clients: clients.length, pros: proRows.length, verifiedPros: verified };
  const provCounts = new Map<string, number>();
  for (const p of proRows) if (p.provincia_id) provCounts.set(p.provincia_id as string, (provCounts.get(p.provincia_id as string) ?? 0) + 1);
  out.pros = {
    total: proRows.length, verified, pending, rejected, unverified: proRows.length - verified - pending - rejected,
    byProvince: [...provCounts.entries()].sort((a, b) => b[1] - a[1]).map(([id, value]) => ({ label: getProvinceById(id)?.name ?? id, value })),
    withServices: proRows.filter((p) => Array.isArray(p.services) && p.services.length > 0).length,
  };
  out.insights.week.pros = countWeek(proRows.map((p) => p.created_at as string));
  out.insights.week.clients = countWeek(clients.map((c) => c.created_at as string));
  const supplyByCategory = new Map<string, number>();
  for (const p of proRows) {
    const ids = new Set<string>();
    if (p.category_id) ids.add(p.category_id as string);
    for (const c of (p.professions as string[] | null) ?? []) if (c) ids.add(c);
    for (const id of ids) supplyByCategory.set(id, (supplyByCategory.get(id) ?? 0) + 1);
  }
  out.acquisition = summarizeAcquisition(profiles, professionalProfileIds, range);
  ready("accounts");

  // ── Projects published by clients ──
  const projects = projectsR.error || !projectsR.data ? null : projectsR.data.filter((project) => !adminProfileIds.has(project.client_id));
  if (projects) {
    const created = projects.map((p) => p.created_at as string);
    // Proyectos publicados, no «citas y proyectos»: las citas salieron del producto.
    out.insights.week.requests = countWeek(created);
    out.insights.funnel.requests = created.filter(inPeriod).length;
    out.insights.previous.requests = created.filter(inPrevious).length;
    ready("projects");
  } else console.error("[reports] projects", projectsR.error);

  // ── Contacts to professionals, from the server's own record: shown even when the events cannot be read. ──
  const serverContacts = contactRows.map(serverContact).filter((e) => !adminProfileIds.has(e.viewer_user_id ?? "") && (!e.viewer_user_id || professionalOwners.get(e.professional_id ?? "") !== e.viewer_user_id));
  const contactTimes = serverContacts.map((e) => e.created_at);
  if (!out.unavailable.includes("followups")) {
    out.insights.week.contacts = countWeek(contactTimes);
    out.insights.funnel.contacts = contactTimes.filter(inPeriod).length;
    out.insights.previous.contacts = contactTimes.filter(inPrevious).length;
  }

  if (!out.unavailable.includes("followups") && projects) {
    out.acquisition.outcomes = campaignOutcomes(profiles, serverContacts.filter((e) => inPeriod(e.created_at)),
      projects.filter((p) => inPeriod(p.created_at as string)).map((p) => p.client_id as string), inPeriod);
  }

  // ── Activity: this week vs the previous one, the funnel, demand vs supply per service. ──
  if (eventsR.error || !eventsR.data) { console.error("[reports] insights", eventsR.error); return out; }
  const events = (eventsR.data as Array<ContactEvent & { category_id: string | null }>).filter((e) => !adminProfileIds.has(e.viewer_user_id ?? "") && (!e.viewer_user_id || !SELF_PROFILE_EVENT_TYPES.has(e.event_type) || professionalOwners.get(e.professional_id ?? "") !== e.viewer_user_id));
  const eventTimes = (type: string) => events.filter((e) => e.event_type === type).map((e) => e.created_at);
  // CONTACTO es lo que abre una conversación con el profesional: WhatsApp,
  // llamada o correo. Antes estaban aquí `service_request_started` —un clic
  // que solo ABRE la página de reservar, de las citas retiradas— y
  // `external_link_click`, que incluye los clics a Instagram y Facebook del
  // profesional: el KPI y el embudo contaban como contacto lo que no lo es.
  // Mensajes enviados se cuentan aparte: cada mensaje no es un contacto nuevo.
  const serviceEvents = events.filter((e) => contactSegment(e) === "services");
  const clickTimes = serviceEvents.filter(isContactClick).map((e) => e.created_at);
  const breakdown = (inside: (t: string) => boolean): ContactBreakdown => ({
    ...summarizeContacts(events.filter((e) => inside(e.created_at))),
    services: summarizeContacts(serverContacts.filter((e) => inside(e.created_at))).services,
  });
  const gateTimes = serviceEvents.filter((e) => e.event_type === "contact_gate_shown").map((e) => e.created_at);
  const inLast30 = (t: string) => at(t) >= now - 30 * DAY && at(t) <= now;
  const excludedHashes = new Set([...adminProfileIds].map((id) => createHash("sha256").update(id).digest("hex")));
  const declared = hiresR.error || !hiresR.data ? null : hiresR.data.filter((h) => !excludedHashes.has(h.actor_hash));
  if (!declared) console.error("[reports] hires", hiresR.error);
  out.contactBreakdown = {
    current: breakdown(inPeriod), previous: breakdown(inPrevious), last7: breakdown(inLast7), last30: breakdown(inLast30),
    declaredHires: declared && declared.filter((h) => inPeriod(h.created_at)).length,
    declaredHiresPrevious: declared && declared.filter((h) => inPrevious(h.created_at)).length,
    declaredHires7: declared && declared.filter((h) => inLast7(h.created_at)).length,
    declaredHires30: declared && declared.filter((h) => at(h.created_at) >= now - 30 * DAY).length,
    ...(allTime ? { allTime: breakdown((t) => at(t) <= now), declaredHiresAll: declared && declared.length } : {}),
  };
  const searches = eventTimes("search_performed");
  // Cuántos profesionales le escribieron a un proyecto del tablero: la única medida de si publicar sirve para algo.
  const leads = eventTimes("project_lead_whatsapp");
  Object.assign(out.insights.week, { searches: countWeek(searches), quotes: countWeek(eventTimes("quote_created")), projectLeads: countWeek(leads) });
  Object.assign(out.insights.funnel, {
    searches: searches.filter(inPeriod).length,
    profileViews: serviceEvents.filter((e) => e.event_type === "profile_view" && inPeriod(e.created_at)).length,
    contactAttempts: [...clickTimes, ...gateTimes].filter(inPeriod).length,
    projectLeads: leads.filter(inPeriod).length,
  });
  Object.assign(out.insights.previous, {
    searches: searches.filter(inPrevious).length,
    profileViews: serviceEvents.filter((e) => e.event_type === "profile_view" && inPrevious(e.created_at)).length,
    contactAttempts: [...clickTimes, ...gateTimes].filter(inPrevious).length,
    projectLeads: leads.filter(inPrevious).length,
    hired: previousHired,
  });
  out.insights.gateSince = gateTimes.length > 0 ? gateTimes.sort()[0] : null;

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
  out.insights.searchQuality = {
    total: searchRows.length,
    empty: emptyCount,
    topEmpty: [...emptyLabels.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([label, count]) => ({ label, count })),
  };

  // Demand adds searches and projects: without the projects it is unknown, and the page says so.
  if (projects) {
    const demand = new Map<string, { searches: number; projects: number }>();
    const bump = (id: string | null | undefined, key: "searches" | "projects") => {
      if (!id) return;
      const entry = demand.get(id) ?? { searches: 0, projects: 0 };
      entry[key] += 1;
      demand.set(id, entry);
    };
    for (const e of events) if (e.event_type === "search_performed" && inPeriod(e.created_at)) bump(e.category_id, "searches");
    for (const p of projects) if (inPeriod(p.created_at as string)) bump(p.category_id as string | null, "projects");
    out.insights.demand = [...demand.entries()]
      .map(([id, d]) => {
        const supply = supplyByCategory.get(id) ?? 0;
        const total = d.searches + d.projects;
        return { id, label: getCategoryLabel(id, locale), demand: total, searches: d.searches, projects: d.projects, supply, gap: supply === 0 || total >= supply * 3 };
      })
      .sort((a, b) => b.demand - a.demand)
      .slice(0, 10);
  }
  ready("activity");
  return out;
}

type AcquisitionProfile = {
  id: string; role: string | null; created_at: string; acquisition_source: string | null; acquisition_medium: string | null; acquisition_campaign: string | null;
  acquisition_captured_at: string | null; acquisition_landing_path: string | null; acquisition_referrer_host: string | null;
};
/** Links what the server records to the campaign already kept on the account (migration 177). No account, no origin. */
function campaignOutcomes(profiles: AcquisitionProfile[], contacts: ContactEvent[], requestsBy: string[], inPeriod: (t: string) => boolean): CampaignOutcome[] {
  const byId = new Map(profiles.map((p) => [p.id, p]));
  const rows = new Map<string, CampaignOutcome>();
  const rowOf = (accountId: string | null | undefined) => {
    const profile = accountId ? byId.get(accountId) : undefined;
    const campaign = profile?.acquisition_campaign ?? null;
    const source = campaign && profile?.acquisition_source ? fuenteCanonica(profile.acquisition_source) : null;
    const key = !accountId ? "anonymous" : campaign ? `${source}|${campaign}` : "none";
    const row = rows.get(key) ?? { key, label: campaign ?? (accountId ? "Cuentas sin campaña" : "Contactos sin cuenta (sin origen)"), source: source ? SOURCE_NAMES[source] ?? source : null, accounts: 0, whatsapp: 0, calls: 0, requests: 0 };
    rows.set(key, row);
    return row;
  };
  for (const p of profiles) if (p.role && p.role !== "admin" && inPeriod(p.created_at)) rowOf(p.id).accounts += 1;
  for (const c of contacts) {
    if (c.event_type === "phone_click") rowOf(c.viewer_user_id).calls += 1;
    else if (c.event_type === "whatsapp_click") rowOf(c.viewer_user_id).whatsapp += 1;
  }
  for (const id of requestsBy) rowOf(id).requests += 1;
  const last = (r: CampaignOutcome) => (r.key === "anonymous" ? 2 : r.key === "none" ? 1 : 0);
  return [...rows.values()].sort((a, b) => last(a) - last(b) || (b.accounts + b.whatsapp + b.calls + b.requests) - (a.accounts + a.whatsapp + a.calls + a.requests) || a.label.localeCompare(b.label));
}
/** Where registrations come from (migration 177). */
function summarizeAcquisition(profiles: AcquisitionProfile[], professionalProfileIds: Set<string>, range: { from: number; to: number }): AdminAcquisition {
  const acquisition = emptyCore().acquisition;
  const rows = new Map<string, AcquisitionRow>();
  const campaigns = new Map<string, AcquisitionCampaign>();
  const landings = new Map<string, number>();
  const referrers = new Map<string, number>();
  let since: string | null = null;
  for (const profile of profiles) {
    if (!profile.role || profile.role === "admin") continue;
    const isPro = professionalProfileIds.has(profile.id);
    const isClient = profile.role === "client" && !isPro;
    if (!isPro && !isClient) continue;
    const created = new Date(profile.created_at as string).getTime(), recent = created >= range.from && created <= range.to;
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
      acquisition.untracked += 1;
      if (recent) acquisition.untracked30 += 1;
      continue;
    }
    acquisition.tracked += 1;
    if (recent) acquisition.tracked30 += 1;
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
  acquisition.since = since;
  acquisition.rows = [...rows.values()].sort((a, b) => (b.pros + b.clients) - (a.pros + a.clients));
  acquisition.campaigns = [...campaigns.values()].sort((a, b) => (b.pros + b.clients) - (a.pros + a.clients));
  const aLista = (m: Map<string, number>) => [...m.entries()]
    .map(([label, value]) => ({ label, value }))
    .sort((x, y) => y.value - x.value)
    .slice(0, 12);
  acquisition.landings = aLista(landings);
  acquisition.referrers = aLista(referrers);
  return acquisition;
}
