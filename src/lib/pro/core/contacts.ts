import { commands } from "./command";
import { refuse } from "./errors";
import { isPlain, only, size, uuid } from "./input";
import { jobOut, COLUMNS, type Job } from "./jobs";
import { iso } from "./store";

// What was sent to a client and everything that happened with them: pro_client_activity, pro_client_timeline_sources and the jobs of pro_client_history.

type Line = { key: string; kind: string; id: string; title: string; status: string; at: string; total: number | null; body: string | null };
const READ = ["GET", "/api/pro/field-flow"] as const, WRITE = ["POST", "/api/pro/field-flow"] as const, MOST = 50;

export const contacts = commands({
  /** A message that somebody sent by WhatsApp from here. It says that it was opened to be sent, not that it arrived. */
  "contacts.add": { write: true, route: WRITE, run(ctx, args) {
    only(args, ["body", "clientId", "template", "workId"], "Invalid message");
    const { body, clientId, template, workId } = args;
    if (!isPlain(clientId, 160) || !isPlain(body, 4000) || !size(body) || !isPlain(template, 40) || !size(template) || (workId !== null && !isPlain(workId, 160))) return refuse("22023", "Invalid message");
    const id = uuid(ctx.id);
    ctx.store.insert("contacts", { id, client_id: clientId, job_id: workId as string | null, kind: template === "review" ? "review_request" : "whatsapp", template, body, person: ctx.session.person.id, created_at: ctx.now });
    return { id, at: iso(ctx.now) };
  } },
  /** When this client was last asked for a review, or null. */
  "contacts.last_review": { write: false, route: READ, run(ctx, args) {
    only(args, ["clientId"], "Invalid client");
    if (!isPlain(args.clientId, 160)) return refuse("22023", "Invalid client");
    const last = ctx.store.one<{ at: number }>("select max(created_at) at from contacts where client_id = ? and kind = 'review_request' having at is not null", args.clientId);
    return { at: last ? iso(last.at) : null };
  } },
  /** Of each thing that happened, the last ones; the screen puts them together. The quotes of the public tool are not here. */
  "clients.timeline": { write: false, route: READ, run(ctx, args) {
    only(args, ["afterAt", "afterKey", "id", "limit"], "Invalid history");
    const { id, afterAt, afterKey, limit } = args, { store } = ctx;
    if (!isPlain(id, 160) || (afterAt !== null && (!isPlain(afterAt, 40) || !isPlain(afterKey, 200))) || !Number.isSafeInteger(limit)) return refuse("22023", "Invalid history");
    const at = (ms: number | null) => (ms === null ? "" : iso(ms)), all: Record<string, Line[]> = {
      work: store.all<Job>(`select ${COLUMNS} from jobs where client_id = ?`, id).map((j) => ({ key: `work:${j.id}`, kind: "work", id: j.id, title: j.service, status: j.cancelled ? "cancelled" : j.stage, at: at(j.starts_at), total: null, body: null })),
      note: store.all<{ id: string; job_id: string; kind: string; direction: string | null; body: string | null; contact: string | null; occurred_at: number; service: string }>("select n.id, n.job_id, n.kind, n.direction, n.body, n.contact, n.occurred_at, j.service from job_notes n join jobs j on j.id = n.job_id where j.client_id = ? and n.archived_at is null", id)
        .map((n) => ({ key: `note:${n.id}`, kind: n.kind, id: n.job_id, title: n.service, status: n.direction ?? "", at: at(n.occurred_at), total: null, body: n.body ?? n.contact ?? "" })),
      invoice: store.all<{ id: string; title: string; total_cents: number; created_at: number }>("select id, title, total_cents, created_at from charges where client_id = ?", id).map((c) => ({ key: `invoice:${c.id}`, kind: "invoice", id: c.id, title: c.title, status: "draft", at: at(c.created_at), total: c.total_cents / 100, body: null })),
      payment: store.all<{ id: string; job_id: string; note: string; amount_cents: number; created_at: number }>("select id, job_id, note, amount_cents, created_at from entries e where client_id = ? and job_id is not null and kind = 'payment' and not exists(select 1 from entries v where v.reversal_id = e.id)", id)
        .map((e) => ({ key: `payment:${e.id}`, kind: "payment", id: e.job_id, title: e.note, status: "paid", at: at(e.created_at), total: e.amount_cents / 100, body: null })),
      // What came in for a charge that has no job.
      invoice_payment: store.all<{ id: string; reference: string | null; amount_cents: number; created_at: number }>("select e.id, (select reference from payment_details d where d.payment_id = e.id order by revision limit 1) reference, amount_cents, created_at from entries e where client_id = ? and job_id is null and kind = 'payment'", id)
        .map((e) => ({ key: `invoice_payment:${e.id}`, kind: "payment", id: e.id, title: e.reference ?? "", status: "paid", at: at(e.created_at), total: e.amount_cents / 100, body: null })),
      activity: store.all<{ id: string; kind: string; template: string; body: string; created_at: number }>("select id, kind, template, body, created_at from contacts where client_id = ?", id).map((a) => ({ key: `activity:${a.id}`, kind: a.kind, id: a.id, title: a.template, status: "sent", at: at(a.created_at), total: null, body: a.body })),
    };
    const some = Math.min(Math.max(limit as number, 1), MOST) + 1;
    return Object.fromEntries(Object.entries(all).map(([source, lines]) => [source, lines.filter((l) => afterAt === null || l.at < (afterAt as string) || (l.at === afterAt && l.key > (afterKey as string)))
      .sort((x, y) => (x.at < y.at ? 1 : x.at > y.at ? -1 : x.key < y.key ? -1 : 1)).slice(0, some)] as const).filter(([, lines]) => lines.length));
  } },
  /** The jobs of a client, whole, as the screen of the client opens them. */
  "clients.jobs": { write: false, route: ["GET", "/api/pro/catalog"], run(ctx, args) {
    only(args, ["id"], "Invalid client");
    if (!isPlain(args.id, 160)) return refuse("22023", "Invalid client");
    return { work: ctx.store.all<Job>(`select ${COLUMNS} from jobs where client_id = ? order by position`, args.id).map(jobOut) };
  } },
});
