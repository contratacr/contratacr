import { recurrenceMatches } from "../invoice-recurrence";
import { copyOf, type Charge } from "./charges";
import { commands, type Context } from "./command";
import { refuse } from "./errors";
import { btrim, isPlain, isRevision, only, size, uuid } from "./input";
import { within } from "./opportunity";
import { dayInCostaRica } from "./store";

// The charges that are made again each week or each month (pro_invoice_recurrence_*): which one is copied, from when, and which copy is of each day. Nothing is made by itself: the
// business asks for the one of a day, and there is only one of each.

const PATH = "/api/pro/invoice-recurrence", PAGE = 20, NOTHING = { issuerName: "", issuerIdType: "", issuerId: "", issuerEmail: "", issuerPhone: "", issuerAddress: "", issuerActivity: "", saleCondition: "", creditDays: 0, paymentMethod: "", orderReference: "" };
type Plan = { id: string; name: string; charge_id: string; charge_revision: number; frequency: "weekly" | "monthly"; starts: string; paused: number; revision: number };
const planOf = (ctx: Context, id: string) => ctx.store.one<Plan>("select * from recurring_charges where id = ?", id), chargeOf = (ctx: Context, id: string) => ctx.store.one<Charge>("select * from charges where id = ?", id);
function out(ctx: Context, p: Plan) { const c = chargeOf(ctx, p.charge_id)!; return { id: p.id, name: p.name, sourceDraftId: p.charge_id, sourceRevision: p.charge_revision, frequency: p.frequency, startDate: p.starts, paused: p.paused === 1, revision: p.revision, sourceTitle: c.title, currentSourceRevision: c.revision, sourceArchived: c.archived === 1 }; }
/** A year from today; the 29th of February ends on the 28th. */
const yearLater = (day: string) => { const d = `${Number(day.slice(0, 4)) + 1}${day.slice(4)}`; return d.endsWith("-02-29") ? `${d.slice(0, 8)}28` : d; };
const dayIn = (v: unknown): string => { const at = typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && v >= "0001-01-01" ? new Date(`${v}T00:00:00Z`) : null; return at && Number.isFinite(at.getTime()) && at.toISOString().slice(0, 10) === v ? (v as string) : refuse("22023", "Invalid date"); };

export const recurring = commands({
  "recurring.list": { write: false, route: ["GET", PATH], run(ctx, args) {
    within(args, ["after", "id", "q"]); const today = dayInCostaRica(ctx.now), horizon = yearLater(today), q = args.q ?? ""; if (!isPlain(q, 160)) return refuse("22023", "Invalid search");
    if (args.id != null) { const p = planOf(ctx, uuid(args.id)); return { items: [], template: p ? out(ctx, p) : null, occurrences: ctx.store.all("select day date, charge_id draftId from recurring_made where plan_id = ? and day between ? and ? order by day limit 20", args.id as string, today, horizon), nextCursor: null, today, horizon }; }
    const after = args.after == null ? "" : uuid(args.after), all = ctx.store.all<Plan>("select * from recurring_charges where id > ? order by id", after).filter((p) => p.name.toLowerCase().includes(q.toLowerCase())); return { items: all.slice(0, PAGE).map((p) => out(ctx, p)), nextCursor: all.length > PAGE ? all[PAGE - 1].id : null, today, horizon };
  } },
  "recurring.save": { write: true, route: ["POST", PATH], run(ctx, args) {
    only(args, ["frequency", "id", "name", "paused", "revision", "sourceDraftId", "sourceRevision", "startDate"], "Invalid recurrence"); const id = uuid(args.id), p = planOf(ctx, id), source = uuid(args.sourceDraftId), starts = dayIn(args.startDate), { frequency, name, paused, revision, sourceRevision } = args; if (!isRevision(revision) || !isRevision(sourceRevision) || typeof paused !== "boolean" || (frequency !== "weekly" && frequency !== "monthly") || !isPlain(name, 1000) || !btrim(name) || size(btrim(name)) > 160) return refuse("22023", "Invalid recurrence");
    if ((p?.revision ?? 0) !== revision) refuse("40001", "Template changed");
    if (p?.charge_id !== source || p.charge_revision !== sourceRevision) { const c = chargeOf(ctx, source); if (!c || c.revision !== sourceRevision || c.archived) refuse("22023", "Choose active current source explicitly"); }
    ctx.store.run("insert into recurring_charges(id, name, charge_id, charge_revision, frequency, starts, paused) values(?, ?, ?, ?, ?, ?, ?) on conflict(id) do update set name = excluded.name, charge_id = excluded.charge_id, charge_revision = excluded.charge_revision, frequency = excluded.frequency, starts = excluded.starts, paused = excluded.paused, revision = revision + 1", id, btrim(name), source, sourceRevision, frequency, starts, paused ? 1 : 0);
    return { id, revision: revision + 1 };
  } },
  /** The charge of one day. */
  "recurring.make": { write: true, route: ["POST", PATH], run(ctx, args) {
    only(args, ["date", "revision", "templateId"], "Invalid recurrence"); const p = planOf(ctx, uuid(args.templateId)) ?? refuse("22023", "Missing owned template"), day = dayIn(args.date), made = ctx.store.one<{ charge_id: string }>("select charge_id from recurring_made where plan_id = ? and day = ?", p.id, day); if (made) return { id: made.charge_id, revision: p.revision };
    if (p.revision !== args.revision) refuse("40001", "Template changed"); if (p.paused || day < p.starts || day > yearLater(dayInCostaRica(ctx.now))) refuse("22023", "Paused or date outside recurrence horizon"); if (!recurrenceMatches(p.starts, p.frequency, day)) refuse("22023", "Date does not match calendar");
    const c = chargeOf(ctx, p.charge_id); if (!c || c.revision !== p.charge_revision || c.archived) return refuse("40001", "Source changed or archived; update template explicitly");
    const { id } = copyOf(ctx, c, { preparation: JSON.stringify({ ...(c.preparation === null ? NOTHING : (JSON.parse(c.preparation) as object)), plannedDate: day }), revision: 2 }); ctx.store.insert("recurring_made", { plan_id: p.id, day, charge_id: id, charge_revision: p.charge_revision, created_at: ctx.now }); return { id, revision: p.revision };
  } },
});
