// How the files of a job are put in order, for the comparator: which function of the database answers each command today. Not a test.
import { functions as before, ROUTES as BEFORE, states as beforeStates } from "./_mensajes.mjs";

export const ROUTES = BEFORE;
const there = (sql) => `select prueba_there(${sql}) v`;
const change = (action) => ({ owner, id, args }) => ["select pro_work_file_organizer_mutate($1,$2::jsonb) v", [owner, { action, actionId: id, ...args }]];
const FOLDERS = ["create", "rename", "move", "trash", "restore", "share", "purge"], FILES = ["rename", "move", "favorite", "trash", "restore", "purge"];
export const functions = {
  ...before,
  ...Object.fromEntries([...FOLDERS.map((a) => [`folders.${a}`, change(`${a}_folder`)]), ...FILES.map((a) => [`jobfiles.${a}`, change(`${a}_file`)])]),
  "folders.read": ({ owner, args }) => [there("pro_work_file_organizer_read($1,$2,$3,$4,$5)"), [owner, args.workId, args.view, args.folderId ?? null, args.q ?? null]],
  "folders.expired": ({ owner, args }) => ["select case when p is null then prueba_there(null) else jsonb_build_object('preview',p,'items',pro_file_purge_receipts_read($1,'work',$2)->'items') end v from (select pro_file_purge_preview($1,'work',$2) p) x", [owner, args.workId]],
  "folders.purge_expired": ({ owner, id, args }) => ["select pro_work_files_purge_expired($1,$2::jsonb) v", [owner, { action: "purge_expired", actionId: id, ...args }]],
  "folders.quota": ({ owner }) => ["select pro_file_quota_read($1) v", [owner]],
  "bookings.folders": ({ person, args }) => [there("pro_work_file_folders_client_read($1,$2)"), [person, args.requestId]],
  "bookings.folder_file": ({ person, args }) => [there("pro_work_file_folder_client_download($1,$2,$3)"), [person, args.requestId, args.fileId]],
};
export const states = {
  async postgres(q, owner) {
    const rows = (text) => q(text, [owner]);
    return {
      ...(await beforeStates.postgres(q, owner)),
      folders: await rows("select id::text id,work_id job,parent_id::text parent,name,trashed_at is not null trashed,client_visible shown,revision from pro_work_file_folders where owner_id=$1"),
      places: await rows("select file_id::text id,folder_id::text folder,display_name name,favorite,trashed_at is not null trashed,revision from pro_work_file_meta where owner_id=$1"),
      purges: await rows("select action_id::text id,work_id job_id,purged_files files,purged_folders folders,kept_files kept,bytes_freed::float8 bytes,items from pro_file_purge_receipts where owner_id=$1 and mode='expired'"),
      ordered: await rows("select subject,subject_id::text id,action,before_row before,after_row after from pro_work_file_organizer_history where owner_id=$1"),
    };
  },
  async object(tables, owner) {
    const t = await tables({
      folders: ["select id, job_id job, parent_id parent, name, trashed_at is not null trashed, client_visible shown, revision from job_folders"], places: ["select file_id id, folder_id folder, display_name name, favorite, trashed_at is not null trashed, revision from job_file_places"],
      purges: ["select id, job_id, files, folders, kept, bytes, items from file_purges"],
      ordered: ["select entity, entity_id id, action, before, after from events where entity in ('job_folder_order', 'job_file_order')"],
    }), yes = (r, ...names) => ({ ...r, ...Object.fromEntries(names.map((n) => [n, r[n] === 1])) }), read = (v) => (v === null ? null : JSON.parse(v));
    return { ...(await beforeStates.object(tables, owner)), purges: t.purges.map((r) => ({ ...r, items: read(r.items) })), folders: t.folders.map((r) => yes(r, "trashed", "shown")), places: t.places.map((r) => yes(r, "trashed", "favorite")), ordered: t.ordered.map(({ entity, before, after, ...r }) => ({ ...r, subject: entity.split("_")[1], before: read(before), after: read(after) })) };
  },
};
