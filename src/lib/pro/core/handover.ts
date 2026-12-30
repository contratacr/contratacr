import { commands, type Args, type Context } from "./command";
import { refuse } from "./errors";
import { btrim, isObject, isPlain, isRevision, only, size, uuid } from "./input";
import { jobOf } from "./jobs";
import { within } from "./opportunity";
import { askedBy } from "./showing";
import { iso, type Store } from "./store";
import { jobFor } from "./work";

// What a business hands over when it finishes a job (pro_work_delivery_*): a report with what was done, a list and photos. It is written as a draft; each time that it is given to
// whoever asked for the job, that version stays as it was, and they say that they have it. The bytes of a photo are in `<owner>/<photo>.jpg`.

export const HANDOVER_FILES = "pro-work-delivery";
type Content = { summary: string; checklist: { label: string; done: boolean }[]; recommendations: string; photoIds: string[] };
type Version = { version: number; content: string; service: string; completed_at: string; published_at: number; acknowledged_at: number | null };
type Photo = { id: string; entity_id: string; name: string; object_key: string; ready: number };
const PHOTOS = 6, BYTES = 2_097_152, PAGE = 20, MOST = 100, HASH = /^[a-f0-9]{64}$/, EMPTY: Content = { summary: "", checklist: [], recommendations: "", photoIds: [] };
const FROM = "select f.id, f.entity_id, f.name, f.object_key, p.ready from files f join handover_photos p on p.file_id = f.id where";
const draftOf = (ctx: Context, job: string) => ctx.store.one<{ content: string; note: string; revision: number }>("select content, note, revision from handover_drafts where job_id = ?", job);
const start = (ctx: Context, job: string) => ctx.store.run("insert into handover_drafts(job_id, content, note, updated_at) values(?, ?, '', ?) on conflict(job_id) do nothing", job, JSON.stringify(EMPTY), ctx.now);
const shown = (v: { content: string }) => (JSON.parse(v.content) as Content).photoIds;

/** Whose each photo is now, for the index: of whoever was given the last version that has it. All of them, or those that are asked. */
export function tellPhotos(store: Store, now: number, some?: string[]): void {
  const of = new Map<string, unknown>(some?.map((id) => [id, null]));
  for (const v of store.all<{ client: string; content: string; published_at: number }>("select client, content, published_at from handovers order by published_at, version")) for (const id of shown(v)) if (!some || of.has(id)) of.set(id, { client: v.client, made: v.published_at });
  for (const [id, value] of of) store.insert("outbox", { topic: "given", key: id, value: JSON.stringify(value), at: now });
}
/** What was given to an account that is deleted. The draft and the photos are of the business. */
export function dropHandovers(store: Store, now: number, person: string): void {
  const photos = store.all<{ content: string }>("select content from handovers where client = ?", person).flatMap(shown); store.run("delete from handovers where client = ?", person); if (photos.length) tellPhotos(store, now, [...new Set(photos)]);
}

