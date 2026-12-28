// What a business hands over when it finishes a job, for the comparator: which function of the database answers each command today. Not a test.
import { functions as before, ROUTES as BEFORE, states as beforeStates } from "./_carpetas.mjs";

export const ROUTES = BEFORE;
const there = (sql) => `select prueba_there(${sql}) v`;
/** The function answers a repeated change with the same thing and does not say so. */
const change = (action) => ({ owner, person, id, args }) => ["select pro_work_delivery_mutate($1,$2::jsonb)||(select case when n>0 then '{\"replayed\":true}'::jsonb else '{}'::jsonb end from (select count(*) n from pro_work_delivery_actions where actor_id=$1 and action_id=$3::uuid) x) v", [action === "acknowledge" ? person : owner, { action, actionId: id, ...args }, id]];
const place = (who, id) => ["select prueba_there((select jsonb_build_object('path',p) from pro_work_delivery_photo_path($1,$2) p where p is not null)) v", [who, id]];
export const functions = {
  ...before,
  // By its request, the route asks it as its client sees it.
  "handover.read": ({ owner, args }) => [there("pro_work_delivery_read(coalesce(pro_client_preview_actor($1,$3),$1),$2,$3,$4)"), [owner, args.workId ?? null, args.requestId ?? null, args.after ?? null]],
  "bookings.handover": ({ person, args }) => [there("pro_work_delivery_read($1,null,$2,$3)"), [person, args.requestId, args.after ?? null]],
  "handover.save": change("save"), "handover.publish": change("publish"), "handover.photo": change("photo"), "bookings.have_handover": change("acknowledge"),
  "handover.photo_ready": ({ owner, args }) => ["select jsonb_build_object('ready',pro_work_delivery_photo_ready($1,$2)) v", [owner, args.id]],
  "handover.photo_place": ({ owner, args }) => place(owner, args.id), "bookings.handover_photo": ({ person, args }) => place(person, args.id),
};
export const states = {
  async postgres(q, owner) {
    const rows = (text) => q(text, [owner]);
    return {
      ...(await beforeStates.postgres(q, owner)),
      handoverDrafts: await rows("select work_id job,revision,content,internal_note note from pro_work_delivery_drafts where owner_id=$1"),
      handoverPhotos: await rows("select id::text id,work_id job,name,object_path place,sha256,size_bytes size,ready from pro_work_delivery_photos where owner_id=$1"),
      handovers: await rows("select work_id job,version,client_user_id::text client,content,service,completed_at done,acknowledged_at is not null had from pro_work_delivery_versions where owner_id=$1"),
    };
  },
  async object(tables, owner) {
    const t = await tables({
      handoverDrafts: ["select job_id job, revision, content, note from handover_drafts"], handoverPhotos: ["select f.id, f.entity_id job, f.name, f.object_key place, f.sha256, f.size, p.ready from files f join handover_photos p on p.file_id = f.id where f.entity = 'handover'"],
      handovers: ["select job_id job, version, client, content, service, completed_at done, acknowledged_at is not null had from handovers"],
    }), read = (r) => ({ ...r, content: JSON.parse(r.content) });
    return { ...(await beforeStates.object(tables, owner)), handoverDrafts: t.handoverDrafts.map(read), handoverPhotos: t.handoverPhotos.map((r) => ({ ...r, ready: r.ready === 1 })), handovers: t.handovers.map((r) => ({ ...read(r), had: r.had === 1 })) };
  },
};
