import { announce, commands, nameOf, type Args, type Command, type Context } from "./command";
import { refuse } from "./errors";
import { btrim, isPlain, isRevision, only, size, uuid } from "./input";
import { COLUMNS, jobOf, type Job } from "./jobs";
import { within } from "./opportunity";
import { authorize, entitled } from "./permissions";
import { iso } from "./store";
import { changeTask, work, type Task } from "./work";

// The people of only one job (pro_team_*): somebody of outside who, with a code, sees the tasks of that job and says something; whoever contributes also finishes them. They are
// not of the team of the business (team.ts), and they see nothing else of it. For the business acts its owner, or whoever of its team may use this route.

export type Crew = { id: string; job_id: string; person: string; name: string; role: string; active: number; revision: number; invite_id: string; created_at: number; updated_at: number };
type Invite = { id: string; job_id: string; email: string; role: string; code_hash: string; status: string; revision: number; created_at: number; expires_at: number; accepted_by: string | null; crew_id: string | null; accept_id: string | null };
type Note = { id: string; person: string; person_name: string; body: string; at: number };
const PAGE = 20, OPEN_MS = 72 * 3_600_000, HASH = /^[a-f0-9]{64}$/, EMAIL = /^[^\s@]+@[^\s@]+[.][^\s@]+$/, PATH = "/api/pro/team", SEE = ["GET", PATH] as const, PUT = ["POST", PATH] as const;
const isRole = (v: unknown): v is string => v === "viewer" || v === "contributor", no = () => refuse("42501", "Forbidden");
const me = (ctx: Context) => ctx.session.person.id;
export const crewOf = (ctx: Context, id: string) => ctx.store.one<Crew>("select * from crew where id = ?", id);
const inviteOf = (ctx: Context, id: string) => ctx.store.one<Invite>("select * from crew_invites where id = ?", id);
/** The job, of whoever acts for the business. */
const jobHere = (ctx: Context, id: unknown): Job => (typeof id === "string" && size(id) >= 1 && size(id) <= 160 ? jobOf(ctx, id) ?? no() : refuse("22023", "Invalid job identity"));
const seen = (v: unknown): number => (isRevision(v) && v >= 1 && v <= 2147483646 ? v : refuse("22023", "Invalid revision"));

const forBusiness = (ctx: Context, path: string, method: string) => !!ctx.who && authorize(ctx.store, ctx.session, ctx.who, method, path, ctx.now).allowed;
/** Who asks, by the grant of one job: for the business, or the person of that grant while it lasts. To write, that person has to be of the ones who contribute. */
export function acting(ctx: Context, id: unknown, path: string, write: boolean): { g: Crew; own: boolean } {
  const g = crewOf(ctx, uuid(id)); if (!g || !entitled(ctx.session.owner, ctx.now)) return no();
  if (forBusiness(ctx, path, write ? "POST" : "GET")) return { g, own: true };
  return g.person === me(ctx) && g.active === 1 && (!write || g.role === "contributor") ? { g, own: false } : no();
}
export const crewOut = (ctx: Context, g: Crew) => ({ id: g.id, ownerId: ctx.owner, workId: g.job_id, userId: g.person, displayName: g.name, role: g.role, active: g.active === 1, revision: g.revision, canAssign: g.active === 1 && g.role === "contributor" });
const inviteOut = (ctx: Context, i: Invite) => ({ id: i.id, ownerId: ctx.owner, workId: i.job_id, email: i.email, role: i.role, status: i.status === "pending" && i.expires_at <= ctx.now ? "expired" : i.status, revision: i.revision, createdAt: iso(i.created_at), expiresAt: iso(i.expires_at) });
export const ownerName = (ctx: Context) => { const o = ctx.session.owner!, cut = (v: string) => [...btrim(v)].slice(0, 160).join(""); return cut(o.businessName) || cut(o.name); };
/** The job, as whoever was invited to it sees it. */
export function sharedOut(ctx: Context, g: Crew) {
  const j = jobOf(ctx, g.job_id)!;
  return { id: g.id, workId: g.job_id, role: g.role, revision: g.revision, ownerId: ctx.owner, ownerName: ownerName(ctx), service: j.service, stage: j.stage, cancelled: j.cancelled === 1, canContribute: forBusiness(ctx, PATH, "POST") || (g.active === 1 && g.role === "contributor") };
}
const noteOut = (n: Note) => ({ id: n.id, actorId: n.person, actorName: n.person_name, text: n.body, at: iso(n.at) });
export function assignmentOf(ctx: Context, task: string) {
  const a = ctx.store.one<{ crew_id: string; name: string; active: number }>("select a.crew_id, a.name, coalesce(c.active = 1 and c.role = 'contributor' and c.invite_id = a.invite_id, 0) active from task_crew a left join crew c on c.id = a.crew_id where a.task_id = ?", task);
  return a ? { grantId: a.crew_id, name: a.name, active: a.active === 1 } : null;
}
export const crewTaskOut = (ctx: Context, t: Task) => ({ id: t.id, title: t.title, dueDate: t.due, status: t.status, revision: t.revision, assignment: assignmentOf(ctx, t.id) });
export const liveTask = (ctx: Context, job: string, id: unknown): Task => ctx.store.one<Task>("select * from job_tasks where job_id = ? and id = ? and archived = 0", job, uuid(id)) ?? no();

