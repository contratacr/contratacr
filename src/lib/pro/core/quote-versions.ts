import { announce, commands, type Args, type Context } from "./command";
import { refuse } from "./errors";
import { btrim, ids, isPlain, isRevision, omit, only, size, uuid } from "./input";
import { jobOf } from "./jobs";
import { within } from "./opportunity";
import { entitled } from "./permissions";
import { newLinkCode } from "./quote-code";
import { continueInJob } from "./quote-jobs";
import { quoteOf, type Issuer, type Line, type Quote, type Snapshot } from "./quotes";
import { requestOf } from "./requests";
import { dayInCostaRica, iso, token } from "./store";
import { pageOf } from "./work";

// What was shared of a quote and what was answered (pro_private_estimate_publication_*, pro_estimate_link_* and pro_estimate_business_answer). A version is what the client
// sees, word by word, and is not rewritten: another one takes its place. It is answered by an account of the site, by whoever has its link, or by the business, which
// writes down what its client told it. The codes that were claimed with an e-mail are not here: the link took their place.

type Status = "awaiting_claim" | "shared" | "changes_requested" | "accepted" | "declined" | "withdrawn" | "superseded";
export type Version = { id: string; quote_id: string; version: number; quote_revision: number; client_id: string; content: string; hash: string; code: string | null; email: string | null; revision: number; status: Status; recipient: string | null; created_at: number };
type Answer = { id: string; version_id: string; answer: "accepted" | "declined"; source: "link" | "business"; method: string | null; name: string | null; at: number };
export type Content = { title: string; currency: string; validUntil: string | null; notes: string; issuer: Omit<Issuer, "issuerActivity">; customer: Pick<Snapshot, "name" | "tradeName" | "identification" | "address">; lines: Omit<Line, "unitCostCents" | "catalogProductId">[]; subtotalCents: number; discountCents: number; taxCents: number; totalCents: number };
export type Side = "owner" | "client";
const OPEN: Status[] = ["awaiting_claim", "shared", "changes_requested"], isOpen = (v: Version) => OPEN.includes(v.status);
export const versionOf = (ctx: Context, id: string) => ctx.store.one<Version>("select * from quote_versions where id = ?", id);
const contentOf = (v: Version) => JSON.parse(v.content) as Content;
const live = (ctx: Context, id: string) => ctx.store.one<Answer>("select * from quote_answers where version_id = ? and undone_at is null", id);

/** What the client sees: neither what a line costs the business, nor its catalogue, nor how to reach the client. */
function contentNow(q: Quote): Content {
  const issuer = omit(JSON.parse(q.issuer) as Issuer, "issuerActivity"), { name, tradeName, identification, address } = JSON.parse(q.client) as Snapshot;
  return {
    title: q.title, currency: q.currency, validUntil: q.valid_until, notes: q.notes, issuer, customer: { name, tradeName, identification, address },
    lines: (JSON.parse(q.lines) as Line[]).map((l) => omit(l, "unitCostCents", "catalogProductId")), subtotalCents: q.subtotal_cents, discountCents: q.discount_cents, taxCents: q.tax_cents, totalCents: q.total_cents,
  };
}
const headOut = (v: Version, side: Side) => ({ publicationId: v.id, estimateId: side === "owner" ? v.quote_id : null, version: v.version, estimateRevision: v.quote_revision, contentHash: v.hash, revision: v.revision, status: v.status, recipientBound: v.recipient !== null, createdAt: iso(v.created_at) });
const out = (v: Version, side: Side) => ({ ...headOut(v, side), content: contentOf(v) });

