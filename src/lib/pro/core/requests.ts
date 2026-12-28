import { announce, type Context } from "./command";
import { refuse } from "./errors";
import { clock, instant, MINUTE, visitSettings } from "./hours";
import { btrim } from "./input";
import { jobOf, type Job, type JobInput } from "./jobs";
import { iso } from "./store";

// One thing that somebody asked this business from ContrataCR, and what a change of its job does to it (pro_appointment_record, _events and pro_appointment_sync_work).

export type Status = "requested" | "proposed" | "confirmed" | "declined" | "cancelled" | "completed";
export type Request = {
  position: number; id: string; client: string; client_name: string; professional_id: string; professional_name: string; professional_slug: string | null; service: string; duration: number; location_kind: string; location_text: string; note: string; preference: string;
  requested_start: number | null; preferred_day: string | null; proposed_start: number | null; proposed_duration: number | null; status: Status; revision: number; job_id: string | null; created_at: number; updated_at: number;
  /** `project_invite`: not an appointment, only the place of an invited account in its job (jobinvites.ts). */
  origin: "booking" | "project_invite";
};
export type Side = "provider" | "client";
export const requestOf = (ctx: Context, id: string) => ctx.store.one<Request>("select * from requests where id = ?", id);
/** The client that this account is in the business: one per account, made when something is agreed. */
export const clientIdOf = (r: Pick<Request, "client">) => `reservation-${r.client}`;
export const openRequest = (r: Request) => r.status === "requested" || r.status === "proposed";

/** What the business wants to know before a visit, as it is when a request is new (pro_visit_snapshot). */
export function askBefore(ctx: Context, id: string, service: string): { required: boolean }[] {
  const s = visitSettings(ctx), wanted = btrim(service).toLowerCase(), questions = (JSON.parse(s.questions) as { service: string; required: boolean }[]).filter((q) => !btrim(q.service) || btrim(q.service).toLowerCase() === wanted);
  ctx.store.insert("preparations", { request_id: id, questions: JSON.stringify(questions), policy_revision: s.revision, updated_at: ctx.now });
  return questions;
}

/** From when to when it is now: the job, once there is one; the proposal; or what was asked. */
export function span(r: Request, job: Job | undefined): [number | null, number | null] {
  if (r.job_id !== null) return [job?.starts_at ?? null, job?.ends_at ?? null];
  const [at, duration] = r.status === "proposed" ? [r.proposed_start, r.proposed_duration!] : [r.requested_start, r.duration];
  return [at, at === null ? null : at + duration * MINUTE];
}
export function recordOf(ctx: Context, r: Request, side: Side) {
  const job = r.job_id === null ? undefined : jobOf(ctx, r.job_id), [from, to] = span(r, job);
  return {
    id: r.id, position: r.position, professionalId: r.professional_id, professionalName: r.professional_name, professionalSlug: ctx.session.owner?.professional?.slug || r.professional_slug, clientName: r.client_name, service: r.service, durationMinutes: r.duration,
    locationKind: r.location_kind, locationText: r.location_text, note: r.note, requestedStart: clock(r.requested_start), preferredDay: r.preferred_day, preference: r.preference, proposedStart: clock(r.proposed_start), proposedDurationMinutes: r.proposed_duration,
    status: r.status, revision: r.revision, workId: r.job_id, start: clock(from), end: clock(to), workStage: job?.stage ?? null, workCancelled: job?.cancelled === 1, origin: r.origin, createdAt: iso(r.created_at), updatedAt: iso(r.updated_at), side,
  };
}

const NOTICE: Record<string, string> = { create: "requested", propose: "proposed", confirm: "confirmed", accept: "confirmed", decline: "declined", cancel: "cancelled", completed: "completed" };
/** For the notice of the other side: whom, about what and which; the words are of whoever sends it. */
export const tellOther = (ctx: Context, r: Request, side: Side, action: string) => announce(ctx, "notice", side === "provider" ? r.client : ctx.owner, { kind: "appointment", action, request: r.id });
/** The list of a person crosses businesses, so the index outside knows which one holds each request, and nothing of what it says. */
export const tellRequest = (ctx: Context, r: Request) => announce(ctx, "request", r.id, { client: r.client, status: r.status, made: r.created_at });
export function logEvent(ctx: Context, r: Request, side: Side, action: string, note: string, from: number | null, to: number | null, person = ctx.session.person.id) {
  ctx.store.insert("request_events", { request_id: r.id, person, side, action, note, starts_at: from, ends_at: to, status: r.status, at: ctx.now });
  const notice = action === "create" && r.status === "confirmed" ? "confirmed" : NOTICE[action];
  if (notice) tellOther(ctx, r, side, notice);
  tellRequest(ctx, r);
}

/** What was agreed with somebody is not moved from the agenda: it is finished or cancelled there, and its request says so. */
export function jobChanged(ctx: Context, before: Job, j: JobInput): void {
  const r = ctx.store.one<Request>("select * from requests where job_id = ?", j.id);
  if (!r) return;
  // A job with an invited account keeps its own life; only its customer cannot change while the account is in it.
  if (r.origin === "project_invite") { if (j.client_id !== before.client_id && (r.status === "confirmed" || r.status === "completed")) refuse("23514", "Unlink the customer account first"); return; }
  if (j.service !== before.service || j.client_id !== before.client_id || j.starts !== before.starts || j.ends !== before.ends) refuse("23514", "Use the appointment agreement workflow");
  if (j.cancelled === before.cancelled && j.stage === before.stage) return;
  if (r.status === "cancelled" || r.status === "completed" || (!j.cancelled && j.stage !== "scheduled" && j.stage !== "completed")) refuse("23514", "Appointment state cannot be reopened");
  const from = instant(j.starts), to = instant(j.ends);
  if (j.cancelled && from !== null && from <= ctx.now) refuse("23514", "Appointment already started");
  const status: Status = j.cancelled ? "cancelled" : j.stage === "completed" ? "completed" : "confirmed";
  ctx.store.run("update requests set status = ?, revision = revision + 1, updated_at = ? where id = ?", status, ctx.now, r.id);
  logEvent(ctx, requestOf(ctx, r.id)!, "provider", j.cancelled ? "cancel" : j.stage === "completed" ? "completed" : "agenda_updated", "", from, to);
}
