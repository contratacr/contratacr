import { commands, type Context } from "./command";
import { refuse } from "./errors";
import { uuid } from "./input";
import type { Job } from "./jobs";
import { within } from "./opportunity";
import type { Quote, Snapshot } from "./quotes";
import { iso } from "./store";
import { jobFor } from "./work";

// The quotes of one job, only to be read (pro_project_estimates_page): the ones that are of it, and the others of its client that are of no job yet.

type Scope = "project" | "client";
type Said = { id: string; quote_revision: number; content: string; status: string };
/** Of the job: written from it, agreed as it, of the opportunity that became it, or shared with the account that asked for it. */
export const OF_JOB = `(q.source_kind = 'work' and q.source_id = ?1) or exists(select 1 from quote_jobs a where a.quote_id = q.id and a.job_id = ?1) or (q.source_kind = 'manual' and exists(select 1 from lead_jobs l where l.lead_id = q.source_id and l.job_id = ?1))
  or exists(select 1 from requests r where r.id = q.recipient_request and r.client = q.recipient and r.job_id = ?1)`;
const FREE = `q.client_id = ?2 and coalesce(q.source_kind, '') <> 'work' and not exists(select 1 from quote_jobs a where a.quote_id = q.id) and not (q.source_kind = 'manual' and exists(select 1 from lead_jobs l where l.lead_id = q.source_id))`;
const PAGE = 20, SENT = ["awaiting_claim", "shared", "changes_requested"], BACK = ["withdrawn", "superseded"];

function rowOf(ctx: Context, job: Job, id: string, relation: Scope) {
  const q = ctx.store.one<Quote>("select * from quotes where id = ?", id)!, v = ctx.store.one<Said>("select id, quote_revision, content, status from quote_versions where quote_id = ? order by version desc limit 1", id);
  // What was shared last is what its client has, even if the draft went on.
  const said = v ? (JSON.parse(v.content) as { title: string; customer: { name: string }; currency: string; totalCents: number }) : null;
  return {
    id, relation, title: said?.title ?? q.title, clientId: q.client_id, clientName: said?.customer?.name ?? (JSON.parse(q.client) as Snapshot).name, status: !v ? "draft" : SENT.includes(v.status) ? "sent" : BACK.includes(v.status) ? "withdrawn" : v.status, publicationStatus: v?.status ?? null,
    currency: said?.currency ?? q.currency, totalCents: said?.totalCents ?? q.total_cents, revision: q.revision, unpublishedChanges: !!v && v.quote_revision < q.revision, agreement: !!ctx.store.one("select 1 x from quote_jobs where quote_id = ? and job_id = ?", id, job.id), sourceKind: q.source_kind, createdAt: iso(q.created_at), updatedAt: iso(q.updated_at),
  };
}
export const jobquotes = commands({
  "quotes.of_job": { write: false, route: ["GET", "/api/pro/project-planning"], run(ctx, args) {
    within(args, ["workId", "scope", "after"]); const scope = (args.scope ?? "project") as Scope; if (scope !== "project" && scope !== "client") refuse("22023", "Invalid project estimate query"); const job = jobFor(ctx, args.workId, "P0002");
    const all = ctx.store.all<{ id: string; relation: Scope | null }>(`select q.id, case when ${OF_JOB} then 'project' when ${FREE} then 'client' end relation from quotes q where q.archived = 0 order by q.created_at desc, q.id desc`, job.id, job.client_id), mine = all.filter((q) => q.relation === scope);
    let from = 0; if (args.after !== undefined) { const after = uuid(args.after); from = mine.findIndex((q) => q.id === after) + 1; if (!from) refuse("40001", "Project estimate cursor changed"); }
    const items = mine.slice(from, from + PAGE).map((q) => rowOf(ctx, job, q.id, scope)), count = (s: Scope) => all.filter((q) => q.relation === s).length;
    return { workId: job.id, clientId: job.client_id, scope, items, nextCursor: mine.length > from + PAGE ? items[PAGE - 1].id : null, counts: { project: count("project"), client: count("client") } };
  } },
});
