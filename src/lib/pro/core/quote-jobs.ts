import { advance } from "./clients";
import { commands, type Args, type Context } from "./command";
import { refuse } from "./errors";
import { btrim, day, isObject, isPlain, isRevision, isText, only, size, uuid } from "./input";
import { linkAgreed } from "./jobinvites";
import { jobOf, putJob, type Job } from "./jobs";
import { convertLead } from "./leads";
import { hasEntries } from "./ledger";
import { find, within } from "./opportunity";
import { jobGiven, putVersion, savedOne, versionOf, type Content, type Version } from "./quote-versions";
import { jobMark, quoteOf, type Quote } from "./quotes";
import { dayInCostaRica, iso } from "./store";
import { pageOf } from "./work";

// From an accepted quote to its job (pro_private_estimate_work_*, pro_quote_circuit_* and pro_quote_record_acceptance): one version is the agreement of one job, and what
// was agreed is not changed. It is a job that was there, a new one, or the one that comes out of the opportunity; nobody makes it twice.

type Agreement = { job_id: string; version_id: string; quote_id: string; client_id: string; title: string; currency: string; total_cents: number; accepted_id: string; accepted_person: string; accepted_at: number; job: string; recorded: string | null; created_at: number };
type Recorded = { method: string; acceptedOn: string; acceptedByName: string; evidenceNote: string };
export const agreementOf = (ctx: Context, job: string) => ctx.store.one<Agreement>("select * from quote_jobs where job_id = ?", job);
const byVersion = (ctx: Context, id: string) => ctx.store.one<Agreement>("select * from quote_jobs where version_id = ?", id);
/** A job as the quotes show it: also what it does not have. The quotes of the public tool are not here. */
const workOut = (j: Job) => ({ id: j.id, client: j.client_name, service: j.service, stage: j.stage, start: j.starts, end: j.ends, clientId: j.client_id, cancelled: j.cancelled === 1, bookingClientId: j.booking_person, quoteId: null, externalQuoteId: null });
const contentOf = (v: Version) => JSON.parse(v.content) as Content;
const sourceOf = (q: Quote) => (q.source === null ? null : (JSON.parse(q.source) as Record<string, unknown>));
function agreementOut(ctx: Context, a: Agreement) {
  const v = versionOf(ctx, a.version_id)!;
  return {
    publicationId: v.id, estimateId: a.quote_id, version: v.version, estimateRevision: v.quote_revision, workId: a.job_id, clientId: a.client_id, title: a.title, currency: a.currency, totalCents: a.total_cents, contentHash: v.hash,
    acceptedActionId: a.accepted_id, acceptedActorId: a.accepted_person, acceptedAt: iso(a.accepted_at), source: sourceOf(quoteOf(ctx, a.quote_id)!), createdAt: iso(a.created_at),
  };
}

type Accepted = { v: Version; q: Quote; content: Content; accepted: { actionId: string; actorId: string; at: string }; at: number };
/** The version that its client accepted, and who and when. What the business recorded itself already has its job. */
function acceptedOne(ctx: Context, id: unknown): Accepted {
  const v = versionOf(ctx, uuid(id)) ?? refuse("42501", "Publication unavailable"); if (v.status !== "accepted") refuse("40001", "Actual client acceptance required");
  const e = ctx.store.one<{ id: string; person: string; at: number }>("select id, person, at from quote_events where version_id = ? and revision = ? and action = 'accept'", v.id, v.revision);
  return e ? { v, q: quoteOf(ctx, v.quote_id)!, content: contentOf(v), accepted: { actionId: e.id, actorId: e.person, at: iso(e.at) }, at: e.at } : refuse("40001", "Acceptance evidence unavailable");
}
/** Why a job cannot take what was agreed; null, it can (pro_private_estimate_work_reason). `person`: the account that accepted. */
function reasonFor(ctx: Context, j: Job | undefined, client: string, person: string | null, version: string | null): string | null {
  if (!j) return "source_unavailable";
  if (j.client_id !== client || (j.booking_person !== null && person !== null && j.booking_person !== person)) return "work_customer_changed";
  if (j.cancelled) return "work_cancelled";
  const a = agreementOf(ctx, j.id); if (a && a.version_id !== version) return "work_already_linked";
  return hasEntries(ctx, j.id) ? "legacy_finance" : null;
}
function agree(ctx: Context, j: Job, { v, content, accepted, at }: Accepted, recorded: Recorded | null = null): Agreement {
  ctx.store.insert("quote_jobs", {
    job_id: j.id, version_id: v.id, quote_id: v.quote_id, client_id: v.client_id, title: content.title, currency: content.currency, total_cents: content.totalCents, accepted_id: accepted.actionId, accepted_person: accepted.actorId, accepted_at: at,
    job: JSON.stringify(workOut(j)), recorded: recorded && JSON.stringify(recorded), created_at: ctx.now,
  });
  linkAgreed(ctx, j.id, v.id, accepted.actorId);
  return agreementOf(ctx, j.id)!;
}
/** What was given to the account of a job goes on in that job by itself when it is accepted. If it cannot, it stays accepted, and the business decides. */
export function continueInJob(ctx: Context, v: Version): boolean {
  const one = acceptedOne(ctx, v.id), j = jobGiven(ctx, one.q);
  if (!j || agreementOf(ctx, j.id) || reasonFor(ctx, j, v.client_id, one.accepted.actorId, v.id) !== null) return false;
  agree(ctx, j, one); return true;
}

