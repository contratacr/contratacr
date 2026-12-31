import { announce, commands, type Args, type Command, type Context } from "./command";
import { refuse } from "./errors";
import { btrim, isPlain, isRevision, only, size, uuid } from "./input";
import { within } from "./opportunity";
import { requestOf, type Request } from "./requests";
import { iso, type Store } from "./store";

// What a business and whoever asked for a job write to each other about it (pro_work_message*), with a photo or a PDF. Each request that has a job is one conversation, and
// it is of its two sides: the business, whoever of the team writes, and the account that asked. Nothing is sent from here; what is written is not changed.

type Side = "pro" | "client";
type Message = { n: number; id: string; request_id: string; job_id: string; side: Side; person: string; name: string; body: string; created_at: number };
type File = { id: string; entity_id: string; name: string; mime: string; size: number; sha256: string; object_key: string; created_at: number };
const PAGE = 30, MINUTE = 60_000, MOST = 20, BYTES = 20_971_520, EXT: Record<string, string> = { "image/jpeg": ".jpg", "application/pdf": ".pdf" };
/** The store of these files; the ones of the jobs have another. */
export const MESSAGE_FILES = "pro-work-message-files";
const out = (m: Message) => ({ id: m.id, side: m.side, authorName: m.name, body: m.body, createdAt: iso(m.created_at) });
const fileOut = (f: File) => ({ id: f.id, messageId: f.id, name: f.name, mimeType: f.mime, sizeBytes: f.size, createdAt: iso(f.created_at) });
const messageOf = (ctx: Context, id: string) => ctx.store.one<Message>("select * from messages where id = ?", id);
const fileOf = (ctx: Context, id: string) => ctx.store.one<File>("select * from files where entity = 'message' and id = ?", id);
const business = (ctx: Context) => btrim(ctx.session.owner?.businessName ?? "") || btrim(ctx.session.owner?.name ?? "");

/** The conversation, for the side that asks; with anybody else, or before there is a job, there is none. */
function talk(ctx: Context, id: unknown, side: Side, code: "42501" | "P0002" = "42501"): Request & { job_id: string } {
  const r = requestOf(ctx, uuid(id));
  return r && r.job_id !== null && (r.status === "confirmed" || r.status === "completed") && (side === "pro" || r.client === ctx.session.person.id) ? { ...r, job_id: r.job_id } : refuse(code, "Conversation unavailable");
}
export const unread = (ctx: Context, request: string, side: Side) => ctx.store.one<{ n: number }>("select count(*) n from messages where request_id = ?1 and side <> ?2 and created_at > coalesce((select read_at from message_reads where request_id = ?1 and side = ?2), -1)", request, side)!.n;
const seen = (ctx: Context, request: string, side: Side) => ctx.store.run("insert into message_reads(request_id, side, read_at) values(?, ?, ?) on conflict(request_id, side) do update set read_at = max(read_at, excluded.read_at)", request, side, ctx.now);

function page(ctx: Context, args: Args, side: Side) {
  within(args, ["requestId", "before"]); const r = talk(ctx, args.requestId, side), before = args.before === undefined || args.before === null ? null : uuid(args.before);
  const from = before === null ? null : (ctx.store.one<{ n: number }>("select n from messages where request_id = ? and id = ?", r.id, before) ?? refuse("40001", "Cursor changed")).n;
  const rows = ctx.store.all<Message>(`select * from messages where request_id = ?1 and (?2 is null or n < ?2) order by n desc limit ${PAGE + 1}`, r.id, from);
  return { requestId: r.id, workId: r.job_id, side, items: rows.slice(0, PAGE).reverse().map(out), hasMore: rows.length > PAGE, unread: unread(ctx, r.id, side), counterpart: side === "pro" ? btrim(r.client_name) || "Cliente" : business(ctx) };
}
function write(ctx: Context, r: Request & { job_id: string }, side: Side, body: string): Message {
  const { store, now, id } = ctx, person = ctx.session.person.id;
  if (store.one<{ n: number }>("select count(*) n from messages where request_id = ? and side = ? and created_at >= ?", r.id, side, now - MINUTE)!.n >= MOST) refuse("54000", "Too many messages");
  const name = [...(side === "pro" ? business(ctx) : btrim(ctx.session.person.name))].slice(0, 160).join("");
  store.insert("messages", { id, request_id: r.id, job_id: r.job_id, side, person, name, body, created_at: now });
  // Whoever writes has read what was there.
  seen(ctx, r.id, side); return messageOf(ctx, id)!;
}
function post(ctx: Context, args: Args, side: Side) {
  only(args, ["body", "requestId"], "Invalid message"); const r = talk(ctx, args.requestId, side), body = isPlain(args.body, 16_000) ? btrim(args.body) : "";
  return body && size(body) <= 2000 ? { message: out(write(ctx, r, side, body)) } : refuse("22023", "Invalid message body");
}
/** Of the business, of the conversation and of the file, in this order: the route puts the bytes there before it says so (`attach`). */
const placeFor = (ctx: Context, request: string, file: string, mime: unknown) => (typeof mime === "string" && Object.hasOwn(EXT, mime) ? `${ctx.owner}/${request}/${file}${EXT[mime]}` : refuse("22023", "Invalid file"));
function attach(ctx: Context, args: Args, side: Side) {
  only(args, ["body", "mimeType", "name", "requestId", "sha256", "sizeBytes"], "Invalid attachment"); const r = talk(ctx, args.requestId, side), { body, mimeType, name, sha256, sizeBytes } = args, key = placeFor(ctx, r.id, ctx.id, mimeType);
  if (!isPlain(body, 16_000) || !isPlain(name, 160) || /[\u0000-\u001f\u007f-\u009f/\\]/.test(name) || !name.endsWith(EXT[mimeType as string]) || typeof sha256 !== "string" || !/^[a-f0-9]{64}$/.test(sha256) || !isRevision(sizeBytes) || sizeBytes < 1 || sizeBytes > BYTES) return refuse("22023", "Invalid attachment");
  const said = btrim(body) || btrim(name); if (size(said) > 2000) refuse("22023", "Invalid message body");
  const m = write(ctx, r, side, said);
  ctx.store.insert("files", { id: m.id, entity: "message", entity_id: r.id, name, mime: mimeType as string, size: sizeBytes, sha256, object_key: key, created_at: ctx.now });
  // The index says to its client which business has it: the page asks a file only by its number.
  announce(ctx, "given", m.id, { client: r.client, made: ctx.now }); return { message: out(m), file: fileOut(fileOf(ctx, m.id)!) };
}
function open(ctx: Context, args: Args, side: Side) {
  only(args, ["fileId"], "Invalid file query"); const f = fileOf(ctx, uuid(args.fileId)) ?? refuse("P0002", "File unavailable"); talk(ctx, f.entity_id, side, "P0002");
  return { objectPath: f.object_key, name: f.name, mimeType: f.mime, sizeBytes: f.size, sha256: f.sha256 };
}
const files = (ctx: Context, args: Args, side: Side) => { only(args, ["requestId"], "Invalid query"); const r = talk(ctx, args.requestId, side); return { requestId: r.id, files: ctx.store.all<File>("select f.* from files f join messages m on m.id = f.id where f.entity = 'message' and f.entity_id = ? order by m.n", r.id).map(fileOut) }; };

