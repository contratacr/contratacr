import { commands, event, type Args, type Context } from "./command";
import { refuse } from "./errors";
import { DAY, instant } from "./hours";
import { open as plansOpen } from "./plans";
import { btrim, ids as someIds, isId, isObject, isRevision, only } from "./input";
import { dayInCostaRica, iso } from "./store";

// What the business tells whoever works in it (pro_notifications_*), each person their own: it is made of what is already written here, once each, when somebody looks. What
// each one wants to hear about, and by which way, is also theirs (pro_notification_channels_*, _extras_*). Nothing leaves from here: only the list inside the site is given.

export const EVENTS = ["task_assigned", "task_due", "client_message", "quote_accepted", "quote_changes", "invoice_paid", "invoice_overdue", "bid_received", "daily_log_missing", "payment_plan_due", "selection_decided"] as const;
const PAGE = 30, MOST = 100, isEvent = (v: string) => (EVENTS as readonly string[]).includes(v);
type Settings = { revision: number; dueSoonDays: number; overdueGraceDays: number; prefs: Record<string, { inApp: boolean; email: boolean }> };
type Flags = Record<string, boolean>;
const me = (ctx: Context) => ctx.session.person.id;

function settingsOf(ctx: Context): Settings {
  const s = ctx.store.one<{ prefs: string; due_soon_days: number; overdue_grace_days: number; revision: number }>("select prefs, due_soon_days, overdue_grace_days, revision from notice_settings where person = ?", me(ctx)), prefs = JSON.parse(s?.prefs ?? "{}") as Partial<Settings["prefs"]>;
  return { revision: s?.revision ?? 0, dueSoonDays: s?.due_soon_days ?? 2, overdueGraceDays: s?.overdue_grace_days ?? 0, prefs: Object.fromEntries(EVENTS.map((e) => [e, { inApp: prefs[e]?.inApp ?? true, email: prefs[e]?.email ?? false }])) };
}
function saveSettings(ctx: Context, { revision, prefs, dueSoonDays: soon, overdueGraceDays: grace }: Args): Settings {
  if (!isRevision(revision) || !isObject(prefs) || !isRevision(soon) || !isRevision(grace)) return refuse("22023", "Invalid settings");
  for (const [k, v] of Object.entries(prefs)) if (!isEvent(k) || !isObject(v) || Object.keys(v).sort().join() !== "email,inApp" || typeof v.inApp !== "boolean" || typeof v.email !== "boolean") refuse("22023", "Invalid preference");
  if (soon > 14 || grace > 30) refuse("22023", "Invalid schedule");
  const before = settingsOf(ctx); if (before.revision !== revision) refuse("40001", "Settings changed");
  ctx.store.run("insert into notice_settings(person, prefs, due_soon_days, overdue_grace_days, revision, updated_at) values(?, ?, ?, ?, 1, ?) on conflict(person) do update set prefs = excluded.prefs, due_soon_days = excluded.due_soon_days, overdue_grace_days = excluded.overdue_grace_days, revision = revision + 1, updated_at = excluded.updated_at", me(ctx), JSON.stringify(prefs), soon, grace, ctx.now);
  const after = settingsOf(ctx); event(ctx, "settings", "notice_settings", me(ctx), before.revision ? before : null, after, ctx.id); return after;
}

