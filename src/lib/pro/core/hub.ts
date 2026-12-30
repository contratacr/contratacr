import { projectColors } from "../project-details";
import { hubSortKeys, type HubSortKey } from "../projects-hub";
import { commands, type Args, type Context } from "./command";
import { refuse } from "./errors";
import { btrim, isPlain, isRevision, only, size, uuid } from "./input";
import { COLUMNS, jobOf, type Job } from "./jobs";
import { catalogOf, tagsOf } from "./jobdetails";
import { within } from "./opportunity";
import { iso } from "./store";
import { statusOf } from "./work";

// The list of jobs with everything (pro_projects_page_v3, pro_project_hub_mutate): what was seen last, what is on top, and the words of the business for where each one is.
// Who is in charge of a job comes from the collaborators of a single job, which are not here yet: nobody is, and naming somebody is refused.

const PAGE = 20, MOST_STATUSES = 20, MOST_MANAGERS = 10, MOST_OFFSET = 100_000, STATUSES = ["open", "in_progress", "completed", "cancelled"];
type Status = { id: string; name: string; color: string };
type Joined = Job & { quote_id: string | null; created_at: number; color: string | null; code: string | null; address: string | null; type_id: string | null; system_key: string | null; type_name: string | null; viewed_at: number | null; pinned: number | null; status_id: string | null };
const statuses = (ctx: Context) => ctx.store.all<Status>("select id, name, color from job_statuses order by position, created_at, id");
const said = (ctx: Context) => ({ ok: true, statuses: statuses(ctx) });
/** Those who may be in charge of a job: the people of only one job (crew.ts), of any of them. */
const people = (ctx: Context) => ctx.store.all<{ id: string; name: string }>("select person id, max(name) name from crew where active = 1 group by person order by 2, 1");
const SEE = ["GET", "/api/pro/projects-hub"] as const, SAVE = ["POST", "/api/pro/projects-hub"] as const;
const compare = new Intl.Collator("es").compare;

function mark(ctx: Context, args: Args, keys: string[], column: "viewed_at" | "pinned" | "status_id", valueOf: () => string | number | null) {
  only(args, ["workId", ...keys], "Invalid input");
  const j = isPlain(args.workId, 160) ? jobOf(ctx, args.workId) : undefined;
  if (!j) return refuse("P0002", "Project not found");
  ctx.store.run(`insert into job_hub(job_id, ${column}) values(?1, ?2) on conflict(job_id) do update set ${column} = ?2`, j.id, valueOf());
  return said(ctx);
}
const statusOne = (ctx: Context, id: string) => ctx.store.one("select 1 x from job_statuses where id = ?", id);
function named(args: Args): { id: string; name: string; color: string } {
  only(args, ["color", "id", "name"], "Invalid input");
  const name = isPlain(args.name, 200) ? btrim(args.name) : "", id = uuid(args.id);
  return name && size(name) <= 40 && (projectColors as readonly unknown[]).includes(args.color) ? { id, name, color: args.color as string } : refuse("22023", "Invalid input");
}

