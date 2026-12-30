import { commands, type Context } from "./command";
import { refuse } from "./errors";
import { receives } from "./hours";
import { ids, isPlain, isRevision, only, uuid } from "./input";
import { jobOf } from "./jobs";
import { askBefore, logEvent, requestOf, span, type Request } from "./requests";
import { versionOf } from "./quote-versions";
import { quoteOf } from "./quotes";
import { iso } from "./store";

// The account of a customer in a job (pro_work_client_invitation_* and pro_work_client_link_*, 303): the business gives a code that serves once, whoever has the account
// accepts it, and the job gets a request of origin `project_invite`, which is what every screen of the client reads. It is not an appointment: no hour, no notice, and not
// an opportunity. Only the hash of a code arrives here. Who accepted a quote may also ask to join its job.

type Invite = { id: string; job_id: string; code_hash: string; created_at: number; expires_at: number; revoked_at: number | null; accepted_by: string | null; accepted_at: number | null; request_id: string | null };
type Consent = { version_id: string; client: string; client_name: string; at: number; request_id: string | null };
const HASH = /^[a-f0-9]{64}$/, DAY = 86_400_000, A_DAY = 50;
/** For how long after it expires the index still says where to ask what became of a code: after that, it is a code that nobody knows. */
export const KEPT_MS = 90 * DAY;
const cut = (v: string | null | undefined, max: number) => [...(v ?? "").trim()].slice(0, max).join("");
const professionalName = (ctx: Context) => cut(ctx.session.owner?.businessName, 160) || "Profesional";

const stateOf = (i: Invite, now: number) => (i.accepted_at !== null ? "accepted" : i.revoked_at !== null ? "revoked" : i.expires_at <= now ? "expired" : "active");
const inviteOut = (i: Invite, now: number) => ({ id: i.id, state: stateOf(i, now), createdAt: iso(i.created_at), expiresAt: iso(i.expires_at), revokedAt: i.revoked_at === null ? null : iso(i.revoked_at), acceptedAt: i.accepted_at === null ? null : iso(i.accepted_at) });
export const inviteAt = (ctx: Context, job: string) => !!ctx.store.one("select 1 x from job_invites where job_id = ? and accepted_at is null and revoked_at is null and expires_at > ?", job, ctx.now);
const inviteById = (ctx: Context, id: string) => ctx.store.one<Invite>("select * from job_invites where id = ?", id);
const byCode = (ctx: Context, hash: unknown) => (typeof hash === "string" && HASH.test(hash) ? ctx.store.one<Invite>("select * from job_invites where code_hash = ?", hash) : refuse("22023", "Invalid code"));
/** The account that is in the job now, however it came. */
export function linkedTo(ctx: Context, job: string) {
  const r = ctx.store.one<Request>("select * from requests where job_id = ? and status in ('confirmed', 'completed') order by updated_at desc, id desc limit 1", job);
  return r ? { requestId: r.id, name: r.client_name, origin: r.origin, linkedAt: iso(r.updated_at) } : null;
}

