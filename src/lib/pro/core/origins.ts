import { commands, event, type Args, type Context } from "./command";
import { refuse } from "./errors";
import { btrim, day, isId, isObject, isPlain, isRevision, only, size, uuid } from "./input";
import { createLead, progressOf } from "./leads";
import { canAdvance, canWrite, entity, itemOf, kindOf, listLeads, past, sourcesOf, within, type Kind } from "./opportunity";
import { dayInCostaRica, iso, token } from "./store";

// Where the opportunities come from: the channels, the ones of the site and the ones that a business adds, and the channel of each one (pro_lead_origin_*).

/** The names of the database; the screens say them in the language of the person. The second one is only to search and not to repeat. */
const BUILTIN: Record<string, [name: string, alias: string]> = { direct: ["Direct", "Contacto directo"], referral: ["Referral", "Recomendación"], website: ["Website", "Sitio web"], social: ["Social media", "Redes sociales"], advertising: ["Advertising", "Publicidad"], other: ["Other", "Otro"] };
type Row = { id: string; name: string | null; archived: number; revision: number; created_at: number; updated_at: number };
type Channel = { id: string; name: string; customName: boolean; builtin: boolean; archived: boolean; revision: number; createdAt: string | null; updatedAt: string | null };
export function channels(ctx: Context): Channel[] {
  const rows = new Map(ctx.store.all<Row>("select * from channels").map((r) => [r.id, r]));
  return [...new Set([...Object.keys(BUILTIN), ...rows.keys()])].sort().map((id) => {
    const r = rows.get(id);
    return { id, name: r?.name ?? BUILTIN[id][0], customName: !!r && r.name !== null, builtin: id in BUILTIN, archived: r?.archived === 1, revision: r?.revision ?? 0, createdAt: r ? iso(r.created_at) : null, updatedAt: r ? iso(r.updated_at) : null };
  });
}
const channelOf = (ctx: Context, id: unknown) => channels(ctx).find((c) => c.id === id) ?? null;
export const aliases = (id: string, name: string, custom: boolean) => [btrim(name).toLowerCase(), ...(custom || !(id in BUILTIN) ? [] : [BUILTIN[id][1].toLowerCase()])];