export type Said = { status: Status; action: string; side: Side; person: string; note?: string; recipient?: string | null; id?: string };
/** A version goes on: what it is now, and one line of its history, which has its number. */
function moved(ctx: Context, v: Version, to: Said): Version {
  if (v.revision >= 2147483647) refuse("40001", "Publication revision exhausted");
  ctx.store.run("update quote_versions set status = ?, recipient = ?, revision = revision + 1 where id = ?", to.status, to.recipient === undefined ? v.recipient : to.recipient, v.id);
  ctx.store.insert("quote_events", { version_id: v.id, revision: v.revision + 1, id: to.id ?? crypto.randomUUID(), action: to.action, side: to.side, person: to.person, note: to.note ?? "", at: ctx.now });
  const now = versionOf(ctx, v.id)!; tell(ctx, now); return now;
}
/** The list of a person crosses businesses, so the index outside knows which one holds each quote that their account was given, and nothing of what it says. */
function tell(ctx: Context, v: Version) {
  const account = quoteOf(ctx, v.quote_id)!.recipient;
  if (account !== null && v.recipient === account) announce(ctx, "quote", v.id, { client: account, status: v.status, made: v.created_at });
}
const notice = (ctx: Context, to: string, action: string, v: Version) => announce(ctx, "notice", to, { kind: "quote", action, quote: v.id });

/** Another version of what was saved; the one that was waiting is no longer valid. `recorded`: it was already accepted, outside. */
export function putVersion(ctx: Context, q: Quote, how: { id: string; action: string; recipient: string | null; code?: string; email?: string | null; recorded?: { note: string } }): Version {
  const { store, now } = ctx, me = ctx.session.person.id, all = store.all<Version>("select * from quote_versions where quote_id = ? order by version", q.id);
  if (all.some((v) => v.status === "accepted")) refuse("40001", "Accepted version is immutable");
  if (store.one("select 1 x from quote_versions where id = ?", how.id)) refuse("40001", "Publication identity reused");
  for (const v of all.filter(isOpen)) moved(ctx, v, { status: "superseded", action: "supersede", side: "owner", person: me, id: how.action });
  const content = JSON.stringify(contentNow(q)), last = all[all.length - 1], version = (last?.version ?? 0) + 1, recorded = how.recorded;
  store.insert("quote_versions", {
    id: how.id, quote_id: q.id, version, quote_revision: q.revision, client_id: q.client_id, content, hash: token(content) + token([version, content]), code: how.code ?? null, email: how.email ?? null, revision: recorded ? 2 : 1,
    status: recorded ? "accepted" : how.recipient === null ? "awaiting_claim" : "shared", recipient: how.recipient, created_at: Math.max(now, (last?.created_at ?? 0) + 1),
  });
  for (const [n, [action, note]] of (recorded ? [["publish", ""], ["record_acceptance", recorded.note]] : [["publish", ""]]).entries()) store.insert("quote_events", { version_id: how.id, revision: n + 1, id: how.action, action, side: "owner", person: me, note, at: now });
  const v = versionOf(ctx, how.id)!; tell(ctx, v); return v;
}

// ---- To whom
/** Somebody with an account who agreed on something with the business, whose job is of the client of the quote. */
type Linked = { id: string; client: string; client_name: string };
function linkedTo(ctx: Context, q: Quote): Linked[] {
  return ctx.store.all<Linked & { job_id: string }>("select r.id, r.client, r.client_name, r.job_id from requests r join jobs j on j.id = r.job_id where r.status in ('confirmed', 'completed') and j.client_id = ? and (j.booking_person = r.client or (r.origin = 'project_invite' and j.booking_person is null)) and j.cancelled = 0 order by r.id", q.client_id)
    .filter((r) => q.source_kind !== "work" || q.source_id === r.job_id).map(({ id, client, client_name }) => ({ id, client, client_name }));
}
/** The account that a quote is given to is one, for good. */
function recipientIn(ctx: Context, q: Quote, v: unknown): string {
  const { kind, ...to } = (v ?? {}) as Args;
  if (kind === "existing") { only(to, ["recipientId"], "Invalid recipient"); return q.recipient !== null && to.recipientId === q.recipient ? q.recipient : refuse("40001", "Recipient changed"); }
  if (kind !== "linked") return refuse("22023", "Invalid recipient");
  only(to, ["recipientId", "requestId"], "Invalid recipient"); const person = uuid(to.recipientId), request = uuid(to.requestId);
  if (!linkedTo(ctx, q).some((r) => r.id === request && r.client === person) || person === ctx.owner || (q.recipient !== null && q.recipient !== person)) refuse("40001", "Recipient binding changed");
  if (q.recipient === null) ctx.store.run("update quotes set recipient = ?, recipient_client = ?, recipient_request = ? where id = ?", person, q.client_id, request, q.id);
  return person;
}
/** The one that is saved, as whoever asks saw it. */
export function savedOne(ctx: Context, args: Args, code: "P0002" | "42501" = "P0002"): Quote {
  const id = uuid(args.estimateId); if (!isRevision(args.estimateRevision)) refuse("22023", "Invalid quote identity");
  const q = quoteOf(ctx, id) ?? refuse(code, "Estimate unavailable");
  return q.archived || q.revision !== args.estimateRevision ? refuse("40001", "Saved draft changed") : q;
}