/** Why this account cannot be put in this job; null, it can. Nothing is written: who calls decides whether that is an error. */
function problem(ctx: Context, jobId: string, person: string): [code: "42501" | "40001" | "22023", why: string] | null {
  if (person === ctx.owner) return ["42501", "pro_invite_own"];
  const j = jobOf(ctx, jobId); if (!j || j.cancelled) return ["40001", "pro_invite_work"];
  if (!ctx.session.owner?.professional || ctx.session.owner.banned) return ["22023", "pro_invite_profile"];
  const r = ctx.store.one<Request>("select * from requests where job_id = ?", jobId);
  if (r && !(r.client === person && (r.status === "confirmed" || r.status === "completed")) && (r.origin !== "project_invite" || r.status === "confirmed" || r.status === "completed")) return ["40001", "pro_invite_linked"];
  return null;
}
/** Only after `problem` said nothing. One job has one request: the one of an account that was taken out is used again. */
function link(ctx: Context, jobId: string, person: string, name: string): string {
  const { store, now } = ctx, j = jobOf(ctx, jobId)!, r = store.one<Request>("select * from requests where job_id = ?", jobId), pro = ctx.session.owner!.professional!;
  if (r && r.client === person && (r.status === "confirmed" || r.status === "completed")) return r.id;
  const client = cut(name, 160) || cut(j.client_name, 160) || "Cliente", service = cut(j.service, 160) || "Proyecto", id = r?.id ?? crypto.randomUUID();
  if (r) store.run("update requests set client = ?, client_name = ?, service = ?, status = 'confirmed', revision = revision + 1, updated_at = ? where id = ?", person, client, service, now, id);
  else { store.insert("requests", { id, client: person, client_name: client, professional_id: pro.id, professional_name: professionalName(ctx), professional_slug: pro.slug, service, duration: 60, location_kind: "agree", location_text: "", note: "", preference: "", status: "confirmed", job_id: jobId, origin: "project_invite", created_at: now, updated_at: now }); askBefore(ctx, id, service); }
  const after = requestOf(ctx, id)!, [from, to] = span(after, j);
  logEvent(ctx, after, "client", "project_link", "", from, to, person);
  return id;
}

/** A quote that was accepted went on into a job: whoever accepted it and asked to join, joins. If it cannot, the business goes on all the same. */
export function linkAgreed(ctx: Context, jobId: string, versionId: string, person: string): void {
  const c = ctx.store.one<Consent>("select * from link_consents where version_id = ? and client = ?", versionId, person);
  if (!c || problem(ctx, jobId, person)) return;
  ctx.store.run("update link_consents set request_id = ? where version_id = ?", link(ctx, jobId, person, c.client_name), versionId);
}

const READ = ["GET", "/api/pro/work-client-invitations"] as const, WRITE = ["POST", "/api/pro/work-client-invitations"] as const;
/** The version that was given to the account that asks, and to nobody else. */
const given = (ctx: Context, id: unknown, code: "42501" | "P0002") => { const v = versionOf(ctx, uuid(id)); return v && v.recipient === ctx.session.person.id ? v : refuse(code, "Publication unavailable"); };
const agreedJob = (ctx: Context, version: string) => ctx.store.one<{ job_id: string }>("select job_id from quote_jobs where version_id = ?", version)?.job_id;