type Origin = { channel_id: string | null; revision: number; updated_at: number };
const originRow = (ctx: Context, kind: Kind, id: string) => ctx.store.one<Origin>("select channel_id, revision, updated_at from lead_origins where kind = ? and lead_id = ?", kind, id);
export function originOf(ctx: Context, kind: Kind, id: unknown) {
  const item = itemOf(ctx, kind, id), o = originRow(ctx, kind, item.id);
  return { kind, id: item.id, entryKind: kind === "manual" ? "manual" : "contratacr", channel: channelOf(ctx, o?.channel_id), legacyLabel: item.kind === "manual" ? item.manual.sourceLabel : "", revision: o?.revision ?? 0, updatedAt: o ? iso(o.updated_at) : null, canWrite: canWrite(ctx, item) };
}
/** One that can be chosen, as whoever asks saw it. */
export function chosen(ctx: Context, id: unknown, revision: unknown): Channel {
  if (typeof id !== "string" || !(id in BUILTIN || isId(id)) || !isRevision(revision)) refuse("22023", "Invalid channel");
  const c = channelOf(ctx, id);
  return !c || c.archived || c.revision !== revision ? refuse("40001", "Choose a current active channel") : c;
}
export function setOrigin(ctx: Context, action: "assign" | "clear", kind: Kind, id: string, revision: unknown, pick: () => string | null) {
  const before = originOf(ctx, kind, id);
  if (!before.canWrite || before.revision !== revision) refuse("40001", "Lead attribution changed or is read-only");
  ctx.store.run("insert into lead_origins(kind, lead_id, channel_id, revision, updated_at) values(?, ?, ?, 1, ?) on conflict(kind, lead_id) do update set channel_id = excluded.channel_id, revision = revision + 1, updated_at = excluded.updated_at", kind, id, pick(), ctx.now);
  const origin = originOf(ctx, kind, id);
  event(ctx, action, entity(kind, "_origin"), id, before, origin, ctx.id);
  return { type: "origin", action, origin, before };
}
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/;
function setChannel(ctx: Context, args: Args, action: "channel_create" | "channel_rename" | "channel_archive" | "channel_restore") {
  const naming = action === "channel_create" || action === "channel_rename", { channelId: id, revision } = args, { store, now } = ctx;
  only(args, naming ? ["channelId", "name", "revision"] : ["channelId", "revision"], "Invalid action fields");
  if (!canAdvance(revision) || typeof id !== "string" || !(id in BUILTIN || isId(id)) || (naming && (typeof args.name !== "string" || !btrim(args.name) || size(btrim(args.name)) > 80 || CONTROL.test(btrim(args.name))))) return refuse("22023", "Invalid channel");
  const before = channelOf(ctx, id);
  if (action === "channel_create") { if (revision !== 0 || before) refuse("40001", "Channel identity exists"); }
  else if (!before || before.revision !== revision) refuse("40001", "Channel changed");
  else if (action === "channel_restore") { if (!before.archived) refuse("22023", "Channel is not archived"); }
  else if (before.archived) refuse("40001", "Restore the channel before changing it");
  const name = naming ? btrim(args.name as string) : before!.name, custom = naming || before!.customName;
  if (action !== "channel_archive") { const ours = aliases(id, name, custom); if (channels(ctx).some((c) => c.id !== id && !c.archived && aliases(c.id, c.name, c.customName).some((a) => ours.includes(a)))) refuse("40001", "An active channel already uses this name"); }
  store.run("insert into channels(id, name, archived, revision, created_at, updated_at) values(?, ?, ?, ?, ?, ?) on conflict(id) do update set name = excluded.name, archived = excluded.archived, revision = excluded.revision, updated_at = excluded.updated_at", id, custom ? name : null, action === "channel_archive" ? 1 : 0, revision + 1, now, now);
  return { type: "channel", action, channel: channelOf(ctx, id), before };
}
export const originRows = (ctx: Context) => new Map(ctx.store.all<Origin & { kind: string; lead_id: string }>("select * from lead_origins order by kind, lead_id").map((o) => [`${o.kind}:${o.lead_id}`, o]));
/** The opportunities with their channel, or only those of one. */
function listed(ctx: Context, args: Args, progress: boolean) {
  within(args, ["status", "stageId", "q", "channelId", "after", "snapshot"]);
  const { channelId = null, ...rest } = args;
  if ((rest.after ?? null) === null !== ((rest.snapshot ?? null) === null) || (channelId !== null && channelId !== "unspecified" && !channelOf(ctx, channelId))) refuse("22023", "Invalid attribution filter");
  const rows = originRows(ctx);
  return listLeads(ctx, rest, (kind, id) => channelId === null || (rows.get(`${kind}:${id}`)?.channel_id ?? "unspecified") === channelId, [channelId, channels(ctx), [...rows.values()]], progress);
}
/** How many came from each channel between two days, and how many of them were won. */
function counted(ctx: Context, args: Args, progress: boolean) {
  within(args, ["status", "stageId", "q", "from", "to", "after", "snapshot"]);
  const { status = "active", stageId = null, q = "", after = null, snapshot = null } = args, from = day(args.from ?? null), to = day(args.to ?? null), { all, sources } = sourcesOf(ctx, status, q, stageId, undefined, progress);
  if ((after === null) !== (snapshot === null) || [from, to].some((d) => d !== null && (d < "1900-01-01" || d > "2100-12-31")) || (from !== null && to !== null && from > to)) refuse("22023", "Invalid metrics query");
  const rows = originRows(ctx), none = () => ({ manual: 0, request: 0, total: 0, won: 0 }), totals = none(), by = new Map([["unspecified", none()]]);
  const some = sources.filter((s) => (stageId === null || s.stage === stageId) && (from === null || dayInCostaRica(s.at) >= from) && (to === null || dayInCostaRica(s.at) <= to));
  for (const s of some) {
    const id = rows.get(`${s.kind}:${s.id}`)?.channel_id ?? "unspecified", n = by.get(id) ?? none(); by.set(id, n);
    for (const c of [n, totals]) { c[s.kind]++; c.total++; if (s.stage === "won") c.won++; }
  }
  const ids = ["unspecified", ...[...by.keys()].filter((id) => id !== "unspecified").sort()], fingerprint = token([status, stageId, q, from, to, all, channels(ctx), [...rows.values()], some]), at = after === null ? -1 : ids.indexOf(after as string);
  if (after !== null && (snapshot !== fingerprint || at < 0)) refuse("40001", "Metrics changed");
  const page = ids.slice(at + 1, at + 21);
  return { fingerprint, items: page.map((id) => ({ channel: id === "unspecified" ? null : channelOf(ctx, id), ...by.get(id)! })), totals, nextCursor: ids.length > at + 21 ? page[19] : null };
}
const PROGRESS = ["GET", "/api/pro/lead-commercial-progress"] as const, READ = ["GET", "/api/pro/lead-origins"] as const, WRITE = ["POST", "/api/pro/lead-origins"] as const;

