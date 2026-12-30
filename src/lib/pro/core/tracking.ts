import { firstName, resolveTemplates, resolveTrackingStatuses, templatesToStore, trackingOpen, trackingReady, trackingToken, TRACKING_TOKEN_PATTERN } from "../field-flow";
import { commands, type Args, type Context } from "./command";
import { refuse } from "./errors";
import { day, isObject, isPlain, only, size } from "./input";
import { jobOf } from "./jobs";
import { owedOf } from "./ledger";
import { within } from "./opportunity";
import { iso } from "./store";
import { jobFor } from "./work";

// The link that a business gives its client to follow a job (/seguimiento/<token>), and the words the business uses for it: what the routes work-tracking and field-flow
// and pro_work_tracking_public do. The page that opens the link is of tracking-page.ts; here is only what the business wrote, and nothing of who else it works for.

type Tracking = { job_id: string; token: string; status: string; description: string; promised: string | null; show_balance: number; revoked_at: number | null; created_at: number; updated_at: number };
type Event = { n: number; status: string; note: string; at: number };
const SHOWN = 50, MOST_OPEN = 200;
const trackingOf = (ctx: Context, job: string) => ctx.store.one<Tracking>("select * from tracking where job_id = ?", job);
/** What happened since this link was made; what a link from before said is not of this one. */
const eventsOf = (ctx: Context, t: Tracking) => ctx.store.all<Event>("select * from tracking_events where job_id = ? and at >= ? order by n desc limit ?", t.job_id, t.created_at, SHOWN);
const balanceOf = (ctx: Context, job: string) => owedOf(ctx, job) ?? 0;

const preferencesOf = (ctx: Context) => {
  const p = ctx.store.one<{ simple_mode: number; templates: string; statuses: string | null }>("select simple_mode, templates, statuses from preferences");
  // A business that starts here starts simple, as a new one does today.
  return { simpleMode: p ? p.simple_mode === 1 : true, templates: resolveTemplates(JSON.parse(p?.templates ?? "{}")), trackingStatuses: resolveTrackingStatuses(JSON.parse(p?.statuses ?? "null")) };
};
const statusesOf = (ctx: Context) => preferencesOf(ctx).trackingStatuses;