export const hub = commands({
  "hub.page": { write: false, route: SEE, run(ctx, args) {
    within(args, ["statuses", "q", "offset", "typeId", "tagId", "managerId", "sort", "dir"]);
    const { statuses: only = [], q = "", offset = 0, typeId = null, tagId = null, managerId = null, sort = "default", dir = "desc" } = args, { store } = ctx;
    if (!Array.isArray(only) || !only.every((s) => STATUSES.includes(s)) || !isPlain(q, 160) || !isRevision(offset) || offset > MOST_OFFSET || !hubSortKeys.includes(sort as HubSortKey) || (dir !== "asc" && dir !== "desc")) return refuse("22023", "Invalid project query");
    for (const id of [typeId, tagId, managerId]) if (id !== null) uuid(id);
    const all = store.all<Joined>(`select ${COLUMNS.split(", ").map((c) => `j.${c}`).join(", ")}, j.quote_id, j.created_at, d.color, d.code, d.address, d.type_id, t.system_key, t.name type_name, h.viewed_at, h.pinned, h.status_id
      from jobs j left join job_details d on d.job_id = j.id left join job_types t on t.id = d.type_id left join job_hub h on h.job_id = j.id order by j.position desc`).map((j) => ({ j, s: statusOf(j) }));
    const counts: Record<string, number> = { open: 0, in_progress: 0, completed: 0, cancelled: 0, all: all.length }; for (const { s } of all) counts[s]++;
    const needle = btrim(q).toLowerCase(), tagged = tagId === null ? null : new Set(store.all<{ id: string }>("select job_id id from job_tag_links where tag_id = ?", tagId as string).map((r) => r.id));
    const led = managerId === null ? null : new Set(store.all<{ id: string }>("select job_id id from job_managers where person = ?", managerId as string).map((r) => r.id)), rows = all.filter(({ j, s }) => (!led || led.has(j.id)) && (!only.length || only.includes(s)) && (!needle || [j.service, j.client_name, j.code ?? ""].some((t) => t.toLowerCase().includes(needle))) && (typeId === null || j.type_id === typeId) && (!tagged || tagged.has(j.id)));
    // One whose hour is not known goes last, whichever way it is ordered. `sort` keeps the order of before between equals: the last job first.
    const way = dir === "asc" ? 1 : -1, words = (of: (j: Joined) => string) => (a: Joined, b: Joined) => way * compare(of(a).toLowerCase(), of(b).toLowerCase());
    const hours = (of: (j: Joined) => number | null) => (a: Joined, b: Joined) => { const x = of(a), y = of(b); return x === null || y === null ? Number(x === null) - Number(y === null) : way * (x - y); };
    const ORDER: Record<HubSortKey, (a: Joined, b: Joined) => number> = {
      default: () => 0, name: words((j) => j.service), client: words((j) => j.client_name), location: words((j) => j.address ?? ""), status: (a, b) => way * (statusOf(a) < statusOf(b) ? -1 : statusOf(a) > statusOf(b) ? 1 : 0),
      created: hours((j) => j.created_at || null), viewed: hours((j) => j.viewed_at),
    };
    rows.sort((a, b) => (b.j.pinned ?? 0) - (a.j.pinned ?? 0) || ORDER[sort as HubSortKey](a.j, b.j));
    const { types, tags } = catalogOf(ctx);
    return {
      items: rows.slice(offset, offset + PAGE).map(({ j, s }) => ({
        id: j.id, name: j.service, client: j.client_name, clientId: j.client_id, status: s, start: j.starts || null, end: j.ends || null, hasQuote: j.quote_id !== null,
        linkedCustomer: !!store.one("select 1 x from requests where job_id = ? and status in ('confirmed', 'completed')", j.id), customView: false,
        color: j.color, code: j.code, type: j.type_id === null ? null : { id: j.type_id, systemKey: j.system_key, name: j.type_name }, tags: tagsOf(ctx, j.id),
        // Zero: a job that was brought from before, when the day it was made was not written down.
        created: j.created_at ? iso(j.created_at) : null, viewed: j.viewed_at === null ? null : iso(j.viewed_at), pinned: j.pinned === 1, location: j.address, customStatusId: j.status_id, managers: store.all("select person id, name from job_managers where job_id = ? order by name, person", j.id),
      })),
      nextCursor: rows.length > offset + PAGE ? offset + PAGE : null, counts, filters: { types, tags, managers: people(ctx), statuses: statuses(ctx) },
    };
  } },
  "hub.viewed": { write: true, route: SAVE, run: (ctx, args) => mark(ctx, args, [], "viewed_at", () => ctx.now) },
  "hub.pin": { write: true, route: SAVE, run: (ctx, args) => mark(ctx, args, ["pinned"], "pinned", () => (typeof args.pinned === "boolean" ? Number(args.pinned) : refuse("22023", "Invalid input"))) },
  "hub.status_set": { write: true, route: SAVE, run: (ctx, args) => mark(ctx, args, ["statusId"], "status_id", () => (args.statusId === null ? null : statusOne(ctx, uuid(args.statusId)) ? (args.statusId as string) : refuse("P0002", "Status not found"))) },
  "hub.managers": { write: true, route: SAVE, run(ctx, args) {
    only(args, ["memberIds", "workId"], "Invalid input");
    if (!isPlain(args.workId, 160) || !jobOf(ctx, args.workId)) refuse("P0002", "Project not found");
    if (!Array.isArray(args.memberIds) || args.memberIds.length > MOST_MANAGERS) return refuse("22023", "Invalid manager");
    const all = people(ctx), chosen = new Set(args.memberIds.map((id) => all.find((p) => p.id === uuid(id)) ?? refuse("22023", "Invalid manager")));
    ctx.store.run("delete from job_managers where job_id = ?", args.workId as string); for (const p of chosen) ctx.store.insert("job_managers", { job_id: args.workId as string, person: p.id, name: p.name }); return said(ctx);
  } },
  "hub.status_create": { write: true, route: SAVE, run(ctx, args) {
    const s = named(args); if (statusOne(ctx, s.id)) return said(ctx);
    const { n } = ctx.store.one<{ n: number }>("select count(*) n from job_statuses")!;
    if (n >= MOST_STATUSES) refuse("54000", "Too many statuses");
    ctx.store.insert("job_statuses", { ...s, position: n, created_at: ctx.now });
    return said(ctx);
  } },
  "hub.status_rename": { write: true, route: SAVE, run(ctx, args) {
    const { id, name, color } = named(args); if (!statusOne(ctx, id)) refuse("P0002", "Status not found");
    ctx.store.run("update job_statuses set name = ?, color = ? where id = ?", name, color, id);
    return said(ctx);
  } },
  "hub.status_delete": { write: true, route: SAVE, run(ctx, args) {
    only(args, ["id"], "Invalid input"); const id = uuid(args.id);
    ctx.store.run("update job_hub set status_id = null where status_id = ?", id); ctx.store.run("delete from job_statuses where id = ?", id);
    return said(ctx);
  } },
  "hub.status_reorder": { write: true, route: SAVE, run(ctx, args) {
    only(args, ["ids"], "Invalid input");
    if (!Array.isArray(args.ids) || args.ids.length > MOST_STATUSES) return refuse("22023", "Invalid input");
    args.ids.forEach((id, n) => ctx.store.run("update job_statuses set position = ? where id = ?", n, uuid(id)));
    return said(ctx);
  } },
});