/** What the two sides see. `client`: only what was given to them. */
function view(ctx: Context, job: string, after: unknown, client: string | null) {
  const before = after === undefined ? Number.MAX_SAFE_INTEGER : isRevision(after) ? after : refuse("22023", "Invalid cursor"), rows = ctx.store.all<Version>("select version, content, service, completed_at, published_at, acknowledged_at from handovers where job_id = ?1 and (?2 is null or client = ?2) and version < ?3 order by version desc limit ?4", job, client, before, PAGE + 1);
  const all = ctx.store.all<Photo>(`${FROM} f.entity = 'handover' and f.entity_id = ? order by f.created_at, f.id`, job), given = client === null ? null : new Set(ctx.store.all<{ content: string }>("select content from handovers where job_id = ? and client = ?", job, client).flatMap(shown));
  const versions = rows.slice(0, PAGE).map((v) => ({ version: v.version, content: JSON.parse(v.content) as Content, service: v.service, completedAt: v.completed_at, publishedAt: iso(v.published_at), acknowledgedAt: v.acknowledged_at === null ? null : iso(v.acknowledged_at) }));
  const same = { workId: job, photos: all.filter((p) => !given || (p.ready === 1 && given.has(p.id))).map((p) => ({ id: p.id, name: p.name, ready: p.ready === 1 })), versions, nextCursor: rows.length > PAGE ? versions[PAGE - 1].version : null };
  if (client !== null) return { ...same, side: "client", canPublish: false, revision: 0, draft: null, internalNote: null };
  const d = draftOf(ctx, job), j = jobOf(ctx, job)!; return { ...same, side: "provider", canPublish: j.stage === "completed" && !j.cancelled && !!ctx.store.one("select 1 x from requests where job_id = ?", job), revision: d?.revision ?? 0, draft: d ? (JSON.parse(d.content) as Content) : EMPTY, internalNote: d?.note ?? "" };
}
function contentOf(ctx: Context, job: string, v: unknown): Content {
  const bad = () => refuse("22023", "Invalid content"), short = (x: unknown): x is string => isPlain(x, 2000); if (!isObject(v)) return bad(); only(v as Args, Object.keys(EMPTY), "Invalid content");
  const { summary, recommendations, checklist, photoIds } = v; if (!short(summary) || !short(recommendations) || !Array.isArray(checklist) || checklist.length > 20 || !Array.isArray(photoIds) || photoIds.length > PHOTOS) return bad();
  const items = checklist.map((e: unknown) => { if (!isObject(e) || Object.keys(e).sort().join() !== "done,label" || !isPlain(e.label, 1000) || !btrim(e.label) || size(btrim(e.label)) > 160 || typeof e.done !== "boolean") return refuse("22023", "Invalid checklist"); return { label: e.label, done: e.done }; });
  const ready = new Set(ctx.store.all<Photo>(`${FROM} f.entity = 'handover' and f.entity_id = ? and p.ready = 1`, job).map((p) => p.id)); if (new Set(photoIds).size !== photoIds.length || !photoIds.every((id) => ready.has(id as string))) refuse("42501", "Invalid photos");
  return { summary, checklist: items, recommendations, photoIds: photoIds as string[] };
}
/** The draft as whoever asks saw it. */
function draftFor(ctx: Context, args: Args) { const job = jobFor(ctx, args.workId); if (!isRevision(args.revision)) refuse("22023", "Invalid revision"); start(ctx, job.id); const d = draftOf(ctx, job.id)!; return d.revision === args.revision ? { job, draft: JSON.parse(d.content) as Content } : refuse("40001", "Changed revision"); }
const moved = (ctx: Context, job: string) => { ctx.store.run("update handover_drafts set revision = revision + 1, updated_at = ? where job_id = ?", ctx.now, job); return { workId: job, revision: draftOf(ctx, job)!.revision }; };

