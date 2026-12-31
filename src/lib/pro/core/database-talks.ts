import type { CoreResult } from "./client";
import { CLOSED, HIDDEN, reach } from "./database-person";
import { change, given, input, no, orNull, told, yes, type Json, type Result, type Rpc, type Table, type Work } from "./database-tools";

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
/** The versions of a file and what is said of it (fileversions.ts). What a person says of one that they were given goes to the business that gave it. */
const VERSIONS: Record<string, string> = { add_version: "file_versions.add", restore: "file_versions.restore", comment_create: "file_comments.create", comment_edit: "file_comments.edit", comment_archive: "file_comments.archive", comment_restore: "file_comments.restore" };
const SAID: Record<string, string> = { create: "bookings.file_comment", edit: "bookings.file_comment_edit", archive: "bookings.file_comment_archive" };
export const FILE_VERSIONS: Record<string, Rpc> = {
  // The files of the library of the business stay in the database, and what is written on them.
  pro_file_annotations_read: async ({ ask, today }, p) => (p.p_scope === "work" ? orNull(await ask("file_notes.list", { workId: p.p_work, fileId: p.p_file })) : ((await today.rpc("pro_file_annotations_read", p)) as Result)),
  pro_file_annotation_create: async ({ ask, today }, p) => { const { action: _, actionId: id, scope, ...args } = input(p.p_input); return scope === "work" ? told(await ask("file_notes.create", args, { id }), (v) => v) : ((await today.rpc("pro_file_annotation_create", p)) as Result); },
  pro_work_file_versions_index: async ({ ask }, p) => orNull(await ask("file_versions.index", { workId: p.p_work, files: p.p_files })),
  pro_work_file_versions_read: async ({ ask }, p) => {
    const at = { workId: p.p_work, fileId: p.p_file };
    return orNull(await (p.p_comment ? ask("file_versions.comment", { ...at, commentId: p.p_comment }) : p.p_thread ? ask("file_versions.comments", { ...at, thread: p.p_thread, archived: p.p_archived, after: p.p_after }) : ask("file_versions.read", at)));
  },
  pro_work_file_versions_mutate: change(VERSIONS),
  pro_work_file_client_discussion_read: (work, p) => { const args = { requestId: p.p_request, fileId: p.p_file, after: p.p_after }; return reach(work, "request", p.p_request as string, HIDDEN, null, (owner) => work.ask("bookings.file_talk", args, { owner }), (r) => orNull(r)); },
  pro_work_file_client_comments_mutate: async (work, p) => { const { action, actionId: id, ...args } = input(p.p_input); return Object.hasOwn(SAID, action) ? reach(work, "request", args.requestId as string, CLOSED, null, (owner) => work.ask(SAID[action], args, { id, owner })) : no(); },
};
/** What is handed over when a job is finished (handover.ts): the business writes it, and whoever asked for the job says that they have it. */
const HAND: Record<string, string> = { save: "handover.save", publish: "handover.publish", photo: "handover.photo" };
export const HANDOVERS: Record<string, Rpc> = {
  pro_work_delivery_read: async (work, p) => { const args = given({ workId: p.p_work, requestId: p.p_request, after: p.p_after }), ours = await work.ask("handover.read", args); return p.p_request ? reach(work, "request", p.p_request as string, HIDDEN, ours, (owner) => work.ask("bookings.handover", args, { owner }), (r) => orNull(r)) : !ours.ok && ours.code === "42501" ? yes(null) : orNull(ours); },
  pro_work_delivery_photo_path: async (work, p) => { const args = { id: p.p_id }, path = (r: CoreResult) => orNull(r, (v) => v.path); return reach(work, "given", p.p_id as string, HIDDEN, await work.ask("handover.photo_place", args), (owner) => work.ask("bookings.handover_photo", args, { owner }), path); },
  pro_work_delivery_photo_ready: async ({ ask }, p) => told(await ask("handover.photo_ready", { id: p.p_id }), (v) => v.ready),
  pro_work_delivery_mutate: async (work, p) => {
    const { action, actionId: id, ...args } = input(p.p_input);
    if (action === "acknowledge") return reach(work, "request", args.requestId as string, CLOSED, null, (owner) => work.ask("bookings.have_handover", args, { id, owner }));
    return Object.hasOwn(HAND, action) ? told(await work.ask(HAND[action], args, { id })) : no();
  },
};
export const TALK_TABLES: Record<string, Table> = {
  /** Whether a message holds these bytes: without an answer, they are not taken away. */
  pro_work_message_files: async ({ ask, owner }, { where }) => { const [, of, fileId] = PATH.exec(String(where.object_path)) ?? []; return of ? orNull(await (of === owner ? ask("messages.file", { fileId }) : ask("bookings.message_file", { fileId }, { owner: of })), (v) => [v]) : no(); },
};
