import { areaRead, queryArea } from "@/lib/data-d1";
import type { Area } from "@/lib/data-d1/areas";
import { lectorConCopia } from "@/lib/notifications/copia";

// The figures of one account, from their copy in D1 (docs/infra/cuenta-d1.md). Off unless the two
// variables of the area are 1. Every answer may be null: the caller then asks the database, exactly as before. The copy has no
// permissions of its own: every query carries its owner, whom the caller took from the session, and the account is checked live.
// Only for showing: what decides a write, a permission or a notice asks the database.
// Server only.

type Row = Record<string, unknown>;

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
