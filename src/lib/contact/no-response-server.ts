import { professionalRevision, invalidateProfessionalCache } from "@/lib/cache/professional-revision";
import { cleanCache } from "@/lib/edge-cache/clean-cache";
import { canonicalServiceId } from "@/lib/data/service-id-aliases";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  countReporters, LOWERED_AT, NO_RESPONSE_WINDOW_MS, noResponseRulesOn, PAUSED_AT, responseLevel,
  type FollowupFact, type Reporters, type ResponseLevel, type ReviewFact,
} from "./no-response";

type Admin = ReturnType<typeof createAdminClient>;
/** Migration 825: when a professional said «Sigo activo» and when the last e-mail went out. Nothing else is stored. */
const STATE = "professional_response_state";
const PAGE = 1000, CHUNK = 40, READ_MS = 2_500;
const NOBODY: ReadonlyMap<string, ResponseLevel> = new Map();

type Answer = { data: unknown; error: { code?: string; message: string } | null };
const missingTable = (error: { code?: string }) => error.code === "42P01" || error.code === "PGRST205";

/** Every row, by id: PostgREST cuts an answer at 1000. */
async function all<T extends { id: string }>(page: (after: string | null) => PromiseLike<Answer>): Promise<T[]> {
  const rows: T[] = [];
  for (let after: string | null = null; ;) {
    const { data, error } = await page(after);
    if (error) throw error;
    const some = (data ?? []) as T[];
    rows.push(...some);
    if (some.length < PAGE) return rows;
    after = some[some.length - 1].id;
  }
}

type Offer = { category_id?: string | null; professions?: string[] | null; services?: unknown };
const OFFER = "category_id, professions, services";
/** The services of a profile, as its public page reads them: the active ones; an old profile without them, its professions. */
function servicesOf(row: Offer): Set<string> {
  const listed = (Array.isArray(row.services) ? row.services : []).filter((s): s is { category: string; active?: boolean } => typeof s?.category === "string" && !!s.category.trim());
  const ids = listed.length ? listed.filter((s) => s.active !== false).map((s) => s.category) : [row.category_id, ...(row.professions ?? [])];
  return new Set(ids.filter((id): id is string => !!id).map((id) => canonicalServiceId(id.trim())));
}

/** The accounts that reported: which are closed or suspended, and what those that are professionals offer. */
async function reporterAccounts(db: Admin, ids: string[]): Promise<{ out: Set<string>; offers: Map<string, Set<string>> }> {
  const out = new Set(ids), offers = new Map<string, Set<string>>();
  const parts = Array.from({ length: Math.ceil(ids.length / 100) }, (_, i) => ids.slice(i * 100, (i + 1) * 100));
  await Promise.all(parts.map(async (some) => {
    const [accounts, professionals] = await Promise.all([
      db.from("profiles").select("id, is_disabled").in("id", some),
      db.from("professionals").select(`profile_id, is_banned, ${OFFER}`).in("profile_id", some),
    ]);
    if (accounts.error ?? professionals.error) throw accounts.error ?? professionals.error;
    for (const a of accounts.data as { id: string; is_disabled: boolean | null }[]) if (!a.is_disabled) out.delete(a.id);
    for (const p of professionals.data as unknown as (Offer & { profile_id: string; is_banned: boolean | null })[]) {
      if (p.is_banned) out.add(p.profile_id);
      offers.set(p.profile_id, servicesOf(p));
    }
  }));
  return { out, offers };
}

/**
 * How many different clients reported each professional, only from `minimum` people on. Always from what is already stored; `ids`
 * null = everybody. Without migration 825 nobody could undo a pause, so nobody counts. Throws when the database fails.
 */