/** Whose business a link is, written in the link itself: its first half is the owner, whose id the public profile already shows; the other half, 128 bits of chance. */
function newToken(owner: string): string {
  const all = crypto.getRandomValues(new Uint8Array(32)), hex = owner.replaceAll("-", "");
  for (let i = 0; i < 16; i++) all[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return trackingToken(all);
}
const description = (v: unknown): string => (isPlain(v, 1000) ? v : refuse("22023", "Invalid tracking"));
/** The link that is open, to change something of it. */
function going(ctx: Context, args: Args): Tracking { const t = trackingOf(ctx, jobFor(ctx, args.workId, "P0002").id); return t && t.revoked_at === null ? t : refuse("P0002", "Tracking is off"); }
const say = (ctx: Context, job: string, status: string, note: string) => ctx.store.insert("tracking_events", { job_id: job, status, note, at: ctx.now });
/** A new link for the job, with the first word of the business; the one it had does not open any more. */
function begin(ctx: Context, job: string, text: string, promised: string | null, showBalance: boolean): string {
  const { store, now } = ctx, before = trackingOf(ctx, job), [status] = statusesOf(ctx), row = { token: newToken(ctx.owner), status, description: text, promised, show_balance: showBalance ? 1 : 0, revoked_at: null, created_at: now, updated_at: now };
  if (before) {
    store.insert("old_links", { token: before.token, job_id: job });
    store.run(`update tracking set ${Object.keys(row).map((k) => `${k} = ?`).join(", ")} where job_id = ?`, ...Object.values(row), job);
  } else store.insert("tracking", { job_id: job, ...row });
  return status;
}

const READ = ["GET", "/api/pro/work-tracking"] as const, WRITE = ["POST", "/api/pro/work-tracking"] as const;
export const tracking = commands({
  "tracking.read": { write: false, route: READ, run(ctx, args) {
    only(args, ["workId"], "Invalid tracking");
    const job = jobFor(ctx, args.workId, "P0002"), c = ctx.store.one<{ name: string; phone: string }>("select name, phone from clients where id = ?", job.client_id), row = trackingOf(ctx, job.id), t = row?.revoked_at === null ? row : undefined;
    return {
      statuses: statusesOf(ctx), clientId: job.client_id, client: c ? { name: c.name, phone: c.phone } : null,
      tracking: t ? { status: t.status, description: t.description, promisedOn: t.promised, showBalance: t.show_balance === 1, createdAt: iso(t.created_at), token: t.token } : null, events: t ? eventsOf(ctx, t).map((e) => ({ id: String(e.n), status: e.status, note: e.note, at: iso(e.at) })) : [],
    };
  } },
  /** What is still to be delivered. */
  "tracking.open": { write: false, route: READ, run(ctx, args) {
    only(args, [], "Invalid tracking");
    const statuses = statusesOf(ctx), rows = ctx.store.all<Tracking>("select * from tracking where revoked_at is null order by updated_at desc, job_id limit ?", MOST_OPEN).filter((t) => trackingOpen(statuses, t.status)).slice(0, SHOWN);
    const orders = rows.flatMap((t) => { const j = jobOf(ctx, t.job_id)!; return j.cancelled ? [] : [{ workId: j.id, service: j.service, client: j.client_name, status: t.status, ready: trackingReady(statuses, t.status), updatedAt: iso(t.updated_at), balanceCents: balanceOf(ctx, j.id) }]; });
    return { statuses, orders, pendingCents: orders.reduce((s, o) => s + o.balanceCents, 0), readyCount: orders.filter((o) => o.ready).length };
  } },
  "tracking.enable": { write: true, route: WRITE, run(ctx, args) {
    within(args, ["workId", "description", "promisedOn", "showBalance"]);
    const text = description(args.description ?? ""), promised = day(args.promisedOn ?? null), { showBalance = false } = args; if (typeof showBalance !== "boolean") refuse("22023", "Invalid tracking");
    const job = jobFor(ctx, args.workId, "P0002").id;
    if (trackingOf(ctx, job)?.revoked_at !== null) say(ctx, job, begin(ctx, job, text, promised, showBalance as boolean), "");
    return { ok: true };
  } },
  "tracking.settings": { write: true, route: WRITE, run(ctx, args) {
    within(args, ["workId", "description", "promisedOn", "showBalance"]);
    const text = description(args.description), promised = day(args.promisedOn ?? null); if (typeof args.showBalance !== "boolean") refuse("22023", "Invalid tracking");
    ctx.store.run("update tracking set description = ?, promised = ?, show_balance = ?, updated_at = ? where job_id = ?", text, promised, args.showBalance ? 1 : 0, ctx.now, going(ctx, args).job_id);
    return { ok: true };
  } },
  "tracking.status": { write: true, route: WRITE, run(ctx, args) {
    within(args, ["workId", "status", "note"]);
    const { status, note = "" } = args; if (typeof status !== "string" || !isPlain(note, 16_000) || size(note.trim()) > 500) return refuse("22023", "Invalid tracking");
    const { job_id: job } = going(ctx, args); if (!statusesOf(ctx).includes(status.trim())) refuse("22023", "Choose one of the list");
    ctx.store.run("update tracking set status = ?, updated_at = ? where job_id = ?", status.trim(), ctx.now, job); say(ctx, job, status.trim(), note.trim());
    return { ok: true };
  } },
  /** The same, making the link if there was none, all of it or nothing: what the assistant does. Asked twice for the same, it is written once. */
  "tracking.advance": { write: true, route: WRITE, run(ctx, args) {
    only(args, ["note", "status", "workId"], "Invalid tracking"); const { status, note } = args, { store, now } = ctx, statuses = statusesOf(ctx);
    if (!isPlain(note, 500) || typeof status !== "string" || !statuses.includes(status)) return refuse("22023", "Choose one of the list");
    const job = jobFor(ctx, args.workId, "P0002"); if (job.cancelled) refuse("P0002", "Job unavailable");
    const t = trackingOf(ctx, job.id);
    if (t && t.revoked_at === null) {
      const last = eventsOf(ctx, t)[0]; if (t.status === status && last?.status === status && last.note === note) return { token: t.token };
    } else { begin(ctx, job.id, "", null, false); if (status !== statuses[0]) say(ctx, job.id, statuses[0], ""); }
    store.run("update tracking set status = ?, updated_at = ? where job_id = ?", status, now, job.id); say(ctx, job.id, status, note);
    return { token: trackingOf(ctx, job.id)!.token };
  } },
  "tracking.revoke": { write: true, route: WRITE, run(ctx, args) {
    only(args, ["workId"], "Invalid tracking");
    ctx.store.run("update tracking set revoked_at = ?, updated_at = ? where job_id = ?", ctx.now, ctx.now, going(ctx, args).job_id);
    return { ok: true };
  } },
  /**
   * What the page of a link shows, to anybody who has it. `here`: this business knows the link, or the job that it was of (`workId`), so what it says is all there is:
   * `tracking` null is a link that opens nothing, and nobody has to look for it elsewhere.
   */
  "tracking.page": { write: false, route: "public", run(ctx, args) {
    only(args, ["token", "workId"], "Invalid link"); const { store } = ctx, { token, workId } = args;
    if (typeof token !== "string" || !TRACKING_TOKEN_PATTERN.test(token) || (workId !== null && !isPlain(workId, 160))) return refuse("22023", "Invalid link");
    if (!store.opened()) return { here: false, tracking: null };
    const t = store.one<Tracking>("select * from tracking where token = ?", token), here = !!t || !!store.one("select 1 x from old_links where token = ?", token) || (workId !== null && !!jobOf(ctx, workId as string));
    if (!t || t.revoked_at !== null) return { here, tracking: null };
    const job = jobOf(ctx, t.job_id)!, c = store.one<{ name: string }>("select name from clients where id = ?", job.client_id);
    return { here, tracking: {
      clientFirstName: firstName(c?.name), service: job.service, status: t.status, description: t.description, receivedAt: iso(t.created_at), promisedOn: t.promised, balanceCents: t.show_balance ? balanceOf(ctx, job.id) : null,
      events: eventsOf(ctx, t).map((e) => ({ status: e.status, note: e.note, at: iso(e.at) })),
    } };
  } },

  "preferences.read": { write: false, route: ["GET", "/api/pro/field-flow"], run(ctx, args) { only(args, [], "Invalid preferences"); return preferencesOf(ctx); } },
  "preferences.save": { write: true, route: ["POST", "/api/pro/field-flow"], run(ctx, args) {
    within(args, ["simpleMode", "templates", "trackingStatuses"]);
    const { simpleMode, templates, trackingStatuses } = args, before = preferencesOf(ctx);
    if ((simpleMode !== undefined && typeof simpleMode !== "boolean") || (templates !== undefined && (!isObject(templates) || Object.values(templates).some((v) => !isPlain(v, 1000)))) || (trackingStatuses !== undefined && (!Array.isArray(trackingStatuses) || trackingStatuses.length > 12 || trackingStatuses.some((v) => !isPlain(v, 60))))) return refuse("22023", "Invalid preferences");
    ctx.store.run("insert into preferences(one, simple_mode, templates, statuses, updated_at) values(1, ?, ?, ?, ?) on conflict(one) do update set simple_mode = excluded.simple_mode, templates = excluded.templates, statuses = excluded.statuses, updated_at = excluded.updated_at",
      (simpleMode ?? before.simpleMode) ? 1 : 0, JSON.stringify(templates === undefined ? templatesToStore(before.templates) : templatesToStore(templates)), JSON.stringify(trackingStatuses === undefined ? before.trackingStatuses : resolveTrackingStatuses(trackingStatuses)), ctx.now);
    return preferencesOf(ctx);
  } },
});