export const origins = commands({
  "origins.channels": { write: false, route: READ, run(ctx, args) {
    within(args, ["status", "q", "after", "snapshot"]);
    const { status = "active", q = "", after = null, snapshot = null } = args;
    if ((status !== "active" && status !== "archived") || !isPlain(q, 100) || (after === null) !== (snapshot === null)) return refuse("22023", "Invalid channel query");
    const text = btrim(q).toLowerCase(), all = channels(ctx).filter((c) => c.archived === (status === "archived") && (!text || aliases(c.id, c.name, c.customName).some((a) => a.includes(text)))), fingerprint = token([status, q, all]);
    if (after !== null && (snapshot !== fingerprint || !all.some((c) => c.id === after))) refuse("40001", "Channels changed");
    const rows = all.filter((c) => after === null || c.id > (after as string));
    return { fingerprint, items: rows.slice(0, 20), nextCursor: rows.length > 20 ? rows[19].id : null };
  } },
  "origins.read": { write: false, route: READ, run(ctx, all) {
    const { kind, rest } = kindOf(all); only(rest, ["id"], "Invalid lead");
    const origin = originOf(ctx, kind, rest.id), h = past(ctx, entity(kind, "_origin"), origin.id, null);
    return { origin, history: h.items, nextCursor: h.nextCursor };
  } },
  "origins.history": { write: false, route: READ, run(ctx, all) { const { kind, rest } = kindOf(all); within(rest, ["id", "after"]); return past(ctx, entity(kind, "_origin"), itemOf(ctx, kind, rest.id).id, rest.after); } },
  "origins.many": { write: false, route: READ, run(ctx, args) {
    only(args, ["refs"], "Invalid references");
    const { refs } = args;
    if (!Array.isArray(refs) || refs.length > 20 || refs.some((r) => !isObject(r) || Object.keys(r).sort().join() !== "id,kind") || new Set(refs.map((r) => `${r.kind}:${r.id}`)).size !== refs.length) return refuse("22023", "Invalid references");
    return { items: refs.map((r: Args) => originOf(ctx, kindOf(r).kind, r.id)) };
  } },
  "origins.channel": { write: false, route: READ, run(ctx, args) { only(args, ["channelId"], "Invalid channel"); return { channel: channelOf(ctx, args.channelId) }; } },
  "origins.list": { write: false, route: READ, run(ctx, args) { const page = listed(ctx, args, false); return { page, context: page.items.map((i) => originOf(ctx, i.kind, i.id)) }; } },
  "origins.metrics": { write: false, route: READ, run: (ctx, args) => counted(ctx, args, false) },
  // The same two, with the stage where the ones of the business go by themselves.
  "progress.list": { write: false, route: PROGRESS, run(ctx, args) { const page = listed(ctx, args, true); return { page, stages: page.items.map((i) => progressOf(ctx, i.kind, i.id)), context: page.items.map((i) => originOf(ctx, i.kind, i.id)) }; } },
  "progress.metrics": { write: false, route: PROGRESS, run: (ctx, args) => counted(ctx, args, true) },
  "origins.create_channel": { write: true, route: WRITE, run: (ctx, args) => setChannel(ctx, args, "channel_create") },
  "origins.rename_channel": { write: true, route: WRITE, run: (ctx, args) => setChannel(ctx, args, "channel_rename") },
  "origins.archive_channel": { write: true, route: WRITE, run: (ctx, args) => setChannel(ctx, args, "channel_archive") },
  "origins.restore_channel": { write: true, route: WRITE, run: (ctx, args) => setChannel(ctx, args, "channel_restore") },
  "origins.assign": { write: true, route: WRITE, run(ctx, all) {
    const { kind, rest: a } = kindOf(all); only(a, ["channelId", "channelRevision", "id", "revision"], "Invalid action fields");
    if (!canAdvance(a.revision) || !isRevision(a.channelRevision) || typeof a.channelId !== "string" || !(a.channelId in BUILTIN || isId(a.channelId))) refuse("22023", "Invalid channel");
    return setOrigin(ctx, "assign", kind, uuid(a.id), a.revision, () => chosen(ctx, a.channelId, a.channelRevision).id);
  } },
  "origins.clear": { write: true, route: WRITE, run(ctx, all) {
    const { kind, rest: a } = kindOf(all); only(a, ["id", "revision"], "Invalid action fields");
    if (!canAdvance(a.revision)) refuse("22023", "Invalid origin action");
    return setOrigin(ctx, "clear", kind, uuid(a.id), a.revision, () => null);
  } },
  /** The opportunity and where it came from, or neither. */
  "origins.create_lead": { write: true, route: ["POST", "/api/pro/lead-origin-create"], run(ctx, args) {
    // The screens send a key for the opportunity inside too: it is only kept, for whoever asks what was sent.
    only(args, "leadActionId" in args ? ["channel", "lead", "leadActionId"] : ["channel", "lead"], "Invalid combined creation"); if ("leadActionId" in args) uuid(args.leadActionId);
    const { lead, channel } = args;
    if (!isObject(lead) || lead.revision !== 0 || (channel !== null && (!isObject(channel) || Object.keys(channel).sort().join() !== "id,revision"))) return refuse("22023", "Invalid combined creation");
    const c = channel === null ? null : chosen(ctx, (channel as Args).id, (channel as Args).revision), made = createLead(ctx, lead);
    const origin = c && setOrigin(ctx, "assign", "manual", made.item.id, 0, () => c.id);
    if (!canWrite(ctx, made.item)) refuse("40001", "Lead became read-only");
    return { action: "create_lead", lead: made, origin };
  } },
});