type Found = { event: (typeof EVENTS)[number]; key: string; title: string; body: string; link: Record<string, unknown>; at: number };
const short = (v: string, most: number) => [...v].slice(0, most).join("");
/** What there is to tell this person now, from what is written in the business. */
function found(ctx: Context, s: Settings): Found[] {
  const { store, now, session } = ctx, mine = ctx.who!.owner, today = dayInCostaRica(now), days = (n: number) => dayInCostaRica(now + n * DAY), all: Found[] = [];
  const name = btrim(mine ? session.owner!.name : (store.one<{ name: string }>("select name from members where person = ? and active = 1", me(ctx))?.name ?? "")).toLowerCase(), ofJob = (id: string, view: string, more = {}) => ({ tab: "pro_agenda", cita: id, vistaTrabajo: view, ...more });
  for (const t of store.all<{ id: string; job_id: string; title: string; due: string | null; assignee: string; updated_at: number; service: string }>("select t.id, t.job_id, t.title, t.due, t.assignee, t.updated_at, j.service from job_tasks t join jobs j on j.id = t.job_id where t.archived = 0 and t.status = 'open'")) {
    const who = btrim(t.assignee).toLowerCase(), theirs = !!name && who === name;
    if (theirs && t.updated_at > now - 60 * DAY) all.push({ event: "task_assigned", key: `${t.id}:${t.assignee.toLowerCase()}`, title: t.title, body: t.service, link: ofJob(t.job_id, "tasks"), at: t.updated_at });
    // One that nobody has is of the owner.
    if ((theirs || (!who && mine)) && t.due !== null && t.due <= days(s.dueSoonDays) && t.due >= days(-30)) all.push({ event: "task_due", key: `${t.id}:${t.due}`, title: t.title, body: t.service, link: ofJob(t.job_id, "tasks", { due: t.due, overdue: t.due < today }), at: now });
  }
  for (const m of store.all<{ id: string; job_id: string; name: string; body: string; created_at: number }>("select id, job_id, name, body, created_at from messages where side = 'client' and created_at > ?", now - 30 * DAY)) all.push({ event: "client_message", key: m.id, title: m.name || "Cliente", body: m.body, link: ofJob(m.job_id, "messages"), at: m.created_at });
  for (const v of store.all<{ id: string; quote_id: string; status: string; revision: number; created_at: number; title: string }>("select v.id, v.quote_id, v.status, v.revision, v.created_at, q.title from quote_versions v join quotes q on q.id = v.quote_id where v.status in ('accepted', 'changes_requested') and v.created_at > ?", now - 90 * DAY))
    all.push({ event: v.status === "accepted" ? "quote_accepted" : "quote_changes", key: `${v.id}:${v.status}:${v.revision}`, title: v.title, body: "", link: { tab: "quotes", estimacionPrivada: v.quote_id }, at: v.created_at });
  for (const a of store.all<{ id: string; amount_cents: number; created_at: number; title: string }>("select a.id, a.amount_cents, a.created_at, c.title from allocations a join charges c on c.id = a.charge_id where a.voided_at is null and a.created_at > ?", now - 30 * DAY))
    all.push({ event: "invoice_paid", key: a.id, title: a.title, body: String(a.amount_cents), link: { tab: "pro_billing", amountCents: a.amount_cents }, at: a.created_at });
  // The installments of the plans: the late ones, after the days of grace that each one gives; the ones about to be due, only to the owner.
  const ofPlan = (job: string, due: string, left: number) => ofJob(job, "costs", { due, amountCents: left });
  for (const { plan, job, state } of plansOpen(ctx, days(-s.overdueGraceDays))) for (const i of state.items) if (i.status === "overdue") all.push({ event: "invoice_overdue", key: `${plan.id}:${i.seq}:${i.dueDate}`, title: short(job.service, 200), body: i.dueDate!, link: ofPlan(job.id, i.dueDate!, i.amountCents - i.appliedCents), at: now });
  if (mine) for (const { plan, job, state } of plansOpen(ctx)) for (const i of state.items) if ((i.status === "pending" || i.status === "partial") && i.dueDate !== null && i.dueDate >= today && i.dueDate <= days(s.dueSoonDays)) all.push({ event: "payment_plan_due", key: `${plan.id}:${plan.revision}:${i.seq}:${i.dueDate}`, title: short(job.service, 200), body: i.dueDate, link: ofPlan(job.id, i.dueDate, i.amountCents - i.appliedCents), at: now });
  // Work was done yesterday and nobody wrote the day down. The daily logs are not in the object yet: a business that has them waits.
  if (mine) {
    const day = days(-1), from = instant(`${day}T00:00:00-06:00`)!;
    for (const j of store.all<{ id: string; service: string; client_name: string }>("select id, service, client_name from jobs j where cancelled = 0 and (exists(select 1 from time_entries e where e.job_id = j.id and e.day = ?1) or exists(select 1 from timers t where t.job_id = j.id and t.started_at >= ?2 and t.started_at < ?3) or exists(select 1 from events h join job_tasks t on t.id = h.entity_id where h.entity = 'job_task' and h.action = 'complete' and h.at >= ?2 and h.at < ?3 and t.job_id = j.id))", day, from, from + DAY))
      all.push({ event: "daily_log_missing", key: `${j.id}:${day}`, title: j.service, body: j.client_name, link: ofJob(j.id, "updates", { date: day }), at: now });
  }
  return all;
}
/** Each thing is told once: what is there already stays as it was, read or not. */
function sync(ctx: Context): Settings {
  const s = settingsOf(ctx);
  for (const f of found(ctx, s)) if (s.prefs[f.event].inApp && f.title && !ctx.store.one("select 1 x from notices where person = ? and event = ? and source_key = ?", me(ctx), f.event, f.key))
    ctx.store.insert("notices", { id: crypto.randomUUID(), person: me(ctx), event: f.event, source_key: f.key, title: short(f.title, 200), body: short(f.body, 400), link: JSON.stringify(f.link), draft: s.prefs[f.event].email ? 1 : 0, created_at: Math.min(f.at, ctx.now), read_at: null });
  return s;
}
const unread = (ctx: Context) => ctx.store.one<{ n: number }>("select count(*) n from notices where person = ? and read_at is null", me(ctx))!.n;
type Notice = { id: string; event: string; title: string; body: string; link: string; draft: number; created_at: number; read_at: number | null };
const out = (n: Notice) => ({ id: n.id, event: n.event, title: n.title, body: n.body, link: JSON.parse(n.link) as unknown, createdAt: iso(n.created_at), read: n.read_at !== null, emailDraft: n.draft === 1 });
/** `run`: how many it changed. The answer says how the list is now. */
const mark = (action: string, run: (ctx: Context, args: Args) => number) => (ctx: Context, args: Args) => { const changed = run(ctx, args); return { action, changed, unread: unread(ctx), settings: settingsOf(ctx) }; };
const marked = (ctx: Context, args: Args, read: boolean): number => {
  only(args, ["ids"], "Invalid ids"); if (!Array.isArray(args.ids) || !args.ids.length) return refuse("22023", "Invalid ids"); let changed = 0;
  for (const id of someIds(args.ids, MOST)) if (ctx.store.one(`select 1 x from notices where person = ? and id = ? and read_at is ${read ? "" : "not "}null`, me(ctx), id)) { ctx.store.run("update notices set read_at = ? where id = ?", read ? ctx.now : null, id); changed++; }
  return changed;
};
const flags = (v: unknown): Flags => (isObject(v) && Object.entries(v).every(([k, on]) => isEvent(k) && typeof on === "boolean") ? (v as Flags) : refuse("22023", "Invalid preference")), every = (v: string | undefined): Flags => { const said = JSON.parse(v ?? "{}") as Flags; return Object.fromEntries(EVENTS.map((e) => [e, said[e] ?? false])); };
/** What each one would like to receive outside the site, by event: it is kept, and nothing is sent. */
const channelsOf = (ctx: Context) => { const c = ctx.store.one<{ whatsapp: string; revision: number }>("select whatsapp, revision from notice_channels where person = ?", me(ctx)); return { revision: c?.revision ?? 0, delivery: "stored_not_sent", whatsapp: every(c?.whatsapp) }; };
const extrasOf = (ctx: Context) => { const c = ctx.store.one<{ digest: string; push: string; revision: number }>("select digest, push, revision from notice_extras where person = ?", me(ctx)); return { revision: c?.revision ?? 0, delivery: "stored_not_sent", digest: every(c?.digest), push: every(c?.push) }; };