type Required = { work: ReturnType<typeof workOut>; fingerprint: string; reason: string };
function contextOf(ctx: Context, one: Accepted) {
  const { v, q, content, accepted } = one, c = ctx.store.one<{ id: string; name: string; archived: number }>("select id, name, archived from clients where id = ?", v.client_id)!, done = byVersion(ctx, v.id);
  let reason = c.archived ? "client_archived" : null, required: Required | null = null, manual: { id: string; currentRevision: number; canConvert: boolean } | null = null, job: Job | undefined;
  const need = (j: Job | undefined, why: string) => { job = j; if (j) required = { work: workOut(j), fingerprint: jobMark(j), reason: why }; else reason ??= "source_unavailable"; };
  if (q.source_kind === "work") need(jobOf(ctx, q.source_id!), "source_work");
  else if (q.source_kind === "manual") {
    const l = find(ctx, q.source_id!), made = l && ctx.store.one<{ job_id: string }>("select job_id from lead_jobs where lead_id = ?", l.id);
    if (!l) reason ??= "source_unavailable";
    else {
      if (made) need(jobOf(ctx, made.job_id), "converted_manual"); else if (l.archived) reason ??= "source_archived"; else if (l.client_id !== c.id) reason ??= "source_customer_changed";
      manual = { id: l.id, currentRevision: l.revision, canConvert: !made && reason === null };
    }
  }
  if (job) reason ??= reasonFor(ctx, job, c.id, accepted.actorId, v.id);
  return {
    publicationId: v.id, contentHash: v.hash, publicationRevision: v.revision, version: v.version, currency: content.currency, totalCents: content.totalCents, accepted, source: sourceOf(q), client: { id: c.id, name: c.name, archived: c.archived === 1 },
    mapping: done ? agreementOut(ctx, done) : null, requiredWork: required as Required | null, manual, canCreate: !done && reason === null, reason: done ? null : reason,
  };
}
type Target = { workId: string; fingerprint: string | null; child: string | null; leadRevision: number | null };
function targetIn(v: unknown, id: string): Target {
  if (!isObject(v) || !isPlain(v.workId, 160) || !v.workId) return refuse("22023", "Invalid target");
  if (v.kind === "existing") { only(v, ["fingerprint", "kind", "workId"], "Invalid existing target"); return typeof v.fingerprint === "string" && /^[a-f0-9]{32}$/.test(v.fingerprint) ? { workId: v.workId, fingerprint: v.fingerprint, child: null, leadRevision: null } : refuse("22023", "Invalid existing target"); }
  if (v.kind !== "new") return refuse("22023", "Invalid target kind");
  only(v, ["conversionActionId", "kind", "leadRevision", "workId"], "Invalid new target"); uuid(v.workId);
  const { conversionActionId: child, leadRevision } = v; if (child !== null) uuid(child); if ((child === null) !== (leadRevision === null) || child === id || (leadRevision !== null && !isRevision(leadRevision))) refuse("22023", "Invalid child identity");
  return { workId: v.workId, fingerprint: null, child: child as string | null, leadRevision: leadRevision as number | null };
}
/** A new job, with the name of the quote: from the opportunity that the quote is of, or directly. */
function newJob(ctx: Context, one: Accepted, to: Target): Job {
  const { q, v, content } = one; if (jobOf(ctx, to.workId)) refuse("40001", "New work identity unavailable");
  if (q.source_kind === "manual") {
    const l = find(ctx, q.source_id!); if (to.child === null || !to.leadRevision || !l || l.client_id !== v.client_id || ctx.store.one("select 1 x from lead_jobs where action_id = ?", to.child)) return refuse("40001", "Opportunity customer or revision changed");
    convertLead(ctx, l.id, to.leadRevision, to.workId, to.child);
    const j = jobOf(ctx, to.workId)!; if (j.service === content.title) return j;
    advance(ctx); return putJob(ctx, { ...j, service: content.title }, j);
  }
  if (to.child !== null) refuse("22023", "Direct work does not have a conversion child");
  const c = ctx.store.one<{ name: string }>("select name from clients where id = ?", v.client_id)!; advance(ctx);
  return putJob(ctx, { id: to.workId, client_id: v.client_id, client_name: c.name, service: content.title, stage: "new", starts: "", ends: "", cancelled: 0, booking_person: null });
}
const OUTSIDE = ["signed_paper", "email", "whatsapp", "phone", "in_person"];
const recordedOut = (ctx: Context, a: Agreement) => {
  const r = JSON.parse(a.recorded!) as Recorded, v = versionOf(ctx, a.version_id)!;
  return { publicationId: v.id, kind: "external", workId: a.job_id, ...r, sourcePublicationId: null, recordedAt: iso(a.created_at), estimateId: a.quote_id, version: v.version, title: a.title, currency: a.currency, totalCents: a.total_cents };
};

