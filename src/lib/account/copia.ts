import type { SupabaseClient } from "@supabase/supabase-js";
import { areaRead, queryArea } from "@/lib/data-d1";
import type { Area } from "@/lib/data-d1/areas";
import { lectorConCopia } from "@/lib/notifications/copia";
import { PRO_ENABLED } from "@/lib/pro/enabled";

// The figures, the quotes and the support cases of one account, from their copy in D1 (docs/infra/cuenta-d1.md). Off unless the two
// variables of each area are 1. Every answer may be null: the caller then asks the database, exactly as before. The copy has no
// permissions of its own: every query carries its owner, whom the caller took from the session, and the account is checked live.
// Only for showing: what decides a write, a permission or a notice asks the database.
// Server only.

type Row = Record<string, unknown>;
/** Without a limit the API of the database cuts by its own setting: a longer list is left to it. */
const MAX = 1000;

/** For a route, with this copy on: the answer that refuses a closed account or a missing second factor, or null to go on. */
export async function cuentaQueNoLee(area: Area, req: Request): Promise<Response | null> {
  if (!areaRead(area)) return null;
  const lector = await lectorConCopia(req, true);
  return lector instanceof Response ? lector : null;
}

export type Publicacion = { id: string; title: string; views: number; whatsapp: number };
export type Actividad = { profile: { views: number; whatsapp: number; calls: number }; projects: Publicacion[]; jobs: Publicacion[]; offers: Publicacion[] };

/** What get_account_activity answers (migration 243): `days` 0 is everything. `professionalId`: the profile of this account, read live, or null. */
export async function actividadDeLaCopia(userId: string, professionalId: string | null, days: number): Promise<Actividad | null> {
  if (!areaRead("estadisticas")) return null;
  const since = days === 0 ? "" : new Date(Date.now() - days * 86_400_000).toISOString().replace(/\.?0*Z$/, "+00:00");
  // Nobody's own visits count. Written as in the indexes of the copy (0022): first the publications of this person (`cross join` keeps that
  // order), then only the events of each one. The `+` of `+p.id` is what lets the index be used: a value, not a column of text.
  const events = (field: string, counted: string, table: string, owner: string) =>
    `select p.id,${counted} from ${table} p cross join interaction_events e where p.${owner}=?1 and json_extract(e.metadata,'$.${field}')=+p.id and e.created_at>=?2 and e.viewer_user_id is not ?3 group by p.id`;
  const views = (type: string) => `sum(e.event_type='${type}') views,sum(e.event_type='whatsapp_click') whatsapp`;
  const titles = (table: string, owner: string) => `select id,title from ${table} where ${owner}=?1 order by created_at desc`;
  const rows = await queryArea("estadisticas", "activity", [
    { sql: `select sum(event_type='profile_view') views,sum(event_type='whatsapp_click' and source in('profile','profile_service','search')) whatsapp,sum(event_type='phone_click' and source in('profile','search')) calls
      from interaction_events where professional_id=?1 and created_at>=?2 and viewer_user_id is not ?3`, args: [professionalId, since, userId] },
    { sql: titles("projects", "client_id"), args: [userId] },
    { sql: events("projectId", "sum(e.event_type='project_view') views", "projects", "client_id"), args: [userId, since, userId] },
    { sql: events("project_id", "sum(e.event_type='project_lead_whatsapp' and json_extract(e.metadata,'$.channel')='whatsapp') whatsapp", "projects", "client_id"), args: [userId, since, userId] },
    { sql: titles("job_posts", "employer_id"), args: [professionalId] },
    { sql: events("jobId", views("job_view"), "job_posts", "employer_id"), args: [professionalId, since, userId] },
    { sql: titles("own_offer_rows", "professional_id"), args: [professionalId] },
    { sql: events("offerId", views("offer_view"), "own_offer_rows", "professional_id"), args: [professionalId, since, userId] },
  ]);
  if (!rows) return null;
  const [profile, projectRows, projectViews, projectContacts, jobRows, jobEvents, offerRows, offerEvents] = rows as Row[][];
  const list = (own: Row[], ...counts: Row[][]): Publicacion[] => {
    const found = new Map<string, { views: number; whatsapp: number }>();
    for (const row of counts.flat()) {
      const before = found.get(String(row.id)) ?? { views: 0, whatsapp: 0 };
      found.set(String(row.id), { views: before.views + Number(row.views ?? 0), whatsapp: before.whatsapp + Number(row.whatsapp ?? 0) });
    }
    return own.map((row) => ({ id: String(row.id), title: row.title as string, ...(found.get(String(row.id)) ?? { views: 0, whatsapp: 0 }) }));
  };
  const total = profile![0] ?? {};
  return {
    profile: { views: Number(total.views ?? 0), whatsapp: Number(total.whatsapp ?? 0), calls: Number(total.calls ?? 0) },
    projects: list(projectRows!, projectViews!, projectContacts!), jobs: list(jobRows!, jobEvents!), offers: list(offerRows!, offerEvents!),
  };
}