export async function reporterCounts(db: Admin, ids: string[] | null, minimum: number, now = Date.now()): Promise<Map<string, Reporters>> {
  const counts = new Map<string, Reporters>();
  const since = new Date(now - NO_RESPONSE_WINDOW_MS).toISOString();
  const reports = await all<{ id: string; professional_id: string }>((after) => {
    let query = db.from("whatsapp_contact_followups").select("id, professional_id").eq("status", "no_response").gte("responded_at", since);
    if (ids) query = query.in("professional_id", ids);
    if (after) query = query.gt("id", after);
    return query.order("id").limit(PAGE);
  });
  const raw = new Map<string, number>();
  for (const row of reports) raw.set(row.professional_id, (raw.get(row.professional_id) ?? 0) + 1);
  const candidates = [...raw].filter(([, n]) => n >= minimum).map(([id]) => id);

  for (let i = 0; i < candidates.length; i += CHUNK) {
    const some = candidates.slice(i, i + CHUNK);
    const [state, owners, followups, reviews] = await Promise.all([
      db.from(STATE).select("professional_id, active_at").in("professional_id", some),
      db.from("professionals").select(`id, profile_id, ${OFFER}`).in("id", some),
      all<FollowupFact & { professional_id: string }>((after) => {
        const query = db.from("whatsapp_contact_followups")
          .select("id, professional_id, client_id, anonymous_token_hash, status, follow_up_at, responded_at")
          .in("professional_id", some).in("status", ["no_response", "hired", "reviewed", "hire_intent"]);
        return (after ? query.gt("id", after) : query).order("id").limit(PAGE);
      }),
      all<ReviewFact & { id: string; professional_id: string }>((after) => {
        const query = db.from("reviews").select("id, professional_id, client_id, whatsapp_contact_id").in("professional_id", some);
        return (after ? query.gt("id", after) : query).order("id").limit(PAGE);
      }),
    ]);
    if (state.error) {
      if (missingTable(state.error)) return new Map();
      throw state.error;
    }
    if (owners.error) throw owners.error;
    const activeAt = new Map((state.data as { professional_id: string; active_at: string | null }[]).map((r) => [r.professional_id, r.active_at]));
    const reporters = await reporterAccounts(db, [...new Set(followups.flatMap((f) => (f.status === "no_response" && f.client_id ? [f.client_id] : [])))]);
    for (const owner of owners.data as unknown as (Offer & { id: string; profile_id: string | null })[]) {
      const services = servicesOf(owner);
      const rivals = [...reporters.offers].filter(([, offered]) => [...offered].some((id) => services.has(id))).map(([id]) => id);
      const own = <T extends { professional_id: string }>(rows: T[]) => rows.filter((r) => r.professional_id === owner.id);
      const n = countReporters({ followups: own(followups), reviews: own(reviews), ownerId: owner.profile_id, activeAt: activeAt.get(owner.id), excluded: new Set([...reporters.out, ...rivals]) }, now);
      if (n.people >= minimum) counts.set(owner.id, n);
    }
  }
  return counts;
}

/** Everybody who is lowered or paused now, with how many clients said so (the list of the administrator shows it). */
export async function affectedNow(db: Admin, now = Date.now()): Promise<Map<string, { level: "lowered" | "paused"; clients: number }>> {
  const affected = new Map<string, { level: "lowered" | "paused"; clients: number }>();
  for (const [id, n] of await reporterCounts(db, null, LOWERED_AT, now)) {
    const level = responseLevel(n);
    if (level === "lowered" || level === "paused") affected.set(id, { level, clients: n.people });
  }
  return affected;
}

const readStanding = async () => [...await affectedNow(createAdminClient({ timeoutMs: READ_MS }))].map(([id, { level }]) => [id, level] as const);
// The revision is part of the key: a report that changes somebody's place, «Sigo activo» or a review are seen at once
// (invalidateProfessionalCache); what only depends on time (day 61), within five minutes.
const keptStanding = cleanCache(async (revision: string) => { void revision; return readStanding(); },
  ["no-response-standing-v2"], { revalidate: 300, tags: ["public-professionals"] });

/**
 * Who is lowered or paused now. It is put on top of the lists and profiles AFTER their caches and after the copy in
 * Cloudflare D1, so none of them has to learn it. Off: no read at all. A failure shows everybody as always.
 */
export async function responseStanding(): Promise<ReadonlyMap<string, ResponseLevel>> {
  if (!noResponseRulesOn()) return NOBODY;
  try {
    const revision = await professionalRevision();
    return new Map(revision === null ? await readStanding() : await keptStanding(revision));
  } catch (error) {
    console.warn("[no-response] standing not used:", error instanceof Error ? error.message : (error as { message?: string })?.message ?? "failed");
    return NOBODY;
  }
}

const isPaused = async (db: Admin, professionalId: string, now = Date.now()) => {
  const n = (await reporterCounts(db, [professionalId], PAUSED_AT, now)).get(professionalId);
  return !!n && responseLevel(n) === "paused";
};