// ---- Answers
const expired = (ctx: Context, v: Version) => { const until = contentOf(v).validUntil; return until !== null && until < dayInCostaRica(ctx.now); };
/** The one that somebody answers, as they saw it. */
function answering(ctx: Context, args: Args, side: Side, more: string[] = []): Version {
  only(args, ["contentHash", "publicationId", "revision", ...more], "Invalid response fields");
  const v = versionOf(ctx, uuid(args.publicationId)) ?? refuse("P0002", "Publication unavailable");
  if (side === "client" && (v.recipient !== ctx.session.person.id || !entitled(ctx.session.owner, ctx.now))) refuse("42501", "Forbidden");
  if (!isRevision(args.revision) || v.revision !== args.revision || v.hash !== args.contentHash) refuse("40001", "Published version changed");
  if (!isOpen(v)) refuse("40001", "Publication already resolved");
  if (side === "client" && expired(ctx, v)) refuse("40001", "Publication expired");
  return v;
}
const noteIn = (v: unknown): string => (isPlain(v, 16_000) && btrim(v) && size(btrim(v)) <= 1000 ? btrim(v) : refuse("22023", "Invalid change note"));
/** What a person answers from their account. */
function fromAccount(ctx: Context, args: Args, action: "accept" | "decline" | "request_changes") {
  const asks = action === "request_changes", v = answering(ctx, args, "client", asks ? ["note"] : []), status = asks ? "changes_requested" : action === "accept" ? "accepted" : "declined";
  const after = moved(ctx, v, { status, action, side: "client", person: ctx.session.person.id, id: ctx.id, note: asks ? noteIn(args.note) : "" });
  notice(ctx, ctx.owner, status, after);
  if (action === "accept") continueInJob(ctx, after);
  return { action, publication: out(after, "client") };
}
/** Without an account: whoever answered is nobody of the site, so the version is of an id made for this answer, as in the database. */
function answered(ctx: Context, v: Version, how: Pick<Answer, "answer" | "source" | "method" | "name">) {
  ctx.store.insert("quote_answers", { id: crypto.randomUUID(), version_id: v.id, ...how, at: ctx.now });
  const guest = crypto.randomUUID(); moved(ctx, v, { status: how.answer, action: how.answer === "accepted" ? "accept" : "decline", side: "client", person: guest, recipient: guest });
}
const answerOut = (a: Answer | undefined) => (a ? { answer: a.answer, source: a.source, method: a.method, name: a.name, at: iso(a.at) } : null);
const METHODS = ["whatsapp", "phone", "in_person", "other"], no = (reason: string) => ({ ok: false, reason });
/** Only one line, without what cannot be seen (quote_answer_name). */
const nameIn = (v: unknown) => btrim((typeof v === "string" ? v : "").replace(/[\u0000-\u001f\u007f-\u009f]/g, " ").replace(/\s+/g, " "));

// ---- Pages
const ORDER = "order by v.created_at desc, v.id desc";
const lineOut = (v: Version, side: Side) => { const { title, currency, totalCents } = contentOf(v); return { ...headOut(v, side), title, currency, totalCents }; };
function listed(ctx: Context, all: Version[], after: unknown, side: Side) {
  const at = after === null ? -1 : all.findIndex((v) => v.id === uuid(after)); if (after !== null && at < 0) refuse("40001", "Cursor changed");
  const { rows, nextCursor } = pageOf(all.slice(at + 1));
  return { items: rows.map((v) => lineOut(v, side)), nextCursor };
}
function pastOf(ctx: Context, v: Version, after: unknown) {
  const all = ctx.store.all<{ id: string; action: string; revision: number; side: Side; note: string; at: number }>("select id, action, revision, side, note, at from quote_events where version_id = ? order by revision desc", v.id);
  const at = after === null ? -1 : all.findIndex((e) => e.id === uuid(after)); if (after !== null && at < 0) refuse("40001", "History cursor changed");
  const { rows, nextCursor } = pageOf(all.slice(at + 1));
  return { items: rows.map((e) => ({ actionId: e.id, action: e.action, revision: e.revision, actorSide: e.side, note: e.note, at: iso(e.at) })), nextCursor };
}
const versionFor = (ctx: Context, id: unknown) => versionOf(ctx, uuid(id)) ?? refuse("P0002", "Publication unavailable");
const mine = (ctx: Context, id: unknown) => { const v = versionFor(ctx, id); return v.recipient === ctx.session.person.id ? v : refuse("42501", "Forbidden"); };