/** What hangs from the conversations of a request that goes away with the account that made it. Whoever is outside deletes the files. */
export function dropMessages(store: Store, now: number, request: string): void {
  for (const f of store.all<{ id: string; object_key: string }>("select id, object_key from files where entity = 'message' and entity_id = ?", request)) for (const [topic, key, value] of [["file", f.object_key, MESSAGE_FILES], ["given", f.id, null]] as const) store.insert("outbox", { topic, key, value: JSON.stringify(value), at: now });
  store.run("delete from files where entity = 'message' and entity_id = ?", request); store.run("delete from messages where request_id = ?", request);
}

const TALK = "/api/pro/work-messages", FILES = "/api/pro/work-message-files";
/** The same thing for the two sides: the business by its route and its role, and whoever asked for the job by their account. */
const both = (ours: string, theirs: string, write: boolean, path: string, run: (ctx: Context, args: Args, side: Side) => unknown, method = write ? "POST" : "GET"): Record<string, Command> => ({ [ours]: { write, route: [method, path], run: (ctx, args) => run(ctx, args, "pro") }, [theirs]: { write, route: "client", run: (ctx, args) => run(ctx, args, "client") } });
export const messages = commands({
  /** The conversations of a job, and what is not read of each. */
  "messages.threads": { write: false, route: ["GET", TALK], run(ctx, args) {
    only(args, ["workId"], "Invalid query"); const workId = isPlain(args.workId, 160) ? args.workId : refuse("22023", "Invalid job");
    return { workId, threads: ctx.store.all<Request & { last: number | null }>("select r.*, (select max(created_at) from messages where request_id = r.id) last from requests r where r.job_id = ? and r.status in ('confirmed', 'completed') order by r.position", workId).map((r) => ({ requestId: r.id, clientName: btrim(r.client_name) || "Cliente", unread: unread(ctx, r.id, "pro"), lastAt: r.last === null ? null : iso(r.last) })) };
  } },
  ...both("messages.page", "bookings.messages", false, TALK, page),
  ...both("messages.post", "bookings.post_message", true, TALK, post),
  ...both("messages.seen", "bookings.seen_messages", true, TALK, (ctx, args, side) => { only(args, ["requestId"], "Invalid message"); const r = talk(ctx, args.requestId, side); seen(ctx, r.id, side); return { requestId: r.id, unread: 0 }; }),
  ...both("messages.files", "bookings.message_files", false, FILES, files),
  ...both("messages.file", "bookings.message_file", false, FILES, open),
  /** Where the bytes of a new one go, for whoever may write. */
  ...both("messages.place", "bookings.message_place", false, FILES, (ctx, args, side) => { only(args, ["fileId", "mimeType", "requestId"], "Invalid file"); return { path: placeFor(ctx, talk(ctx, args.requestId, side).id, uuid(args.fileId), args.mimeType) }; }, "POST"),
  ...both("messages.attach", "bookings.attach_message", true, FILES, attach),
});
