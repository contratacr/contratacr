// What the two sides of a job write to each other, for the comparator: which function of the database answers each command today. Not a test.
import { functions as before, ROUTES as BEFORE, states as beforeStates } from "./_avisos.mjs";

export const ROUTES = BEFORE;
const there = (sql) => `select prueba_there(${sql}) v`;
/** The business answers as its owner, whoever of the team it is; whoever asked for the job, as their account. */
const both = (ours, theirs, f) => ({ [ours]: ({ owner, ...call }) => f(owner, call), [theirs]: ({ person, ...call }) => f(person, call) });
export const functions = {
  ...before,
  "messages.threads": ({ owner, args }) => ["select pro_work_message_threads($1,$2) v", [owner, args.workId]],
  ...both("messages.page", "bookings.messages", (who, { args }) => ["select pro_work_messages_read($1,$2,$3) v", [who, args.requestId, args.before ?? null]]),
  ...both("messages.post", "bookings.post_message", (who, { id, args }) => ["select pro_work_messages_mutate($1,$2::jsonb) v", [who, { action: "post", actionId: id, ...args }]]),
  ...both("messages.seen", "bookings.seen_messages", (who, { args }) => ["select pro_work_messages_mutate($1,$2::jsonb) v", [who, { action: "read", ...args }]]),
  ...both("messages.files", "bookings.message_files", (who, { args }) => ["select pro_work_message_files_read($1,$2) v", [who, args.requestId]]),
  ...both("messages.file", "bookings.message_file", (who, { args }) => [there("pro_work_message_file_download($1,$2)"), [who, args.fileId]]),
  ...both("messages.place", "bookings.message_place", (who, { args }) => ["select jsonb_build_object('path',pro_work_message_file_path($1,$2,$3,$4)) v", [who, args.requestId, args.fileId, args.mimeType]]),
  ...both("messages.attach", "bookings.attach_message", (who, { id, args }) => ["select pro_work_message_attach($1,$2::jsonb) v", [who, { actionId: id, ...args }]]),
};
export const states = {
  async postgres(q, owner) {
    const rows = (text) => q(text, [owner]);
    return {
      ...(await beforeStates.postgres(q, owner)),
      messages: await rows("select id::text id,request_id::text request,work_id job,side,author_name name,body from pro_work_messages where owner_id=$1"),
      messageReads: await rows("select r.request_id::text request,r.side from pro_work_message_reads r join pro_appointment_requests q on q.id=r.request_id where q.owner_id=$1"),
      messageFiles: await rows("select id::text id,request_id::text request,side,name,mime_type mime,size_bytes size,sha256,object_path place from pro_work_message_files where owner_id=$1"),
    };
  },
  async object(tables, owner) {
    return { ...(await beforeStates.object(tables, owner)), ...(await tables({
      messages: ["select id, request_id request, job_id job, side, name, body from messages"], messageReads: ["select request_id request, side from message_reads"],
      messageFiles: ["select f.id, f.entity_id request, m.side, f.name, f.mime, f.size, f.sha256, f.object_key place from files f join messages m on m.id = f.id where f.entity = 'message'"],
    })) };
  },
};