export const jobinvites = commands({
  "invitations.read": { write: false, route: READ, run(ctx, args) {
    only(args, ["workId"], "Invalid invitation query"); if (!isPlain(args.workId, 160) || !args.workId) return refuse("22023", "Invalid invitation query");
    const j = jobOf(ctx, args.workId) ?? refuse("P0002", "Work unavailable"), linked = linkedTo(ctx, j.id), profile = !!ctx.session.owner?.professional && !ctx.session.owner.banned;
    return {
      workId: j.id, service: j.service, client: j.client_name, cancelled: j.cancelled === 1, linked, invitations: ctx.store.all<Invite>("select * from job_invites where job_id = ? order by created_at desc, rowid desc limit 10", j.id).map((i) => inviteOut(i, ctx.now)),
      canInvite: linked === null && !j.cancelled && profile, profileMissing: !profile,
    };
  } },
  "invitations.jobs": { write: false, route: READ, run(ctx, args) {
    only(args, ["clientId"], "Invalid customer query"); if (!isPlain(args.clientId, 160) || !args.clientId) return refuse("22023", "Invalid customer query");
    if (!ctx.store.one("select 1 x from clients where id = ?", args.clientId)) refuse("P0002", "Client unavailable");
    return { clientId: args.clientId, items: ctx.store.all<{ id: string; service: string; stage: string; cancelled: number }>("select id, service, stage, cancelled from jobs where client_id = ? order by position desc limit 20", args.clientId).map((j) => ({ workId: j.id, service: j.service, stage: j.stage, cancelled: j.cancelled === 1, linked: linkedTo(ctx, j.id) })) };
  } },
  "invitations.create": { write: true, route: WRITE, run(ctx, args) {
    only(args, ["expiresInDays", "invitationId", "tokenHash", "workId"], "Invalid invitation fields");
    const { expiresInDays: days, tokenHash: hash, workId } = args;
    if (!isPlain(workId, 160) || !workId || typeof hash !== "string" || !HASH.test(hash) || !isRevision(days) || days < 1 || days > 30) return refuse("22023", "Invalid invitation values");
    const id = uuid(args.invitationId), { store, now } = ctx, j = jobOf(ctx, workId) ?? refuse("42501", "Work unavailable");
    if (j.cancelled) refuse("40001", "pro_invite_work");
    if (linkedTo(ctx, j.id)) refuse("40001", "pro_invite_linked");
    if (!ctx.session.owner?.professional || ctx.session.owner.banned) refuse("22023", "pro_invite_profile");
    if (store.one("select 1 x from job_invites where id = ? or code_hash = ?", id, hash)) refuse("40001", "Invitation identity reused");
    if (store.one<{ n: number }>("select count(*) n from job_invites where created_at > ?", now - DAY)!.n >= A_DAY) refuse("54000", "Invitation limit");
    store.run("update job_invites set revoked_at = ?1 where job_id = ?2 and accepted_at is null and revoked_at is null and expires_at > ?1", now, j.id);
    store.insert("job_invites", { id, job_id: j.id, code_hash: hash, created_at: now, expires_at: now + days * DAY });
    // The code is all that whoever accepts brings: outside it is written down, by its hash, whose it is.
    store.insert("outbox", { topic: "invite", key: hash, value: JSON.stringify({ until: now + days * DAY + KEPT_MS }), at: now });
    return { action: "create", invitation: inviteOut(inviteById(ctx, id)!, now) };
  } },
  "invitations.revoke": { write: true, route: WRITE, run(ctx, args) {
    only(args, ["invitationId", "workId"], "Invalid invitation fields");
    const id = uuid(args.invitationId), i = inviteById(ctx, id); if (!i || i.job_id !== args.workId) return refuse("42501", "Invitation unavailable");
    if (i.accepted_at !== null) refuse("40001", "pro_invite_used");
    if (i.revoked_at === null) ctx.store.run("update job_invites set revoked_at = ? where id = ?", ctx.now, id);
    return { action: "revoke", invitation: inviteOut(inviteById(ctx, id)!, ctx.now) };
  } },
  "invitations.unlink": { write: true, route: WRITE, run(ctx, args) {
    only(args, ["requestId", "workId"], "Invalid invitation fields");
    const r = requestOf(ctx, uuid(args.requestId)); if (!r || r.job_id === null || r.job_id !== args.workId) return refuse("42501", "Link unavailable");
    // Whoever booked through the public calendar goes by the appointment.
    if (r.origin !== "project_invite") refuse("40001", "pro_invite_booking");
    if (r.status !== "confirmed" && r.status !== "completed") refuse("40001", "Already unlinked");
    ctx.store.run("update requests set status = 'cancelled', revision = revision + 1, updated_at = ? where id = ?", ctx.now, r.id);
    const after = requestOf(ctx, r.id)!, [from, to] = span(after, jobOf(ctx, after.job_id!));
    logEvent(ctx, after, "provider", "project_unlink", "", from, to);
    return { action: "unlink", requestId: r.id };
  } },

  /** What whoever brings a code is told before accepting it: the public name of the business, the job and until when. */
  "invitation.preview": { write: false, route: "person", run(ctx, args) {
    only(args, ["codeHash"], "Invalid code");
    const i = byCode(ctx, args.codeHash), person = ctx.session.person.id;
    if (!i) return { state: "unknown" };
    if (i.accepted_by === person) return { state: "linked", requestId: i.request_id };
    const state = stateOf(i, ctx.now);
    if (state !== "active") return { state: state === "accepted" ? "used" : state };
    if (person === ctx.owner) return { state: "own" };
    const j = jobOf(ctx, i.job_id);
    if (!j || j.cancelled || linkedTo(ctx, j.id) || !receives(ctx)) return { state: "unavailable" };
    return { state: "valid", professionalName: professionalName(ctx), service: cut(j.service, 160) || "Proyecto", expiresAt: iso(i.expires_at) };
  } },
  "invitation.accept": { write: true, route: "person", run(ctx, args) {
    only(args, ["codeHash"], "Invalid code");
    const i = byCode(ctx, args.codeHash), person = ctx.session.person.id;
    if (!i) return refuse("P0002", "pro_invite_unknown");
    if (i.accepted_by === person) return { action: "accept", requestId: i.request_id, alreadyLinked: true };
    const state = stateOf(i, ctx.now);
    if (state !== "active") refuse("P0002", `pro_invite_${state === "accepted" ? "used" : state}`);
    if (person === ctx.owner) refuse("42501", "pro_invite_own");
    if (!receives(ctx)) refuse("40001", "pro_invite_work");
    const why = problem(ctx, i.job_id, person); if (why) refuse(...why);
    const request = link(ctx, i.job_id, person, ctx.session.person.name);
    ctx.store.run("update job_invites set accepted_by = ?, accepted_at = ?, request_id = ? where id = ?", person, ctx.now, request, i.id);
    const r = requestOf(ctx, request)!;
    return { action: "accept", requestId: request, professionalName: r.professional_name, service: r.service, alreadyLinked: false };
  } },

  /** The jobs of this business where the account is, of the requests that the index says. */
  "bookings.links": { write: false, route: "client", run(ctx, args) {
    only(args, ["ids"], "Invalid query");
    return { items: ids(args.ids).flatMap((id) => {
      const r = requestOf(ctx, id), j = r && r.client === ctx.session.person.id && r.job_id !== null && (r.status === "confirmed" || r.status === "completed") ? jobOf(ctx, r.job_id) : undefined;
      return r && j ? [{ requestId: r.id, service: r.service, professionalName: r.professional_name, origin: r.origin, linkedAt: iso(r.updated_at), stage: j.stage, cancelled: j.cancelled === 1 }] : [];
    }) };
  } },
  "bookings.consent_read": { write: false, route: "client", run(ctx, args) {
    only(args, ["publicationId"], "Invalid query");
    const v = given(ctx, args.publicationId, "P0002"), person = ctx.session.person.id, c = ctx.store.one<Consent>("select * from link_consents where version_id = ? and client = ?", v.id, person), job = agreedJob(ctx, v.id), q = quoteOf(ctx, v.quote_id)!;
    const mine = "select * from requests where client = ?1 and status in ('confirmed', 'completed') and job_id is not null";
    const r = (job === undefined ? undefined : ctx.store.one<Request>(`${mine} and job_id = ?2`, person, job))
      // Whoever is already in the job that the quote is of, or in the one it was given to, is not asked to join again.
      ?? ctx.store.one<Request>(`${mine} and (job_id = ?2 or id = ?3) order by updated_at desc, id desc limit 1`, person, q.source_kind === "work" ? q.source_id : null, q.recipient_request);
    return { publicationId: v.id, eligible: v.status === "accepted", consented: !!c, consentedAt: c ? iso(c.at) : null, jobReady: job !== undefined || !!r, requestId: r?.id ?? null, professionalName: professionalName(ctx) };
  } },
  "bookings.consent": { write: true, route: "client", run(ctx, args) {
    only(args, ["publicationId"], "Invalid consent");
    const v = given(ctx, args.publicationId, "42501"), person = ctx.session.person.id;
    if (v.status !== "accepted") refuse("40001", "pro_consent_not_accepted");
    ctx.store.run("insert into link_consents(version_id, client, client_name, at) values(?, ?, ?, ?) on conflict(version_id) do nothing", v.id, person, ctx.session.person.name, ctx.now);
    const job = agreedJob(ctx, v.id);
    if (job === undefined) return { action: "consent", status: "pending", requestId: null };
    if (problem(ctx, job, person)) return { action: "consent", status: "unavailable", requestId: null };
    const request = link(ctx, job, person, ctx.session.person.name);
    ctx.store.run("update link_consents set request_id = ? where version_id = ?", request, v.id);
    return { action: "consent", status: "linked", requestId: request };
  } },
});