/** The next twenty, after the one that was the last. */
export function pageAfter<T extends { id: string }>(rows: T[], after: unknown, message: string): { rows: T[]; nextCursor: string | null } {
  let from = 0;
  if (after !== null && after !== undefined) { const at = rows.findIndex((r) => r.id === after); if (at < 0) refuse("22023", message); from = at + 1; }
  const page = rows.slice(from, from + PAGE); return { rows: page, nextCursor: rows.length > from + PAGE ? page[PAGE - 1].id : null };
}
const tellCrew = (ctx: Context, g: Crew) => announce(ctx, "crew", g.id, { client: g.person, made: g.created_at, ...(g.active === 1 ? {} : { left: true }) });
const tellInvite = (ctx: Context, i: Invite) => announce(ctx, "invite", i.code_hash, i.status === "pending" ? { until: i.expires_at } : null);
type Said = { task?: Task; crew?: Crew; role?: string; before?: unknown; after: unknown };
function wrote(ctx: Context, action: string, job: string, { task, crew, role, before, after }: Said, key: string = ctx.id) {
  ctx.store.insert("crew_events", { id: crypto.randomUUID(), job_id: job, person: me(ctx), person_name: nameOf(ctx), action_id: key, action, task_id: task?.id ?? null, title: task?.title ?? null, crew_id: crew?.id ?? null, role: role ?? null, before: before == null ? null : JSON.stringify(before), after: JSON.stringify(after), at: ctx.now });
}
const short = (g: Crew) => ({ role: g.role, active: g.active === 1, revision: g.revision }), shortInvite = (i: Invite) => ({ role: i.role, status: i.status, revision: i.revision });
const answer = (ctx: Context, action: string, job: string, more: object) => ({ action, ownerId: ctx.owner, workId: job, ...more });

function closeInvite(ctx: Context, i: Invite, key?: string): Invite {
  ctx.store.run("update crew_invites set status = 'revoked', revision = revision + 1 where id = ?", i.id); const after = inviteOf(ctx, i.id)!;
  tellInvite(ctx, after); wrote(ctx, "cancel_invite", i.job_id, { role: after.role, before: shortInvite(i), after: shortInvite(after) }, key); return after;
}
function changeCrew(ctx: Context, g: Crew, action: "set_role" | "revoke", role: string, key?: string): Crew {
  ctx.store.run("update crew set role = ?, active = ?, revision = revision + 1, updated_at = ? where id = ?", role, action === "revoke" ? 0 : 1, ctx.now, g.id); const after = crewOf(ctx, g.id)!;
  tellCrew(ctx, after); wrote(ctx, action, g.job_id, { crew: after, role: after.role, before: short(g), after: short(after) }, key); return after;
}
/** Whoever leaves the team of the business also leaves the jobs where they were on their own, and loses the invitations that were waiting (pro_company_member_jobs_end). */
export function endCrew(ctx: Context, person: string, emails: string[]): void {
  const mails = emails.map((e) => btrim(e).toLowerCase()).filter(Boolean), invites = ctx.store.all<Invite>("select * from crew_invites where status = 'pending' order by job_id, id").filter((i) => mails.includes(i.email)), grants = ctx.store.all<Crew>("select * from crew where person = ? and active = 1 order by job_id", person);
  for (const job of [...new Set([...invites, ...grants].map((x) => x.job_id))].sort()) {
    for (const i of invites) if (i.job_id === job) closeInvite(ctx, i, crypto.randomUUID()); for (const g of grants) if (g.job_id === job) changeCrew(ctx, g, "revoke", g.role, crypto.randomUUID());
  }
}
/** Whoever may still see what a change of theirs answered. */
const still = (ctx: Context, args: Args) => { acting(ctx, args.grantId, PATH, true); };
function moveTask(action: "complete" | "reopen"): Command {
  const [from, to] = action === "complete" ? ["open", "done"] : ["done", "open"];
  return { write: true, route: "person", again: still, run(ctx, args) {
    only(args, ["grantId", "revision", "taskId"], "Invalid team task action"); uuid(args.taskId); seen(args.revision); const { g } = acting(ctx, args.grantId, PATH, true), t = liveTask(ctx, g.job_id, args.taskId), before = crewTaskOut(ctx, t);
    changeTask(ctx, { workId: g.job_id, taskId: t.id, revision: args.revision }, action, (x) => x.status === from, { status: to }); const task = liveTask(ctx, g.job_id, t.id), after = crewTaskOut(ctx, task);
    wrote(ctx, action, g.job_id, { task, crew: g, role: g.role, before, after }); return answer(ctx, action, g.job_id, { task: after });
  } };
}

