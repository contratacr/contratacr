import { PRO_DOC_FORMATS, isProDocMime } from "../file-formats";
import { announce, commands, event, type Context } from "./command";
import { refuse } from "./errors";
import { isId, isPlain, isRevision, only, uuid } from "./input";
import { jobOf } from "./jobs";
import { within } from "./opportunity";
import { requestOf, type Request } from "./requests";
import { iso } from "./store";
import { jobFor, pageOf } from "./work";

// The files of a job, and the ones that its client was given (pro_work_file_*). The bytes are in R2, in `<owner>/<file>.<extension>`: the route asks for a place
// (`reserve`), puts them there, checks them and says so (`ready`). Until then the file is not given to anybody; once shared it is not taken back or changed.

export const QUOTA = 2_147_483_648;
const MOST = 500, BYTES = 20_971_520, HASH = /^[a-f0-9]{64}$/;
export type File = { id: string; entity_id: string; name: string; mime: string; size: number; sha256: string; object_key: string; created_at: number; source_name: string; raw_sha256: string; ready: number; client: string | null; service: string | null; shared_at: number | null };
export const FILES = "select f.id, f.entity_id, f.name, f.mime, f.size, f.sha256, f.object_key, f.created_at, j.source_name, j.raw_sha256, j.ready, j.client, j.service, j.shared_at from files f join job_files j on j.file_id = f.id";
const fileOf = (ctx: Context, id: string) => ctx.store.one<File>(`${FILES} where f.id = ?`, id);
export const out = (f: File) => ({ id: f.id, workId: f.entity_id, name: f.name, mimeType: f.mime, sizeBytes: f.size, sha256: f.sha256, revision: f.shared_at === null ? 1 : 2, ready: f.ready === 1, createdAt: iso(f.created_at), publishedAt: f.shared_at === null ? null : iso(f.shared_at) });
export const bytes = (f: File) => ({ objectPath: f.object_key, name: f.name, mimeType: f.mime, sizeBytes: f.size, sha256: f.sha256 });
const isName = (v: unknown): v is string => isPlain(v, 160) && v.length > 0 && !/[\u0000-\u001f\u007f-\u009f/\\]/.test(v);
/** Who asked for this job, while they can still be given something of it. */
function recipient(ctx: Context, job: string): Request | undefined {
  const r = ctx.store.one<{ id: string }>("select id from requests where job_id = ? and status in ('confirmed', 'completed')", job);
  return r && !jobOf(ctx, job)!.cancelled ? requestOf(ctx, r.id) : undefined;
}
export const sharing = (ctx: Context, job: string) => { const r = recipient(ctx, job); return { canShare: !!r, recipientId: r?.client ?? null, recipientName: r?.client_name ?? null }; };
/** After `after`, the last first. */
function rest(ctx: Context, rows: File[], after: unknown): File[] {
  if (after === null) return rows;
  const at = rows.findIndex((f) => f.id === uuid(after));
  return at < 0 ? refuse("22023", "Invalid file cursor") : rows.slice(at + 1);
}
const ORDER = "order by f.created_at desc, f.id desc", SEE = ["GET", "/api/pro/work-files"] as const, PUT = ["POST", "/api/pro/work-files"] as const;

