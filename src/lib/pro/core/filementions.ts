import { commands, type Args, type Context } from "./command";
import type { Crew } from "./crew";
import { refuse } from "./errors";
import { fileversions } from "./fileversions";
import { isId, isObject, only, uuid } from "./input";
import { jobOf } from "./jobs";
import { entitled } from "./permissions";
import { dayInCostaRica, iso } from "./store";
import { jobFor } from "./work";

// Who of the people of a job is mentioned in what its business says of a file (pro_work_file_comment_with_mentions and pro_work_file_mention_*). Whoever is mentioned reads a piece of
// it in their own notices: neither the file nor where it is.

const PATH = "/api/pro/file-mentions", MOST = 10, EXCERPT = 280;
type Notice = { id: string; person: string; comment_id: string; job_id: string; actor_name: string; crew_id: string; invite_id: string; service: string; file_name: string; version_no: number | null; excerpt: string; created_at: number; read_at: number | null };
const byName = (a: { name: string; userId: string }, b: { name: string; userId: string }) => { const x = a.name.toLowerCase(), y = b.name.toLowerCase(); return x < y ? -1 : x > y ? 1 : a.userId < b.userId ? -1 : 1; };
const mentionsOf = (ctx: Context, comment: string) => ctx.store.all<{ userId: string; name: string }>("select person userId, name from file_mentions where comment_id = ?", comment).sort(byName);
/** While the comment is not put away and whoever it is for is still in that job, by the same invitation. */
const allowed = (ctx: Context, n: Notice) => n.person === ctx.session.person.id && !ctx.session.person.disabled && entitled(ctx.session.owner, ctx.now) && !!ctx.store.one("select 1 x from file_comments where id = ? and thread = 'team' and archived_at is null", n.comment_id)
  && !!ctx.store.one("select 1 x from crew where id = ? and job_id = ? and person = ? and active = 1 and invite_id = ?", n.crew_id, n.job_id, n.person, n.invite_id);
const noticeFor = (ctx: Context, id: unknown): Notice => { const n = ctx.store.one<Notice>("select * from file_mention_notices where id = ?", uuid(id)); return n && allowed(ctx, n) ? n : refuse("42501", "Notice unavailable"); };
const out = (n: Notice) => ({ id: n.id, service: n.service, fileName: n.file_name, versionNo: n.version_no, authorName: n.actor_name, excerpt: n.excerpt, createdAt: iso(n.created_at), dayCr: dayInCostaRica(n.created_at), readAt: n.read_at === null ? null : iso(n.read_at) });

export const filementions = commands({
  "file_mentions.targets": { write: false, route: ["GET", PATH], run(ctx, args) {
    only(args, ["workId"], "Invalid mention query"); const job = jobFor(ctx, args.workId).id, all = ctx.store.all<Crew>("select * from crew where job_id = ? and active = 1 and person <> ? and name <> ''", job, ctx.owner);
    return { workId: job, items: all.map((c) => ({ userId: c.person, grantId: c.id, sourceInviteId: c.invite_id, name: c.name })).sort(byName).slice(0, 100) };
  } },
  "file_mentions.of": { write: false, route: ["GET", PATH], run(ctx, args) {
    only(args, ["comments", "workId"], "Invalid mention query"); const job = jobFor(ctx, args.workId).id, ids = args.comments; if (!Array.isArray(ids) || ids.length < 1 || ids.length > 20 || !ids.every(isId)) return refuse("22023", "Invalid comment list");
    return { workId: job, items: [...new Set(ids as string[])].sort().filter((id) => ctx.store.one("select 1 x from file_comments where id = ? and job_id = ? and thread = 'team'", id, job)).map((id) => ({ commentId: id, mentions: mentionsOf(ctx, id) })).filter((c) => c.mentions.length) };
  } },
  "file_mentions.comment": { write: true, route: ["POST", PATH], run(ctx, args) {
    const { mentions, ...said } = args; if (said.thread !== "team") refuse("22023", "Invalid mention comment fields"); if (!Array.isArray(mentions) || mentions.length < 1 || mentions.length > MOST) return refuse("22023", "Invalid mentions");
    const { store } = ctx, { comment } = fileversions["file_comments.create"].run(ctx, said as Args) as { comment: { id: string; familyId: string; versionNo: number | null; authorName: string; body: string } }, job = jobOf(ctx, args.workId as string)!, seen = new Set<string>();
    const file = store.one<{ name: string }>("select f.name from file_families x join file_versions v on v.family_id = x.id and v.n = coalesce(?2, x.current) join files f on f.id = v.file_id where x.id = ?1 union all select name from files where id = ?1 limit 1", comment.familyId, comment.versionNo)!.name;
    const letters = [...comment.body], excerpt = letters.length > EXCERPT ? `${letters.slice(0, EXCERPT - 1).join("")}…` : comment.body, notice = { comment_id: comment.id, job_id: job.id, actor: ctx.owner, actor_name: comment.authorName, service: [...job.service].slice(0, 160).join(""), file_name: file, version_no: comment.versionNo, excerpt, created_at: ctx.now };
    for (const m of mentions as unknown[]) {
      if (!isObject(m)) return refuse("22023", "Invalid mention target"); only(m, ["grantId", "sourceInviteId", "userId"], "Invalid mention target"); const { userId, grantId, sourceInviteId } = m;
      if (!isId(userId) || !isId(grantId) || !isId(sourceInviteId) || userId === ctx.owner || seen.has(userId)) return refuse("22023", "Invalid mention identity"); seen.add(userId);
      const to = store.one<Crew>("select * from crew where id = ? and job_id = ? and person = ? and active = 1 and invite_id = ? and name <> ''", grantId, job.id, userId, sourceInviteId) ?? refuse("40001", "Mention target changed");
      if (!comment.body.toLowerCase().includes(`@${to.name}`.toLowerCase())) refuse("22023", "Mention is not in the comment");
      store.insert("file_mentions", { comment_id: comment.id, person: userId, name: to.name, crew_id: to.id, invite_id: to.invite_id, created_at: ctx.now }); store.insert("file_mention_notices", { id: crypto.randomUUID(), person: userId, crew_id: to.id, invite_id: to.invite_id, ...notice });
    }
    return { comment, mentions: mentionsOf(ctx, comment.id) };
  } },
  /** Of whoever asks, in this business, the last first; the list of all of them is made outside (database-crew.ts). */
  "file_mentions.inbox": { write: false, route: "question", run(ctx, args) {
    only(args, ["status"], "Invalid inbox"); if (args.status !== "all" && args.status !== "unread") refuse("22023", "Invalid inbox status");
    const all = ctx.store.opened() ? ctx.store.all<Notice>("select * from file_mention_notices where person = ? order by created_at desc, id desc", ctx.session.person.id).filter((n) => allowed(ctx, n)) : [], unread = all.filter((n) => n.read_at === null); return { items: (args.status === "all" ? all : unread).map(out), unreadCount: unread.length };
  } },
  "file_mentions.mark_read": { write: true, route: "person", again(ctx, args) { noticeFor(ctx, args.noticeId); }, run(ctx, args) {
    only(args, ["noticeId"], "Invalid notice action"); const n = noticeFor(ctx, args.noticeId); ctx.store.run("update file_mention_notices set read_at = coalesce(read_at, ?) where id = ?", ctx.now, n.id); return { noticeId: n.id, readAt: iso(n.read_at ?? ctx.now) };
  } },
});