export const crew = commands({
  // Of the business.
  "crew.jobs": { write: false, route: SEE, run(ctx, args) {
    within(args, ["after"]); const all = ctx.store.all<Job>(`select ${COLUMNS} from jobs order by id`);
    if (args.after != null && (!isPlain(args.after, 160) || !args.after)) refuse("22023", "Invalid team work cursor");
    const { rows, nextCursor } = pageAfter(all, args.after, "Invalid team work cursor"); return { items: rows.map((j) => ({ id: j.id, service: j.service, stage: j.stage, cancelled: j.cancelled === 1, start: j.starts })), nextCursor };
  } },
  "crew.read": { write: false, route: SEE, run(ctx, args) {
    within(args, ["after", "kind", "workId"]); const job = typeof args.workId === "string" ? jobOf(ctx, args.workId) ?? no() : no(), { kind = "members" } = args; if (args.after != null) uuid(args.after);
    if (kind === "members") { const { rows, nextCursor } = pageAfter(ctx.store.all<Crew>("select * from crew where job_id = ? order by id", job.id), args.after, "Invalid member cursor"); return { workId: job.id, items: rows.map((g) => crewOut(ctx, g)), nextCursor }; }
    if (kind !== "invites") refuse("22023", "Invalid team view");
    const { rows, nextCursor } = pageAfter(ctx.store.all<Invite>("select * from crew_invites where job_id = ? order by id", job.id), args.after, "Invalid invitation cursor"); return { workId: job.id, items: rows.map((i) => inviteOut(ctx, i)), nextCursor };
  } },
  "crew.audit": { write: false, route: SEE, run(ctx, args) {
    within(args, ["after", "workId"]); const job = typeof args.workId === "string" ? jobOf(ctx, args.workId) ?? no() : no(); if (args.after != null) uuid(args.after);
    const { rows, nextCursor } = pageAfter(ctx.store.all<{ id: string; person: string; person_name: string; action_id: string; action: string; task_id: string | null; title: string | null; crew_id: string | null; role: string | null; before: string | null; after: string; at: number }>("select * from crew_events where job_id = ? order by at desc, id desc", job.id), args.after, "Invalid audit cursor"), who = (v: string | null) => (v === null ? null : ((JSON.parse(v) as { assignment?: unknown }).assignment ?? null));
    return { workId: job.id, items: rows.map((e) => ({ id: e.id, actionId: e.action_id, actorId: e.person, actorName: e.person_name, action: e.action, at: iso(e.at), taskId: e.task_id, title: e.title, grantId: e.crew_id, role: e.role, assignmentBefore: who(e.before), assignmentAfter: who(e.after) })), nextCursor };
  } },
  /** Whom a task of a job may be of, and of whom it is (pro_work_task_assignees). */
  "crew.assignees": { write: false, route: ["GET", "/api/pro/work-tasks"], run(ctx, args) {
    only(args, ["tasks", "workId"], "Invalid assignee query"); const { tasks } = args; if (!isPlain(args.workId, 160) || !args.workId || !Array.isArray(tasks) || tasks.length > 20) return refuse("22023", "Invalid assignee query");
    const job = jobOf(ctx, args.workId) ?? refuse("P0002", "Job unavailable"), { store } = ctx, all = store.all<Crew>("select * from crew order by lower(name), id"), here = all.filter((g) => g.job_id === job.id), others = new Map<string, Crew>();
    for (const g of all) if (g.job_id !== job.id && g.active && btrim(g.name) && !here.some((h) => h.person === g.person)) { const o = others.get(g.person); if (!o || o.updated_at < g.updated_at) others.set(g.person, g); }
    const assignments = tasks.flatMap((id) => { const t = store.one<Task>("select * from job_tasks where id = ? and job_id = ?", uuid(id), job.id), a = t && assignmentOf(ctx, t.id); return a ? [[t.id, a]] : []; });
    return { workId: job.id, members: here.sort((a, b) => b.active - a.active).slice(0, 50).map((g) => ({ grantId: g.id, name: g.name, role: g.role, active: g.active === 1, canAssign: g.active === 1 && g.role === "contributor" })), others: [...others.values()].sort((a, b) => (a.person < b.person ? -1 : 1)).slice(0, 20).map((g) => g.name).sort((a, b) => a.localeCompare(b, "es")).map((name) => ({ name })), assignments: Object.fromEntries(assignments) };
  } },
  "crew.people": { write: false, route: ["GET", "/api/pro/time-tracking"], run(ctx, args) {
    only(args, ["workId"], "Invalid time query"); return { people: ctx.store.all<Crew>("select * from crew where job_id = ? and active = 1 order by lower(name), id", String(args.workId)).map((g) => ({ grantId: g.id, name: btrim(g.name) || "Miembro", self: false, memberUserId: g.person })) };
  } },
  "crew.invite": { write: true, route: PUT, run(ctx, args) {
    only(args, ["codeHash", "email", "role", "workId"], "Invalid invitation fields"); const { email, role, codeHash } = args;
    if (typeof email !== "string" || email !== btrim(email).toLowerCase() || size(email) < 3 || size(email) > 254 || !EMAIL.test(email) || !isRole(role)) return refuse("22023", "Invalid invitation"); if (typeof codeHash !== "string" || !HASH.test(codeHash)) return refuse("22023", "Invalid code hash");
    const job = jobHere(ctx, args.workId); ctx.store.insert("crew_invites", { id: ctx.id, job_id: job.id, email, role, code_hash: codeHash, created_at: ctx.now, expires_at: ctx.now + OPEN_MS });
    const i = inviteOf(ctx, ctx.id)!; tellInvite(ctx, i); wrote(ctx, "invite", job.id, { role, after: shortInvite(i) }); return answer(ctx, "invite", job.id, { invite: inviteOut(ctx, i) });
  } },
  "crew.cancel_invite": { write: true, route: PUT, run(ctx, args) {
    only(args, ["inviteId", "revision", "workId"], "Invalid invitation cancellation"); const id = uuid(args.inviteId), rev = seen(args.revision), job = jobHere(ctx, args.workId), i = inviteOf(ctx, id); if (!i || i.job_id !== job.id) return no();
    if (rev !== i.revision || i.status === "accepted") refuse("40001", "Invitation changed"); if (i.status !== "pending") refuse("22023", "Invitation unavailable");
    return answer(ctx, "cancel_invite", job.id, { invite: inviteOut(ctx, closeInvite(ctx, i, ctx.id)) });
  } },
  "crew.set_role": { write: true, route: PUT, run(ctx, args) {
    only(args, ["grantId", "revision", "role", "workId"], "Invalid member change"); if (!isRole(args.role)) return refuse("22023", "Invalid role"); return changed(ctx, args, "set_role", args.role);
  } },
  "crew.revoke": { write: true, route: PUT, run(ctx, args) { only(args, ["grantId", "revision", "workId"], "Invalid member change"); return changed(ctx, args, "revoke", null); } },
  /** Of whom a task is; without anybody, of nobody. */
  "crew.assign": { write: true, route: PUT, run(ctx, args) {
    only(args, ["assigneeGrantId", "revision", "taskId", "workId"], "Invalid assignment fields"); const rev = seen(args.revision), id = uuid(args.taskId), to = args.assigneeGrantId === null ? null : uuid(args.assigneeGrantId), job = jobHere(ctx, args.workId), g = to === null ? null : crewOf(ctx, to), { store } = ctx;
    if (to !== null && (!g || g.job_id !== job.id || !g.active || g.role !== "contributor")) refuse("40001", "Member unavailable");
    const t = liveTask(ctx, job.id, id), before = crewTaskOut(ctx, t); if (t.revision !== rev) refuse("40001", "Task changed");
    if (g) store.run("insert into task_crew(task_id, crew_id, invite_id, name, updated_at) values(?, ?, ?, ?, ?) on conflict(task_id) do update set crew_id = excluded.crew_id, invite_id = excluded.invite_id, name = excluded.name, updated_at = excluded.updated_at", t.id, g.id, g.invite_id, g.name, ctx.now); else store.run("delete from task_crew where task_id = ?", t.id);
    changeTask(ctx, { workId: job.id, taskId: t.id, revision: rev }, "update", () => true, {}); const task = liveTask(ctx, job.id, id), after = crewTaskOut(ctx, task);
    wrote(ctx, "assign", job.id, { task, crew: g ?? undefined, before, after }); return answer(ctx, "assign", job.id, { task: after });
  } },

  // Of whoever was invited; the business may do them too.
  "crew.accept": { write: true, route: "person", again(ctx, args) { const i = taken(ctx, args), g = i.crew_id === null ? undefined : crewOf(ctx, i.crew_id); if (i.accepted_by !== me(ctx) || i.accept_id !== ctx.id || !g?.active || g.invite_id !== i.id) no(); }, run(ctx, args) {
    const i = taken(ctx, args), { store } = ctx, before = store.one<Crew>("select * from crew where job_id = ? and person = ?", i.job_id, me(ctx));
    if (i.status !== "pending" || i.expires_at <= ctx.now || before?.active) refuse("42501", "Code unavailable"); if (before && before.revision >= 2147483647) refuse("54000", "Member revision exhausted");
    if (before) store.run("update crew set role = ?, active = 1, revision = revision + 1, invite_id = ?, name = ?, updated_at = ? where id = ?", i.role, i.id, nameOf(ctx), ctx.now, before.id);
    else store.insert("crew", { id: crypto.randomUUID(), job_id: i.job_id, person: me(ctx), name: nameOf(ctx), role: i.role, invite_id: i.id, created_at: ctx.now, updated_at: ctx.now });
    const g = store.one<Crew>("select * from crew where job_id = ? and person = ?", i.job_id, me(ctx))!; store.run("update crew_invites set status = 'accepted', revision = revision + 1, accepted_by = ?, crew_id = ?, accept_id = ? where id = ?", me(ctx), g.id, ctx.id, i.id);
    tellInvite(ctx, inviteOf(ctx, i.id)!); tellCrew(ctx, g); wrote(ctx, "accept", g.job_id, { crew: g, role: g.role, before: before && short(before), after: short(g) }); return answer(ctx, "accept", g.job_id, { grant: crewOut(ctx, g) });
  } },
  /** The jobs of this business where whoever asks is, for the list of all of them. */
  "crew.mine": { write: false, route: "question", run(ctx) {
    return { items: !ctx.store.opened() || ctx.session.person.disabled || !entitled(ctx.session.owner, ctx.now) ? [] : ctx.store.all<Crew>("select * from crew where person = ? and active = 1 order by id", me(ctx)).map((g) => sharedOut(ctx, g)) };
  } },
  "crew.tasks": { write: false, route: "person", run(ctx, args) {
    within(args, ["after", "grantId"]); const { g } = acting(ctx, args.grantId, PATH, false); if (args.after != null) uuid(args.after); const { rows, nextCursor } = pageAfter(ctx.store.all<Task>("select * from job_tasks where job_id = ? and archived = 0 order by coalesce(due, '9999-12-31'), id", g.job_id), args.after, "Invalid team task cursor");
    return { grant: sharedOut(ctx, g), items: rows.map((t) => crewTaskOut(ctx, t)), nextCursor };
  } },
  // What is planned in that job (work.ts), with the same answer; of the milestones, only the ones that are still there.
  "crew.schedule": { write: false, route: "person", run: (ctx, { grantId, ...args }) => work["schedule.read"].run(ctx, { ...args, workId: acting(ctx, grantId, "/api/pro/work-schedule", false).g.job_id }) },
  "crew.options": { write: false, route: "person", run: (ctx, { grantId, ...args }) => work["schedule.options"].run(ctx, { ...args, workId: acting(ctx, grantId, "/api/pro/work-schedule", false).g.job_id }) },
  "crew.milestones": { write: false, route: "person", run(ctx, { grantId, ...args }) { const { g } = acting(ctx, grantId, "/api/pro/work-schedule", false); return args.status === "archived" ? no() : work["milestones.list"].run(ctx, { ...args, workId: g.job_id }); } },
  "crew.notes": { write: false, route: "person", run(ctx, args) {
    within(args, ["after", "grantId"]); const { g } = acting(ctx, args.grantId, PATH, false); if (args.after != null) uuid(args.after); const { rows, nextCursor } = pageAfter(ctx.store.all<Note>("select * from crew_notes where job_id = ? order by at desc, id desc", g.job_id), args.after, "Invalid team comment cursor");
    return { grant: sharedOut(ctx, g), items: rows.map(noteOut), nextCursor };
  } },
  "crew.comment": { write: true, route: "person", again: still, run(ctx, args) {
    only(args, ["grantId", "text"], "Invalid team comment"); const body = isPlain(args.text, 16_000) ? btrim(args.text) : "", id = uuid(args.grantId); if (size(body) < 1 || size(body) > 1000) refuse("22023", "Invalid comment"); const { g } = acting(ctx, id, PATH, true);
    ctx.store.insert("crew_notes", { id: ctx.id, job_id: g.job_id, person: me(ctx), person_name: nameOf(ctx), body, at: ctx.now });
    wrote(ctx, "comment", g.job_id, { crew: g, role: g.role, after: { commentId: ctx.id } }); return answer(ctx, "comment", g.job_id, { comment: noteOut(ctx.store.one<Note>("select * from crew_notes where id = ?", ctx.id)!) });
  } },
  "crew.complete": moveTask("complete"), "crew.reopen": moveTask("reopen"),
  /** What a change of theirs left, as it is now, for a screen that lost the answer (pro_team_assignment_action_read). `null`: it is not of this business. */
  "crew.action": { write: false, route: "question", run(ctx, args) {
    only(args, ["actionId"], "Invalid action"); if (!ctx.store.opened()) return null; const { store } = ctx, r = store.one<{ command: string; args: string; result: string }>("select command, args, result from receipts where person = ? and id = ? and command like 'crew.%'", me(ctx), uuid(args.actionId)); if (!r) return null;
    const action = r.command.slice(5), said = JSON.parse(r.args) as Args, { workId } = JSON.parse(r.result) as { workId: string }; if (r.command.startsWith("crew.task_")) return null;
    if (["invite", "cancel_invite", "set_role", "revoke", "assign"].includes(action)) {
      if (!forBusiness(ctx, PATH, "GET")) no();
      if (action === "assign") return answer(ctx, action, workId, { task: crewTaskOut(ctx, liveTask(ctx, workId, said.taskId)) });
      return action.endsWith("invite") ? answer(ctx, action, workId, { invite: inviteOut(ctx, inviteOf(ctx, action === "invite" ? (args.actionId as string) : (said.inviteId as string))!) }) : answer(ctx, action, workId, { grant: crewOut(ctx, crewOf(ctx, said.grantId as string)!) });
    }
    if (action === "accept") {
      const i = store.one<Invite>("select * from crew_invites where code_hash = ?", said.codeHash as string); if (!i || i.status !== "accepted" || i.accepted_by !== me(ctx) || i.accept_id !== args.actionId) return no();
      const { g } = acting(ctx, i.crew_id, PATH, false); return g.active && g.invite_id === i.id ? answer(ctx, action, workId, { grant: crewOut(ctx, g) }) : no();
    }
    acting(ctx, said.grantId, PATH, true);
    if (action === "comment") return answer(ctx, action, workId, { comment: noteOut(store.one<Note>("select * from crew_notes where id = ?", args.actionId as string)!) });
    return answer(ctx, action, workId, { task: crewTaskOut(ctx, liveTask(ctx, workId, said.taskId)) });
  } },
});
/** The invitation of a code, for the account whose confirmed e-mail it is for. */
function taken(ctx: Context, args: Args): Invite {
  only(args, ["codeHash"], "Invalid acceptance fields"); if (typeof args.codeHash !== "string" || !HASH.test(args.codeHash)) return refuse("22023", "Invalid code hash");
  const i = ctx.store.one<Invite>("select * from crew_invites where code_hash = ?", args.codeHash), { email } = ctx.session.person;
  return i && email && btrim(email).toLowerCase() === i.email && me(ctx) !== ctx.owner && entitled(ctx.session.owner, ctx.now) ? i : refuse("42501", "Code unavailable");
}
function changed(ctx: Context, args: Args, action: "set_role" | "revoke", role: string | null) {
  const id = uuid(args.grantId), rev = seen(args.revision), job = jobHere(ctx, args.workId), g = crewOf(ctx, id); if (!g || g.job_id !== job.id) return no(); if (rev !== g.revision || !g.active) refuse("40001", "Member changed");
  return answer(ctx, action, job.id, { grant: crewOut(ctx, changeCrew(ctx, g, action, role ?? g.role, ctx.id)) });
}
