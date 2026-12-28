import { CLOSED, HIDDEN, reach } from "./database-person";
import { given, input, no, orNull, told, type Json, type Rpc, type Table, type Work } from "./database-tools";

/** The conversations of a job and their files (messages.ts), as the routes of today ask for them. The same request may be of the business of whoever is signed in, or of another one that they asked. */
const talk = async (work: Work, request: unknown, [ours, theirs]: readonly [string, string], args: Json, id?: string) => reach(work, "request", request as string, CLOSED, await work.ask(ours, args, { id }), (owner) => work.ask(theirs, args, { id, owner }), (r) => told(r, (v) => v));
/** The bytes of a message are in `<business>/<request>/<file>`. */
const PATH = /^([0-9a-f-]{36})\/[0-9a-f-]{36}\/([0-9a-f-]{36})\.(?:jpg|pdf)$/;
export const TALKS: Record<string, Rpc> = {
  pro_work_message_threads: async ({ ask }, p) => told(await ask("messages.threads", { workId: p.p_work })),
  pro_work_messages_read: (work, p) => talk(work, p.p_request, ["messages.page", "bookings.messages"], given({ requestId: p.p_request, before: p.p_before })),
  pro_work_messages_mutate: (work, p) => { const { action, actionId: id, ...args } = input(p.p_input); return talk(work, args.requestId, action === "read" ? ["messages.seen", "bookings.seen_messages"] : ["messages.post", "bookings.post_message"], args, id); },
  pro_work_message_files_read: (work, p) => talk(work, p.p_request, ["messages.files", "bookings.message_files"], { requestId: p.p_request }),
  pro_work_message_file_path: async (work, p) => { const r = await talk(work, p.p_request, ["messages.place", "bookings.message_place"], { requestId: p.p_request, fileId: p.p_file, mimeType: p.p_mime }); return r.error ? r : { data: (r.data as Json).path, error: null }; },
  pro_work_message_attach: (work, p) => { const { actionId: id, ...args } = input(p.p_input); return talk(work, args.requestId, ["messages.attach", "bookings.attach_message"], args, id); },
  pro_work_message_file_download: async (work, p) => { const args = { fileId: p.p_file }; return reach(work, "given", p.p_file as string, HIDDEN, await work.ask("messages.file", args), (owner) => work.ask("bookings.message_file", args, { owner }), (r) => orNull(r)); },
};
export const TALK_TABLES: Record<string, Table> = {
  /** Whether a message holds these bytes: without an answer, they are not taken away. */
  pro_work_message_files: async ({ ask, owner }, { where }) => { const [, of, fileId] = PATH.exec(String(where.object_path)) ?? []; return of ? orNull(await (of === owner ? ask("messages.file", { fileId }) : ask("bookings.message_file", { fileId }, { owner: of })), (v) => [v]) : no(); },
};