const SEE = ["GET", "/api/pro/notifications"] as const, WRITE = ["POST", "/api/pro/notifications"] as const, CHANNELS = "/api/pro/notification-channels", EXTRAS = "/api/pro/notification-extras";
export const notices = commands({
  "notices.page": { write: false, route: SEE, run(ctx, args) {
    only(args, ["after", "view"], "Invalid notification query"); const { view, after } = args; if (view !== "unread" && view !== "all") refuse("22023", "Invalid notification query");
    const at = after === null ? null : isObject(after) && Object.keys(after).sort().join() === "at,id" && isId(after.id) ? instant(after.at) : null; if (after !== null && at === null) refuse("22023", "Invalid cursor");
    const settings = sync(ctx), rows = ctx.store.all<Notice>(`select * from notices where person = ?1 and (?2 = 'all' or read_at is null) and (?3 is null or created_at < ?3 or (created_at = ?3 and id < ?4)) order by created_at desc, id desc limit ${PAGE + 1}`, me(ctx), view as string, at, after === null ? null : ((after as { id: string }).id)), items = rows.slice(0, PAGE).map(out), last = items.at(-1), hasMore = rows.length > PAGE;
    return { items, unread: unread(ctx), hasMore, next: hasMore ? { at: last!.createdAt, id: last!.id } : null, settings };
  } },
  "notices.count": { write: false, route: SEE, run(ctx, args) { only(args, [], "Invalid notification query"); sync(ctx); return { unread: unread(ctx) }; } },
  "notices.read": { write: true, route: WRITE, run: mark("read", (ctx, args) => marked(ctx, args, true)) },
  "notices.unread": { write: true, route: WRITE, run: mark("unread", (ctx, args) => marked(ctx, args, false)) },
  "notices.read_all": { write: true, route: WRITE, run: mark("read_all", (ctx, args) => { only(args, [], "Invalid action"); const n = unread(ctx); ctx.store.run("update notices set read_at = ? where person = ? and read_at is null", ctx.now, me(ctx)); return n; }) },
  "notices.settings": { write: true, route: WRITE, run: mark("settings", (ctx, args) => { only(args, ["dueSoonDays", "overdueGraceDays", "prefs", "revision"], "Invalid settings"); saveSettings(ctx, args); return 1; }) },
  "notices.channels": { write: false, route: ["GET", CHANNELS], run(ctx, args) { only(args, [], "Invalid channels"); return channelsOf(ctx); } },
  /** The three ways of one event at once: the first two are the settings of before. */
  "notices.save_channels": { write: true, route: ["POST", CHANNELS], run(ctx, args) {
    only(args, ["channelRevision", "dueSoonDays", "overdueGraceDays", "prefs", "revision"], "Invalid channels"); const { channelRevision, prefs, ...rest } = args; if (!isRevision(channelRevision) || !isObject(prefs)) return refuse("22023", "Invalid channels");
    const base: Args = {}, whatsapp: Args = {}; for (const [k, v] of Object.entries(prefs)) { if (!isEvent(k) || !isObject(v) || Object.keys(v).sort().join() !== "email,inApp,whatsapp" || typeof v.whatsapp !== "boolean") return refuse("22023", "Invalid preference"); base[k] = { inApp: v.inApp, email: v.email }; whatsapp[k] = v.whatsapp; }
    if (channelsOf(ctx).revision !== channelRevision) refuse("40001", "Channels changed"); const settings = saveSettings(ctx, { ...rest, prefs: base });
    ctx.store.run("insert into notice_channels(person, whatsapp, revision, updated_at) values(?, ?, 1, ?) on conflict(person) do update set whatsapp = excluded.whatsapp, revision = revision + 1, updated_at = excluded.updated_at", me(ctx), JSON.stringify(whatsapp), ctx.now); return { settings, channels: channelsOf(ctx) };
  } },
  "notices.extras": { write: false, route: ["GET", EXTRAS], run(ctx, args) { only(args, [], "Invalid preferences"); return extrasOf(ctx); } },
  "notices.save_extras": { write: true, route: ["POST", EXTRAS], run(ctx, args) {
    only(args, ["digest", "push", "revision"], "Invalid preferences"); const digest = flags(args.digest), push = flags(args.push); if (!isRevision(args.revision)) refuse("22023", "Invalid preferences"); if (extrasOf(ctx).revision !== args.revision) refuse("40001", "Preferences changed");
    ctx.store.run("insert into notice_extras(person, digest, push, revision, updated_at) values(?, ?, ?, 1, ?) on conflict(person) do update set digest = excluded.digest, push = excluded.push, revision = revision + 1, updated_at = excluded.updated_at", me(ctx), JSON.stringify(digest), JSON.stringify(push), ctx.now); return extrasOf(ctx);
  } },
});