export const jobfiles = commands({
  "jobfiles.list": { write: false, route: SEE, run(ctx, args) {
    within(args, ["workId", "after"]);
    const job = jobFor(ctx, args.workId, "P0002").id, { rows, nextCursor } = pageOf(rest(ctx, ctx.store.all<File>(`${FILES} where f.entity = 'job' and f.entity_id = ? ${ORDER}`, job), args.after ?? null));
    return { workId: job, items: rows.map(out), nextCursor, ...sharing(ctx, job) };
  } },
  "jobfiles.read": { write: false, route: SEE, run(ctx, args) {
    only(args, ["fileId", "workId"], "Invalid file query");
    const job = jobFor(ctx, args.workId, "P0002").id, f = fileOf(ctx, uuid(args.fileId));
    return f && f.entity_id === job ? { file: out(f), ...sharing(ctx, job) } : refuse("P0002", "File unavailable");
  } },
  /** Where its bytes are, for whoever works here. */
  "jobfiles.open": { write: false, route: SEE, run(ctx, args) {
    only(args, ["fileId"], "Invalid file query");
    const f = fileOf(ctx, uuid(args.fileId)); return f?.ready ? bytes(f) : refuse("P0002", "File unavailable");
  } },
  "jobfiles.reserve": { write: true, route: PUT, run(ctx, args) {
    only(args, ["fileId", "mimeType", "name", "rawSha256", "sha256", "sizeBytes", "sourceName", "workId"], "Invalid file fields");
    const { mimeType: mime, name, sourceName, rawSha256, sha256, sizeBytes } = args, id = uuid(args.fileId), { store } = ctx;
    if (typeof mime !== "string" || !isProDocMime(mime) || !isName(name) || !isName(sourceName) || typeof rawSha256 !== "string" || !HASH.test(rawSha256) || typeof sha256 !== "string" || !HASH.test(sha256) || !isRevision(sizeBytes) || sizeBytes < 1 || sizeBytes > BYTES) return refuse("22023", "Invalid file metadata");
    const { ext } = PRO_DOC_FORMATS[mime]; if (!name.endsWith(`.${ext}`)) refuse("22023", "Invalid file metadata");
    const job = jobFor(ctx, args.workId).id, before = fileOf(ctx, id);
    // The same file again, after an upload that was cut, has the same place.
    if (before) return before.entity_id === job && before.name === name && before.source_name === sourceName && before.mime === mime && before.raw_sha256 === rawSha256 && before.sha256 === sha256 && before.size === sizeBytes ? { file: out(before), objectPath: before.object_key } : refuse("22023", "Upload identity reused with different bytes or metadata");
    if (store.one<{ n: number }>("select count(*) n from files where entity = 'job' and entity_id = ?", job)!.n >= MOST) refuse("54000", "File limit reached");
    if (store.one<{ n: number }>("select coalesce(sum(size), 0) n from files where entity = 'job'")!.n + sizeBytes > QUOTA) refuse("54000", "Storage quota exceeded");
    store.insert("files", { id, entity: "job", entity_id: job, name, mime, size: sizeBytes, sha256, object_key: `${ctx.owner}/${id}.${ext}`, created_at: ctx.now });
    store.insert("job_files", { file_id: id, source_name: sourceName, raw_sha256: rawSha256 });
    const f = fileOf(ctx, id)!; return { file: out(f), objectPath: f.object_key };
  } },
  "jobfiles.ready": { write: true, route: PUT, run(ctx, args) {
    only(args, ["fileId", "sha256"], "Invalid file");
    const f = fileOf(ctx, uuid(args.fileId)) ?? refuse("42501", "Upload not reserved"); if (f.sha256 !== args.sha256) refuse("22023", "Upload content changed");
    ctx.store.run("update job_files set ready = 1 where file_id = ?", f.id);
    return { file: out(fileOf(ctx, f.id)!) };
  } },
  /** To the person who asked for the job, whom the business sees before: if it is another one now, nothing is given. */
  "jobfiles.share": { write: true, route: PUT, run(ctx, args) {
    only(args, ["fileId", "recipientId", "revision", "workId"], "Invalid publication fields"); if (args.revision !== 1 || !isId(args.recipientId)) refuse("22023", "Invalid publication fields");
    const job = jobFor(ctx, args.workId), f = fileOf(ctx, uuid(args.fileId)), linked = ctx.store.one<{ client: string }>("select client from requests where job_id = ?", job.id);
    if (!linked || !f || f.entity_id !== job.id) return refuse("42501", "Not available to share");
    if (f.shared_at !== null) refuse("40001", "File changed");
    if (!f.ready) refuse("22023", "Upload is not ready");
    if (linked.client !== args.recipientId) refuse("40001", "Recipient changed");
    const r = recipient(ctx, job.id) ?? refuse("42501", "Customer unavailable");
    ctx.store.run("update job_files set client = ?, client_name = ?, service = ?, shared_at = ? where file_id = ?", r.client, r.client_name, job.service, ctx.now, f.id);
    announce(ctx, "given", f.id, { client: r.client, made: ctx.now }); const file = out(fileOf(ctx, f.id)!); event(ctx, "share", "job_file", f.id, null, file, ctx.id); return { file };
  } },

  // For whoever asked for the job: only what was given to them, and only while the request is theirs.
  "bookings.files": { write: false, route: "client", run(ctx, args) {
    within(args, ["id", "after"]);
    const r = theirs(ctx, args.id), job = r?.job_id ?? null; if (job === null) return refuse("P0002", "Appointment unavailable");
    const { rows, nextCursor } = pageOf(rest(ctx, ctx.store.all<File>(`${FILES} where f.entity = 'job' and f.entity_id = ? and j.shared_at is not null and j.client = ? ${ORDER}`, job, ctx.session.person.id), args.after ?? null));
    return { items: rows.map((f) => ({ id: f.id, name: f.name, mimeType: f.mime, sizeBytes: f.size, sha256: f.sha256, publishedAt: iso(f.shared_at!), service: f.service })), nextCursor };
  } },
  "bookings.file": { write: false, route: "client", run(ctx, args) {
    only(args, ["fileId"], "Invalid file query");
    const f = fileOf(ctx, uuid(args.fileId)), mine = f && f.shared_at !== null && f.client === ctx.session.person.id && ctx.store.one("select 1 x from requests where job_id = ? and client = ?", f.entity_id, f.client);
    return f && mine ? bytes(f) : refuse("P0002", "File unavailable");
  } },
});
const theirs = (ctx: Context, id: unknown) => { const r = requestOf(ctx, uuid(id)); return r?.client === ctx.session.person.id ? r : undefined; };