/** Asked to the database when somebody is about to receive the contact: a page left open does not know about the pause. */
export async function contactPaused(professionalId: string): Promise<boolean> {
  if (!noResponseRulesOn()) return false;
  try {
    return await isPaused(createAdminClient({ timeoutMs: READ_MS }), professionalId);
  } catch (error) {
    console.warn("[no-response] pause not checked:", (error as { message?: string })?.message ?? "failed");
    return false;
  }
}

/** «Sigo activo»: only for the professional of this account, and only when the contact is paused (it is not a way to clear reports early). */
export async function reactivateOwn(db: Admin, professionalId: string, now = Date.now()): Promise<{ error: unknown }> {
  if (!(await isPaused(db, professionalId, now))) return { error: null };
  const at = new Date(now).toISOString();
  const { error } = await db.from(STATE).upsert({ professional_id: professionalId, active_at: at, updated_at: at }, { onConflict: "professional_id" });
  if (!error) await invalidateProfessionalCache().catch((e) => console.error("[no-response] cache", e));
  return { error };
}

/** One e-mail per period: whoever marks the row first sends it. Without the table, nobody does. */
async function claimEmail(db: Admin, professionalId: string, now: number): Promise<boolean> {
  const row = await db.from(STATE).upsert({ professional_id: professionalId }, { onConflict: "professional_id", ignoreDuplicates: true });
  if (row.error) return false;
  const at = new Date(now).toISOString(), before = new Date(now - NO_RESPONSE_WINDOW_MS).toISOString();
  const { data, error } = await db.from(STATE).update({ notified_at: at, updated_at: at }).eq("professional_id", professionalId)
    .or(`notified_at.is.null,notified_at.lt.${before}`).select("professional_id");
  return !error && (data?.length ?? 0) === 1;
}

/** Friendly, without who, how many or that anybody complained. Unsubscribed, closed and suspended accounts are left out by avisarPorCorreo. */
async function sendContactCheck(db: Admin, professionalId: string, now: number): Promise<void> {
  const { data } = await db.from("professionals").select("profile_id, is_banned, profiles(email, role)").eq("id", professionalId).maybeSingle();
  const pro = data as { profile_id: string | null; is_banned?: boolean | null; profiles: { email: string | null; role: string | null } | { email: string | null; role: string | null }[] | null } | null;
  const account = Array.isArray(pro?.profiles) ? pro.profiles[0] : pro?.profiles;
  if (!pro?.profile_id || pro.is_banned || !account?.email) return;
  const { isInternalCampaignRecipient } = await import("@/lib/email/campaign-policy");
  if (isInternalCampaignRecipient(account.email, account.role) || !(await claimEmail(db, professionalId, now))) return;
  const { avisarPorCorreo } = await import("@/lib/notifications/aviso-por-correo");
  await avisarPorCorreo({
    destinatarios: [pro.profile_id],
    eventId: `${professionalId}:${new Date(now).toISOString().slice(0, 10)}`,
    asunto: "Revise que sus clientes le puedan contactar",
    titular: "Queremos ayudarle a no perder clientes.",
    parrafos: [
      "A veces un mensaje no llega, cambia el número o la conversación se pierde entre otras. Por eso le invitamos a revisar que su contacto en ContrataCR esté al día.",
      "Confirme que su número de WhatsApp es el correcto y que su horario y sus zonas de atención muestran cuándo y dónde está disponible. Le toma un minuto.",
    ],
    boton: { texto: "Revisar mi contacto", ruta: "/dashboard/profesional?tab=profile&mode=offer" },
    porQue: "Recibe este correo porque tiene un perfil profesional en ContrataCR.",
    campana: "aviso-contacto",
  });
}

/** After a client answers the question: the lists change if this moved the professional, and the first report sends the e-mail. */
export async function afterFollowupAnswer(professionalId: string, answer: "no_response" | "other", now = Date.now()): Promise<void> {
  if (!noResponseRulesOn()) return;
  const db = createAdminClient();
  const [counts, before] = await Promise.all([reporterCounts(db, [professionalId], 1, now), responseStanding()]);
  const reporters = counts.get(professionalId) ?? { people: 0, accounts: 0 }, level = responseLevel(reporters);
  if ((level === "reported" ? "none" : level) !== (before.get(professionalId) ?? "none")) await invalidateProfessionalCache();
  if (answer === "no_response" && reporters.people > 0) await sendContactCheck(db, professionalId, now);
}
