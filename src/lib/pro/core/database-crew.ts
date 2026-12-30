import type { CoreResult } from "./client";
import { CLOSED, reach } from "./database-person";
import { given, input, no, orNull, told, yes, type Json, type Result, type Rpc, type Work } from "./database-tools";
import { businessesWith, businessOfCode } from "./where-today";

// The people of only one job (crew.ts, crewtalk.ts), as their routes ask for them. Whoever was invited has jobs in several businesses: the grant says of which one, the index
// says which business it is, and that business decides. What is of the business itself is asked in the one where whoever is signed in works.

const PAGE = 20, MOST = 100;
const whole = (v: Json) => v, notTheirs = (r: CoreResult) => !r.ok && (r.code === "42501" || r.code === "P0002");
/** In the business of whoever asks first; if that grant is not of it, in the one that gave it. */
async function byGrant(work: Work, grant: unknown, command: string, args: Json, tell: (r: CoreResult) => Result, id?: string): Promise<Result> {
  const ours = await work.ask(command, args, { id }); if (!ours.ok && ours.code === "P0002") return tell(ours);
  return reach(work, "crew", grant as string, CLOSED, ours, (owner) => work.ask(command, args, { id, owner }), (r) => tell(r));
}
/** All the businesses where whoever asks may have something of this: their own and the ones that invited them. `null`: it is not known. */
async function places(work: Work): Promise<(string | undefined)[] | null> { const found = await businessesWith("crew", work.owner, MOST); return typeof found === "string" ? null : [undefined, ...found.rows.map((r) => r.owner).filter((o) => o !== work.owner)]; }
/** What each one answers; one that is closed for whoever asks has nothing. `null`: one did not answer. */
async function everywhere(work: Work, command: string, args: Json): Promise<Json[] | null> {
  const all = await places(work); if (!all) return null; const said = await Promise.all(all.map((owner) => work.ask(command, args, owner === undefined ? {} : { owner })));
  return said.some((r) => !r.ok && !notTheirs(r)) ? null : said.flatMap((r) => (r.ok && r.value ? [r.value as Json] : []));
}
const LOST = () => no("One of the businesses did not answer"), refused = (message: string): Result => ({ data: null, error: { code: "42501", message } });
/** The first that has it. */
async function somewhere(work: Work, command: string, args: Json, id: string | undefined, none: Result): Promise<Result> {
  const all = await places(work); if (!all) return LOST();
  for (const owner of all) { const r = await work.ask(command, args, { id, ...(owner === undefined ? {} : { owner }) }); if (!notTheirs(r) && !(r.ok && r.value === null)) return told(r, whole); }
  return none;
}
/** One page of a list that is already in order. */
export function pageOf(items: Json[], after: unknown, more: Json, message: string): Result {
  const at = after == null ? -1 : items.findIndex((i) => i.id === after); if (after != null && at < 0) return { data: null, error: { code: "22023", message } };
  const rows = items.slice(at + 1, at + 1 + PAGE); return yes({ items: rows, nextCursor: items.length > at + 1 + PAGE ? rows[PAGE - 1].id : null, ...more });
}
export const byId = (a: Json, b: Json) => ((a.id as string) < (b.id as string) ? -1 : 1);
export const lastFirst = (a: Json, b: Json) => Date.parse(b.createdAt as string) - Date.parse(a.createdAt as string) || byId(b, a);
const bare = ({ replayed: _, ...v }: Json) => v, tellBare = (r: CoreResult) => told(r, bare), nullable = (r: CoreResult) => orNull(r, bare);

/** The notices of whoever asks, of all the businesses together, and one of them that was read. */
async function inbox(work: Work, command: string, p: Json): Promise<Result> {
  const all = await everywhere(work, command, { status: p.p_status }); if (!all) return LOST();
  return pageOf(all.flatMap((v) => v.items as Json[]).sort(lastFirst), p.p_after, { unreadCount: all.reduce((n, v) => n + (v.unreadCount as number), 0) }, "Invalid notice cursor");
}
async function markRead(work: Work, command: string, p: Json): Promise<Result> { const { action: _, actionId, ...args } = input(p.p_input), r = await somewhere(work, command, args, actionId, refused("Notice unavailable")); return r.data ? yes(bare(r.data as Json)) : r; }