const QUOTE = ["id", "professional_id", "client_id", "client_name", "client_phone", "client_email", "quote_number", "project_id", "proposal_id", "title", "items", "tax_mode", "subtotal", "tax_amount", "total", "notes", "valid_until", "status", "accepted_at", "declined_at", "created_at", "updated_at", "has_client_id"] as const;

/**
 * The quotes that this account made or received, newest first, as the query of /api/quotes. The identity number of the client and the code
 * of the public link are not copied: they are read live, with the same owner, only for the quotes whose screen needs them (a quote with a
 * number is not named after its code, and only Pro shows the link).
 */
export async function cotizacionesDeLaCopia(db: SupabaseClient, who: { userId: string; proId: string | null }, only: { projectId?: string | null; id?: string | null } = {}): Promise<Row[] | null> {
  if (!areaRead("cotizaciones")) return null;
  const args: unknown[] = [who.userId], where = [who.proId ? `(client_id=?1 or professional_id=?${args.push(who.proId)})` : "client_id=?1"];
  if (only.projectId) where.push(`project_id=?${args.push(only.projectId)}`);
  if (only.id) where.push(`id=?${args.push(only.id.toLowerCase())}`);
  const rows = (await queryArea("cotizaciones", "own quotes", [{ sql: `select ${QUOTE.join(",")} from quote_rows where ${where.join(" and ")} order by created_at desc limit 100`, args }]))?.[0];
  if (!rows) return null;
  const { decodeRow } = await import("@/lib/data-d1/tables"), quotes = rows.map((row) => decodeRow("quote_rows", row, QUOTE));
  const live = quotes.filter((q) => q.has_client_id || !q.quote_number || (PRO_ENABLED && q.professional_id === who.proId)).map((q) => String(q.id));
  const rest = new Map<string, Row>();
  if (live.length) {
    const read = db.from("quotes").select("id, client_cedula, public_code").in("id", live).is("deleted_at", null);
    const { data, error } = await (who.proId ? read.or(`client_id.eq.${who.userId},professional_id.eq.${who.proId}`) : read.eq("client_id", who.userId));
    // Without one of them, the whole answer comes from the database.
    if (error || (data ?? []).length !== live.length) return null;
    for (const row of data as Row[]) rest.set(String(row.id), row);
  }
  return quotes.map(({ has_client_id: _flag, ...quote }) => { void _flag; return { ...quote, client_cedula: null, ...rest.get(String(quote.id)) }; });
}

const CASE = ["id", "subject", "topic", "message", "status", "case_number", "user_confirmed", "created_at", "last_reply_at", "last_reply_role"] as const;

/** The support cases of this account, as its list shows them. Null also when there is none (a case written without an account may be theirs,
 * and only the database knows) or one is an identity review, whose text is not copied. */
export async function casosDeLaCopia(userId: string): Promise<Row[] | null> {
  const rows = (await queryArea("soporte", "own cases", [{ sql: `select ${CASE.join(",")},identity_review from support_case_rows where user_id=?1 order by last_reply_at desc nulls last,created_at desc limit ${MAX + 1}`, args: [userId] }]))?.[0];
  if (!rows?.length || rows.length > MAX || rows.some((row) => row.identity_review)) return null;
  const { decodeRow } = await import("@/lib/data-d1/tables");
  return rows.map((row) => decodeRow("support_case_rows", row, CASE));
}

/** One case of this account with its messages; `sender_name` only says who answered from support. Null also for a case that is not theirs, an
 * identity review, or a conversation with files: whether a file may be seen is always decided in the database. */
export async function casoDeLaCopia(userId: string, id: string): Promise<{ ticket: Row; messages: Row[] } | null> {
  const mine = "from support_case_rows where id=?1 and user_id=?2 and identity_review=0", args = [id.toLowerCase(), userId];
  const rows = await queryArea("soporte", "one case", [
    { sql: `select ${CASE.join(",")} ${mine}`, args },
    // Two messages of the same moment: the person's goes first (the case and its receipt are saved together).
    { sql: `select id,ticket_id,sender_role,sender_name,body,created_at,has_files from support_message_rows where ticket_id in(select id ${mine}) order by created_at,sender_role desc limit ${MAX + 1}`, args },
  ]);
  if (!rows?.[0]!.length || rows[1]!.length > MAX || rows[1]!.some((row) => row.has_files)) return null;
  const { decodeRow } = await import("@/lib/data-d1/tables");
  return {
    ticket: decodeRow("support_case_rows", rows[0]![0]!, CASE),
    messages: rows[1]!.map((row) => ({ ...decodeRow("support_message_rows", row, ["id", "ticket_id", "sender_role", "sender_name", "body", "created_at"]), attachments: [] })),
  };
}