const SEE = ["GET", "/api/pro/private-estimate-publications"] as const, WRITE = ["POST", "/api/pro/private-estimate-publications"] as const, LINK = ["POST", "/api/pro/private-estimate-links"] as const;
export const quoteVersions = commands({
  /** Whether what is saved can be shared, and how. */
  "quotes.sharing": { write: false, route: SEE, run(ctx, args) {
    only(args, ["estimateId"], "Invalid quote"); const q = quoteOf(ctx, uuid(args.estimateId)) ?? refuse("P0002", "Quote unavailable"), accepted = !!ctx.store.one("select 1 x from quote_versions where quote_id = ? and status = 'accepted'", q.id);
    return { estimateId: q.id, estimateRevision: q.revision, recipientId: q.recipient, accepted, canPublish: !accepted && !q.archived, byLink: q.recipient === null };
  } },
  "quotes.recipients": { write: false, route: SEE, run(ctx, args) {
    within(args, ["estimateId", "after"]);
    const q = quoteOf(ctx, uuid(args.estimateId)) ?? refuse("P0002", "Quote unavailable"), all = linkedTo(ctx, q), { after = null } = args, at = after === null ? -1 : all.findIndex((r) => r.id === uuid(after));
    if (after !== null && at < 0) refuse("40001", "Binding cursor changed");
    const { rows, nextCursor } = pageOf(all.slice(at + 1));
    return { items: rows.map((r) => ({ requestId: r.id, recipientId: r.client, name: r.client_name })), nextCursor };
  } },
  "quotes.versions": { write: false, route: SEE, run(ctx, args) {
    within(args, ["estimateId", "after"]); const { estimateId = null, after = null } = args;
    return listed(ctx, estimateId === null ? ctx.store.all<Version>(`select * from quote_versions v ${ORDER}`) : ctx.store.all<Version>(`select * from quote_versions v where quote_id = ? ${ORDER}`, uuid(estimateId)), after, "owner");
  } },
  "quotes.version": { write: false, route: SEE, run(ctx, args) {
    only(args, ["publicationId"], "Invalid publication"); const v = versionFor(ctx, args.publicationId), a = live(ctx, v.id);
    return {
      publication: out(v, "owner"), side: "owner", canRespond: false, canWithdraw: isOpen(v), canRespondChanges: v.status === "changes_requested",
      // Whoever answered without an account has an id that is of nobody: it is not said.
      recipient: { recipientId: a ? null : v.recipient, email: v.email }, answerable: { code: v.code, answer: answerOut(a) },
    };
  } },
  "quotes.version_history": { write: false, route: SEE, run(ctx, args) { within(args, ["publicationId", "after"]); return pastOf(ctx, versionFor(ctx, args.publicationId), args.after ?? null); } },

  /** To somebody with an account: who agreed on something with the business, or whoever already had this quote. */
  "quotes.publish": { write: true, route: WRITE, run(ctx, args) {
    only(args, ["estimateId", "estimateRevision", "publicationId", "recipient"], "Invalid publish fields");
    const q = savedOne(ctx, args, "42501"), id = uuid(args.publicationId); if (q.recipient !== null && q.recipient_client !== q.client_id) refuse("40001", "Bound customer identity changed");
    const person = recipientIn(ctx, q, args.recipient), v = putVersion(ctx, q, { id, action: ctx.id, recipient: person });
    notice(ctx, person, "shared", v);
    return { action: "publish", publication: out(v, "owner") };
  } },
  /** By its link, to whoever the business sends it. What is saved has one link: asking for it again gives the same one. */
  "quotes.share": { write: true, route: LINK, run(ctx, args) {
    only(args, ["email", "estimateId", "estimateRevision"], "Invalid link"); const mail = args.email === null ? "" : isPlain(args.email, 1000) ? btrim(args.email).toLowerCase() : refuse("22023", "Invalid e-mail");
    if (mail && (size(mail) > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail))) refuse("22023", "Invalid e-mail");
    const q = savedOne(ctx, args), before = ctx.store.one<Version>("select * from quote_versions where quote_id = ? and quote_revision = ? and status = 'awaiting_claim' and code is not null", q.id, q.revision);
    if (before) { if (mail) ctx.store.run("update quote_versions set email = ? where id = ?", mail, before.id); return { publicationId: before.id, code: before.code, created: false }; }
    if (q.recipient !== null) refuse("40001", "Recipient has an account");
    const v = putVersion(ctx, q, { id: crypto.randomUUID(), action: crypto.randomUUID(), recipient: null, code: newLinkCode(ctx.owner), email: mail || null });
    return { publicationId: v.id, code: v.code, created: true };
  } },
  "quotes.withdraw": { write: true, route: WRITE, run(ctx, args) {
    const v = moved(ctx, answering(ctx, args, "owner"), { status: "withdrawn", action: "withdraw", side: "owner", person: ctx.session.person.id, id: ctx.id });
    return { action: "withdraw", publication: out(v, "owner") };
  } },
  "quotes.respond_changes": { write: true, route: WRITE, run(ctx, args) {
    const v = answering(ctx, args, "owner", ["note"]); if (v.status !== "changes_requested") refuse("42501", "Forbidden");
    const after = moved(ctx, v, { status: "changes_requested", action: "respond_changes", side: "owner", person: ctx.session.person.id, id: ctx.id, note: noteIn(args.note) });
    notice(ctx, after.recipient!, "changes_answered", after);
    return { action: "respond_changes", publication: out(after, "owner") };
  } },
  /** The client said yes by phone or by WhatsApp, and the business writes it down. */
  "quotes.answer": { write: true, route: LINK, run(ctx, args) {
    within(args, ["publicationId", "method"]); const { method = null } = args; if (method !== null && !METHODS.includes(method as string)) refuse("22023", "Invalid method");
    const v = versionOf(ctx, uuid(args.publicationId)), a = v && live(ctx, v.id); if (!v) return no("not_found");
    if (a?.source === "business" && v.status === "accepted") return { ok: true, repeated: true, at: iso(a.at) };
    if (v.recipient !== null && !a) return no("account");
    if (v.status !== "awaiting_claim") return no("answered");
    answered(ctx, v, { answer: "accepted", source: "business", method: (method as string | null) ?? "other", name: null });
    return { ok: true, repeated: false, at: iso(ctx.now) };
  } },
  /** Only what the business wrote down itself, and only while no job came out of it. */
  "quotes.undo": { write: true, route: LINK, run(ctx, args) {
    only(args, ["publicationId"], "Invalid publication"); const v = versionOf(ctx, uuid(args.publicationId)), a = v && live(ctx, v.id); if (!v) return no("not_found");
    if (!a && v.status === "awaiting_claim") return { ok: true, repeated: true };
    if (a?.source !== "business" || v.status !== "accepted") return no("answered");
    if (ctx.store.one("select 1 x from quote_jobs where version_id = ?", v.id)) return no("in_use");
    ctx.store.run("update quote_answers set undone_at = ? where id = ?", ctx.now, a.id);
    moved(ctx, v, { status: "awaiting_claim", action: "undo_accept", side: "owner", person: ctx.session.person.id, recipient: null });
    return { ok: true, repeated: false };
  } },

  // What an account of the site was given by this business.
  "received.list": { write: false, route: "client", run(ctx, args) { within(args, ["after"]); return listed(ctx, ctx.store.all<Version>(`select * from quote_versions v where recipient = ? ${ORDER}`, ctx.session.person.id), args.after ?? null, "client"); } },
  /** Some of them, as `bookings.some`. */
  "received.some": { write: false, route: "client", run(ctx, args) { only(args, ["ids"], "Invalid publications"); return { items: ids(args.ids).flatMap((id) => { const v = versionOf(ctx, id); return v?.recipient === ctx.session.person.id ? [lineOut(v, "client")] : []; }) }; } },
  "received.read": { write: false, route: "client", run(ctx, args) {
    only(args, ["publicationId"], "Invalid publication"); const v = mine(ctx, args.publicationId);
    return { publication: out(v, "client"), side: "client", canRespond: entitled(ctx.session.owner, ctx.now) && (v.status === "shared" || v.status === "changes_requested") && !expired(ctx, v), canWithdraw: false, canRespondChanges: false, recipient: null };
  } },
  "received.history": { write: false, route: "client", run(ctx, args) { within(args, ["publicationId", "after"]); return pastOf(ctx, mine(ctx, args.publicationId), args.after ?? null); } },
  "received.accept": { write: true, route: "client", run: (ctx, args) => fromAccount(ctx, args, "accept") },
  "received.decline": { write: true, route: "client", run: (ctx, args) => fromAccount(ctx, args, "decline") },
  "received.request_changes": { write: true, route: "client", run: (ctx, args) => fromAccount(ctx, args, "request_changes") },

  /** What the page of a link shows, to anybody who has it. `here`: this business knows the link, so nobody has to look for it elsewhere. */
  "quotes.page": { write: false, route: "public", run(ctx, args) {
    only(args, ["code"], "Invalid link"); if (!isPlain(args.code, 60)) return refuse("22023", "Invalid link");
    const v = ctx.store.opened() ? ctx.store.one<Version>("select * from quote_versions where code = ?", args.code) : undefined; if (!v) return { here: false, quote: null };
    const { issuer, customer, ...content } = contentOf(v), a = live(ctx, v.id);
    return { here: true, quote: { publicationId: v.id, owner: ctx.owner, version: v.version, status: v.status, seen: `${v.revision}.${v.hash}`, createdAt: iso(v.created_at), answeredAt: a ? iso(a.at) : null, open: entitled(ctx.session.owner, ctx.now), content: { ...content, issuerName: issuer.issuerName, customerName: customer.name } } };
  } },
  /** The same answer twice is one; what cannot be answered is said with a reason, not refused. */
  "quotes.link_answer": { write: true, route: "link", run(ctx, args) {
    only(args, ["action", "code", "name", "seen"], "Invalid answer"); const { action, code, seen } = args, wanted = action === "accept" ? "accepted" : action === "decline" ? "declined" : null;
    if (!isPlain(code, 60) || !isPlain(seen, 200) || (args.name !== null && !isPlain(args.name, 300))) return refuse("22023", "Invalid answer");
    const v = wanted && ctx.store.opened() ? ctx.store.one<Version>("select * from quote_versions where code = ?", code) : undefined; if (!v || !wanted) return no("not_found");
    if (!entitled(ctx.session.owner, ctx.now)) return no("unavailable");
    const before = live(ctx, v.id), result = { ok: true, repeated: false, kind: "estimate", id: v.id, estimateId: v.quote_id, owner: ctx.owner, answer: wanted, title: contentOf(v).title, number: null };
    if (before?.answer === wanted && v.status === wanted) return { ...result, repeated: true, at: iso(before.at) };
    if (v.status === "withdrawn") return no("withdrawn");
    if (v.status === "superseded") return no("changed");
    if (v.status !== "awaiting_claim" || v.recipient !== null) return no("answered");
    if (expired(ctx, v)) return no("expired");
    if (seen !== `${v.revision}.${v.hash}`) return no("changed");
    const name = nameIn(args.name); if (wanted === "accepted" && (size(name) < 2 || size(name) > 120)) return no("name");
    answered(ctx, v, { answer: wanted, source: "link", method: null, name: wanted === "accepted" ? name : null });
    return { ...result, at: iso(ctx.now) };
  } },
});
/** The job that a quote was given for, when it was given to the account that agreed on it (pro_quote_circuit_target_work). */
export function jobGiven(ctx: Context, q: Quote) {
  const r = q.recipient_request === null ? undefined : requestOf(ctx, q.recipient_request);
  return r && r.client === q.recipient && r.job_id !== null ? jobOf(ctx, r.job_id) : undefined;
}