const MINE = ["comment", "complete", "reopen"], ITS = ["invite", "cancel_invite", "set_role", "revoke"], page = (p: Json) => given({ after: p.p_after });
export const CREW: Record<string, Rpc> = {
  pro_team_owned_read: async ({ ask }, p) => told(await ask("crew.jobs", page(p))),
  pro_team_owner_read: async ({ ask }, p) => told(await ask("crew.read", { workId: p.p_work, kind: p.p_kind, ...page(p) })),
  pro_team_audit_read: async ({ ask }, p) => told(await ask("crew.audit", { workId: p.p_work, ...page(p) })),
  pro_team_shared_read: async (work, p) => {
    const all = await everywhere(work, "crew.mine", {}); if (!all) return LOST(); const own = await work.ask("team.manages"); if (!own.ok && !notTheirs(own)) return told(own);
    return pageOf(all.flatMap((v) => v.items as Json[]).sort(byId), p.p_after, { canManage: own.ok && own.value !== null }, "Invalid shared-work cursor");
  },
  pro_team_tasks_read: (work, p) => byGrant(work, p.p_grant, "crew.tasks", { grantId: p.p_grant, ...page(p) }, tellBare),
  pro_team_comments_read: (work, p) => byGrant(work, p.p_grant, "crew.notes", { grantId: p.p_grant, ...page(p) }, tellBare),
  pro_team_assignment_action_read: (work, p) => somewhere(work, "crew.action", { actionId: p.p_action }, undefined, yes(null)),
  pro_team_task_assign: async ({ ask }, p) => { const { action: _, actionId, ...args } = input(p.p_input); return told(await ask("crew.assign", args, { id: actionId })); },
  pro_team_mutate: async (work, p) => {
    const { action, actionId: id, ...args } = input(p.p_input); if (ITS.includes(action)) return told(await work.ask(`crew.${action}`, args, { id })); if (MINE.includes(action)) return byGrant(work, args.grantId, `crew.${action}`, args, tellBare, id); if (action !== "accept") return no();
    const found = await businessOfCode(args.codeHash as string); if (typeof found === "string") return no("It is not known of which business it is");
    return found.rows.length ? told(await work.ask("crew.accept", args, { id, owner: found.rows[0].owner })) : refused("Code unavailable");
  },
  pro_work_task_assignees: async ({ ask }, p) => orNull(await ask("crew.assignees", { workId: p.p_work, tasks: p.p_tasks })),

  pro_team_task_discussion_read: (work, p) => byGrant(work, p.p_grant, "crewtalk.read", { grantId: p.p_grant, taskId: p.p_task, kind: p.p_kind, ...page(p) }, tellBare),
  pro_team_task_mention_targets: (work, p) => byGrant(work, p.p_grant, "crewtalk.targets", { grantId: p.p_grant, taskId: p.p_task, ...page(p) }, tellBare),
  pro_team_task_mention_comment_proof: (work, p) => byGrant(work, p.p_grant, "crewtalk.proof", { grantId: p.p_grant, taskId: p.p_task, actionId: p.p_action }, nullable),
  pro_team_task_comment_with_mentions: (work, p) => { const { action: _, actionId, ...args } = input(p.p_input); return byGrant(work, args.grantId, "crewtalk.comment", args, tellBare, actionId); },
  pro_team_task_file_manage: (work, p) => { const { action, actionId, ...args } = input(p.p_input); return byGrant(work, args.grantId, `crewtalk.${action}`, args, (r) => told(r, whole), actionId); },
  pro_team_task_file_read: (work, p) => byGrant(work, p.p_grant, "crewtalk.file", { grantId: p.p_grant, taskId: p.p_task, fileId: p.p_file, proof: p.p_proof === true, open: p.p_binary === true }, nullable),
  // Its key is the file: the same one again has the same place, whatever was half way.
  pro_team_task_file_reserve: (work, p) => { const v = p.p_input as Json; return byGrant(work, v.grantId, "crewtalk.reserve", v, tellBare, crypto.randomUUID()); },
  pro_team_task_file_ready: (work, p) => byGrant(work, p.p_grant, "crewtalk.ready", { grantId: p.p_grant, taskId: p.p_task, fileId: p.p_file, sha256: p.p_sha256 }, tellBare, crypto.randomUUID()),
  pro_work_file_mention_targets: async ({ ask }, p) => told(await ask("file_mentions.targets", { workId: p.p_work })), pro_work_file_comment_mentions_read: async ({ ask }, p) => told(await ask("file_mentions.of", { workId: p.p_work, comments: p.p_comments })),
  pro_work_file_comment_with_mentions: async ({ ask }, p) => { const { action: _, actionId: id, ...args } = input(p.p_input); return tellBare(await ask("file_mentions.comment", args, { id })); },
  pro_work_file_mention_inbox: (work, p) => inbox(work, "file_mentions.inbox", p), pro_work_file_mention_notice_mark_read: (work, p) => markRead(work, "file_mentions.mark_read", p),
  pro_team_task_notice_inbox: (work, p) => inbox(work, "crewtalk.inbox", p), pro_team_task_notice_mark_read: (work, p) => markRead(work, "crewtalk.mark_read", p),
  pro_team_task_notice_open: (work, p) => somewhere(work, "crewtalk.open", { noticeId: p.p_notice }, undefined, refused("Notice unavailable")),
  pro_team_task_notice_action_read: (work, p) => somewhere(work, "crewtalk.marked", { actionId: p.p_action }, undefined, yes(null)),
};
/** What is planned in the job of a grant, for who was invited to it. */
export const planned = (work: Work, grant: unknown, command: "schedule" | "options" | "milestones", args: Json) => byGrant(work, grant, `crew.${command}`, { grantId: grant, ...args }, nullable);
