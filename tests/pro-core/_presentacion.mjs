// How a job looks for its client, and the charges that are made again, for the comparator: which function of the database answers each command today. Not a test.
import { functions as before, ROUTES as BEFORE, states as beforeStates } from "./_vista.mjs";

export const ROUTES = BEFORE;
const there = (sql) => `select prueba_there(${sql}) v`, again = (table, who, key, id) => `||(select case when n>0 then '{"replayed":true}'::jsonb else '{}'::jsonb end from (select count(*) n from ${table} where ${who}=$1 and ${key}=${id}::uuid) x)`;
const look = (action) => ({ owner, id, args }) => ["select pro_client_presentation_mutate($1,$2::jsonb) v", [owner, { action, actionId: id, ...args }]];
const made = (action) => ({ owner, id, args }) => [`select pro_invoice_recurrence_save($1,$2::jsonb)${again("pro_invoice_recurrence_requests", "user_id", "request_id", "$3")} v`, [owner, { action, requestId: id, ...args }, id]];
export const functions = {
  ...before, "covers.read": ({ owner, args }) => [there("pro_client_presentation_read($1,$2)"), [owner, args.workId]], "covers.save": look("save"), "covers.hide": look("hide"),
  "file_notes.list": ({ owner, args }) => [there("pro_file_annotations_read($1,'work',$2,$3)"), [owner, args.fileId, args.workId]], "file_notes.create": ({ person, owner, id, args }) => ["select pro_file_annotation_create($1,$2,$3::jsonb) v", [owner, person === owner ? null : person, { action: "create", scope: "work", actionId: id, ...args }]],
  "bookings.cover": ({ person, args }) => [there("pro_client_presentation_client($1,$2)"), [person, args.requestId]], "bookings.opened": ({ person, args }) => ["select case when pro_client_presentation_open($1,$2) is null then null::jsonb end v", [person, args.requestId]],
  "recurring.list": ({ owner, args }) => ["select case when $2::jsonb ? 'id' then pro_invoice_recurrence_read($1,$2::jsonb) else pro_invoice_recurrence_read($1,$2::jsonb)-'template'-'occurrences' end v", [owner, args]], "recurring.save": made("template"), "recurring.make": made("generate"),
};
export const states = {
  async postgres(q, owner) {
    const rows = (text) => q(text, [owner]);
    return {
      ...(await beforeStates.postgres(q, owner)), recurring: await rows("select id::text id,name,source_draft_id::text charge,source_revision charge_revision,frequency,start_date::text starts,paused::int paused,revision from pro_invoice_recurrences where user_id=$1"),
      recurringMade: await rows("select template_id::text plan,occurrence_date::text as day,draft_id::text charge,source_revision charge_revision from pro_invoice_recurrence_occurrences where user_id=$1"),
      covers: await rows("select work_id job,headline,subtitle,accent,video_url video,show_weather::int weather,weather_city city,revision from pro_client_presentations where owner_id=$1"), hidden: await rows("select work_id job,kind,item_id item from pro_client_hidden_documents where owner_id=$1"),
      fileNotes: await rows("select work_file_id::text file,work_id job,kind,page,x::float8 x,y::float8 y,body,author_id::text author,author_name name from pro_file_annotations where owner_id=$1"),
      opens: await rows("select work_id job,client_user_id::text client,open_count times from pro_client_dashboard_opens where owner_id=$1"),
    };
  },
  async object(tables, owner) {
    return { ...(await beforeStates.object(tables, owner)), ...(await tables({
      recurring: ["select id, name, charge_id charge, charge_revision, frequency, starts, paused, revision from recurring_charges"], recurringMade: ["select plan_id \"plan\", day, charge_id charge, charge_revision from recurring_made"],
      fileNotes: ["select file_id file, job_id job, kind, page, x, y, body, author, author_name name from file_notes"],
      covers: ["select job_id job, headline, subtitle, accent, video, weather, city, revision from job_covers"], hidden: ["select job_id job, kind, item_id item from hidden_documents"], opens: ["select job_id job, client, times from job_opens"],
    })) };
  },
};