const SEE = ["GET", "/api/pro/private-estimate-work"] as const, RECORD = "/api/pro/quote-acceptance";
export const quoteJobs = commands({
  "quotes.job_context": { write: false, route: SEE, run(ctx, args) { only(args, ["publicationId"], "Invalid publication"); return contextOf(ctx, acceptedOne(ctx, args.publicationId)); } },
  /** The jobs of the same client that can take it. */
  "quotes.job_candidates": { write: false, route: SEE, run(ctx, args) {
    within(args, ["publicationId", "q", "after"]); const { q = "", after = null } = args; if (!isPlain(q, 100) || (after !== null && (!isPlain(after, 160) || !after))) return refuse("22023", "Invalid candidate query");
    const one = acceptedOne(ctx, args.publicationId), c = contextOf(ctx, one); if (c.requiredWork || c.source?.kind === "manual" || !c.canCreate) return { items: [], nextCursor: null };
    const all = ctx.store.all<{ id: string }>("select id from jobs where client_id = ? order by id", one.v.client_id).map((r) => jobOf(ctx, r.id)!).filter((j) => `${j.service} ${j.client_name}`.toLowerCase().includes(q.toLowerCase()) && reasonFor(ctx, j, one.v.client_id, one.accepted.actorId, one.v.id) === null);
    const at = after === null ? -1 : all.findIndex((j) => j.id === after); if (after !== null && at < 0) refuse("40001", "Candidate cursor changed");
    const { rows, nextCursor } = pageOf(all.slice(at + 1));
    return { items: rows.map((j) => ({ work: workOut(j), fingerprint: jobMark(j) })), nextCursor };
  } },
  /** The agreement of a version, or the one of a job. */
  "quotes.agreement": { write: false, route: SEE, run(ctx, args) {
    within(args, ["publicationId", "workId"]); const { publicationId = null, workId = null } = args; if ((publicationId === null) === (workId === null) || (workId !== null && !isPlain(workId, 160))) return refuse("22023", "Choose exactly one mapping scope");
    const a = publicationId === null ? agreementOf(ctx, workId as string) : byVersion(ctx, uuid(publicationId));
    return a ? { agreement: agreementOut(ctx, a), work: workOut(jobOf(ctx, a.job_id)!) } : { agreement: null, work: null };
  } },
  "quotes.to_job": { write: true, route: ["POST", "/api/pro/private-estimate-work"], run(ctx, args) {
    only(args, ["contentHash", "publicationId", "publicationRevision", "target"], "Invalid continuation"); const id = uuid(args.publicationId), to = targetIn(args.target, ctx.id); if (typeof args.contentHash !== "string" || !isRevision(args.publicationRevision)) refuse("22023", "Invalid continuation identity");
    if (byVersion(ctx, id)) refuse("40001", "Publication already linked");
    const one = acceptedOne(ctx, id), { v } = one; if (v.hash !== args.contentHash || v.revision !== args.publicationRevision) refuse("40001", "Accepted publication changed");
    const c = contextOf(ctx, one), required = c.requiredWork?.work.id ?? null; if (!c.canCreate) refuse("40001", "Work continuation unavailable");
    // What it was already of, it goes on being of.
    if (to.fingerprint === null ? required !== null : required !== null ? to.workId !== required : c.source !== null) refuse("40001", "Historical source work must be reused");
    const j = to.fingerprint === null ? newJob(ctx, one, to) : jobOf(ctx, to.workId); if (!j || (to.fingerprint !== null && jobMark(j) !== to.fingerprint)) return refuse("40001", "Selected work changed");
    if (reasonFor(ctx, j, v.client_id, one.accepted.actorId, v.id) !== null) refuse("40001", "The job cannot take what was agreed");
    return { action: "continue", agreement: agreementOut(ctx, agree(ctx, j, one)), work: workOut(j) };
  } },

  /** What the client accepted outside of the site: on paper, by e-mail. */
  "quotes.recorded": { write: false, route: ["GET", RECORD], run(ctx, args) {
    only(args, ["estimateId"], "Invalid query"); const q = quoteOf(ctx, uuid(args.estimateId)) ?? refuse("P0002", "Estimate unavailable"), a = ctx.store.one<Agreement>("select * from quote_jobs where quote_id = ? and recorded is not null", q.id);
    return {
      estimateId: q.id, revision: q.revision, currency: q.currency, totalCents: q.total_cents, archived: q.archived === 1, recorded: a ? recordedOut(ctx, a) : null, accepted: !!ctx.store.one("select 1 x from quote_versions where quote_id = ? and status = 'accepted'", q.id),
      works: ctx.store.all<{ id: string; service: string; client_name: string }>("select id, service, client_name from jobs j where client_id = ? and cancelled = 0 and not exists(select 1 from quote_jobs where job_id = j.id) order by id", q.client_id).map((j) => ({ id: j.id, label: `${btrim(j.service) || j.id} · ${j.client_name}` })),
    };
  } },
  /** A version that nobody has to answer, already accepted, and the agreement of its job. */
  "quotes.record": { write: true, route: ["POST", RECORD], run(ctx, args: Args) {
    only(args, ["acceptedByName", "acceptedOn", "estimateId", "estimateRevision", "evidenceNote", "method", "workId"], "Invalid acceptance fields");
    const { method, evidenceNote, workId } = args, on = day(args.acceptedOn), today = dayInCostaRica(ctx.now), first = new Date(Date.parse(`${today}T00:00:00Z`) - 365 * 86_400_000).toISOString().slice(0, 10), name = isPlain(args.acceptedByName, 1000) ? btrim(args.acceptedByName) : "";
    if (!OUTSIDE.includes(method as string) || size(name) < 2 || size(name) > 120 || /[\u0000-\u001f\u007f-\u009f]/.test(name) || !isPlain(evidenceNote, 1000) || !isText(evidenceNote, 10, 500) || on === null || on > today || on < first || !isPlain(workId, 80) || !btrim(workId)) return refuse("22023", "Invalid acceptance fields");
    const q = savedOne(ctx, args), note = btrim(evidenceNote), j = jobOf(ctx, btrim(workId)), made = q.source_kind === "manual" ? ctx.store.one<{ job_id: string }>("select job_id from lead_jobs where lead_id = ?", q.source_id) : undefined;
    if (ctx.store.one("select 1 x from quote_versions where quote_id = ? and status = 'accepted'", q.id)) refuse("40001", "Accepted version is immutable");
    if (q.currency !== "CRC") refuse("22023", "Only quotes in colones can become the agreement of a job");
    if (q.total_cents <= 0) refuse("22023", "The quote has no amount to agree");
    if (ctx.store.one("select 1 x from clients where id = ? and archived = 1", q.client_id)) refuse("40001", "Restore the customer first");
    if (!j) return refuse("P0002", "Job unavailable");
    const reason = reasonFor(ctx, j, q.client_id, null, null); if (reason !== null) refuse("40001", `Work continuation unavailable: ${reason}`);
    if (q.source_kind === "work" && q.source_id !== j.id) refuse("40001", "The quote belongs to another job");
    if (q.source_kind === "manual" && !made) refuse("40001", "Convert the opportunity to a job first");
    if (made && made.job_id !== j.id) refuse("40001", "The opportunity was converted into another job");
    const v = putVersion(ctx, q, { id: crypto.randomUUID(), action: ctx.id, recipient: ctx.owner, recorded: { note } }), content = contentOf(v), at = Date.parse(`${on}T12:00:00-06:00`);
    agree(ctx, j, { v, q, content, accepted: { actionId: ctx.id, actorId: ctx.owner, at: iso(at) }, at }, { method: method as string, acceptedOn: on, acceptedByName: name, evidenceNote: note });
    return { action: "external", publicationId: v.id, estimateId: q.id, workId: j.id, version: v.version, currency: q.currency, totalCents: q.total_cents, acceptedOn: on, acceptedByName: name, method, lineCount: content.lines.length };
  } },
});