const SEE = ["GET", "/api/pro/work-delivery"] as const, PUT = ["POST", "/api/pro/work-delivery"] as const;
export const handover = commands({
  /** By the job; or by the request that it came from, as its client sees it. */
  "handover.read": { write: false, route: SEE, run(ctx, args) {
    within(args, ["workId", "requestId", "after"]); if (args.requestId === undefined) return view(ctx, jobFor(ctx, args.workId, "P0002").id, args.after, null);
    const r = ctx.store.one<{ job_id: string | null; client: string }>("select job_id, client from requests where id = ?", uuid(args.requestId)); return r?.job_id ? view(ctx, r.job_id, args.after, r.client) : refuse("P0002", "Report unavailable");
  } },
  "handover.photo_place": { write: false, route: SEE, run(ctx, args) { only(args, ["id"], "Invalid photo"); const p = ctx.store.one<Photo>(`${FROM} f.entity = 'handover' and f.id = ? and p.ready = 1`, uuid(args.id)); return p ? { path: p.object_key } : refuse("P0002", "Photo unavailable"); } },
  /** Where a photo goes, before its bytes are there. */
  "handover.photo": { write: true, route: PUT, run(ctx, args) {
    only(args, ["name", "sha256", "sizeBytes", "workId"], "Invalid photo"); const job = jobFor(ctx, args.workId).id, { name, sha256, sizeBytes } = args; start(ctx, job);
    if (ctx.store.one<{ n: number }>("select count(*) n from files where entity = 'handover' and entity_id = ?", job)!.n >= PHOTOS) refuse("54000", "Photo limit");
    if (!isPlain(name, 160) || !name || typeof sha256 !== "string" || !HASH.test(sha256) || !isRevision(sizeBytes) || sizeBytes < 1 || sizeBytes > BYTES) return refuse("23514", "Invalid photo");
    const path = `${ctx.owner}/${ctx.id}.jpg`; ctx.store.insert("files", { id: ctx.id, entity: "handover", entity_id: job, name, mime: "image/jpeg", size: sizeBytes, sha256, object_key: path, created_at: ctx.now }); ctx.store.insert("handover_photos", { file_id: ctx.id }); return { id: ctx.id, path, ready: false };
  } },
  "handover.photo_ready": { write: true, route: PUT, run(ctx, args) { only(args, ["id"], "Invalid photo"); const id = uuid(args.id); ctx.store.run("update handover_photos set ready = 1 where file_id = ?", id); return { ready: !!ctx.store.one("select 1 x from handover_photos where file_id = ?", id) }; } },
  "handover.save": { write: true, route: PUT, run(ctx, args) {
    only(args, ["content", "internalNote", "revision", "workId"], "Invalid save"); const { job } = draftFor(ctx, args), note = isPlain(args.internalNote, 2000) ? args.internalNote : refuse("22023", "Invalid content");
    ctx.store.run("update handover_drafts set content = ?, note = ? where job_id = ?", JSON.stringify(contentOf(ctx, job.id, args.content)), note, job.id); return moved(ctx, job.id);
  } },
  /** To the account that asked for the job, as it is written now. */
  "handover.publish": { write: true, route: PUT, run(ctx, args) {
    only(args, ["revision", "workId"], "Invalid publish"); const { job, draft } = draftFor(ctx, args), { store, now } = ctx; if (job.stage !== "completed" || job.cancelled || !btrim(draft.summary)) refuse("22023", "Complete the job and report first");
    const r = store.one<{ client: string }>("select client from requests where job_id = ?", job.id) ?? refuse("42501", "No linked client account"), version = store.one<{ n: number }>("select coalesce(max(version), 0) + 1 n from handovers where job_id = ?", job.id)!.n; if (version > MOST) refuse("54000", "Version limit");
    store.insert("handovers", { job_id: job.id, version, client: r.client, content: JSON.stringify(draft), service: job.service, completed_at: job.ends, published_at: now }); if (draft.photoIds.length) tellPhotos(store, now, draft.photoIds); return moved(ctx, job.id);
  } },

  // For whoever asked for the job: what was given to them, also when the request is not standing any more.
  "bookings.handover": { write: false, route: "client", run(ctx, args) { within(args, ["requestId", "after"]); return view(ctx, askedBy(ctx, args.requestId).job, args.after, ctx.session.person.id); } },
  "bookings.handover_photo": { write: false, route: "client", run(ctx, args) {
    only(args, ["id"], "Invalid photo"); const p = ctx.store.one<Photo>(`${FROM} f.entity = 'handover' and f.id = ? and p.ready = 1`, uuid(args.id));
    return p && ctx.store.all<{ content: string }>("select content from handovers where job_id = ? and client = ?", p.entity_id, ctx.session.person.id).some((v) => shown(v).includes(p.id)) ? { path: p.object_key } : refuse("P0002", "Photo unavailable");
  } },
  "bookings.have_handover": { write: true, route: "client", run(ctx, args) {
    only(args, ["requestId", "version"], "Invalid input"); const r = ctx.store.one<{ job_id: string | null }>("select job_id from requests where id = ? and client = ?", uuid(args.requestId), ctx.session.person.id), job = r?.job_id ?? refuse("42501", "Unavailable"), version = isRevision(args.version) ? args.version : refuse("22023", "Invalid input");
    if (!ctx.store.one("select 1 x from handovers where job_id = ? and version = ? and client = ?", job, version, ctx.session.person.id)) refuse("42501", "Version unavailable");
    ctx.store.run("update handovers set acknowledged_at = ? where job_id = ? and version = ? and acknowledged_at is null", ctx.now, job, version); return { workId: job, version, acknowledged: true };
  } },
});
