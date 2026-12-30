// What the client of a job sees all together, and who is mentioned in what is said of a file, for the comparator: which function of the database answers each command today. Not a test.
import { functions as before, ROUTES as BEFORE, states as beforeStates } from "./_colaboradores.mjs";

export const ROUTES = BEFORE;
const there = (sql) => `select prueba_there(${sql}) v`, asked = (fn) => ({ person, args }) => [there(`${fn}($1,$2)`), [person, args.requestId]];
/** The functions answer a repeated change with the same thing and do not say so. */
const again = (table, id = "$3") => `||(select case when n>0 then '{"replayed":true}'::jsonb else '{}'::jsonb end from (select count(*) n from ${table} where actor_id=$1 and action_id=${id}::uuid) x)`;
const said = (action) => ({ owner, id, args }) => [`select pro_work_file_versions_mutate($1,$2::jsonb)${again("pro_work_file_version_actions")} v`, [owner, { action, actionId: id, ...args }, id]];
export const functions = {
  ...before,
  "bookings.finances": asked("pro_client_finances_client_read"), "bookings.quotes": asked("pro_client_project_quotes_read"), "bookings.journal": asked("pro_client_journal_read"), "journal.read": ({ owner, args }) => [there("pro_work_journal_read($1,$2)"), [owner, args.workId]],
  "journal.set": ({ owner, id, args }) => ["select pro_work_journal_mutate($1,$2::jsonb) v", [owner, { action: "journal_set", actionId: id, ...args }]],
  // The page tells first what is about to be due, to whoever looks, and nobody else.
  "bookings.overview": ({ person, owner, args }) => [`with x as materialized (select case when exists(select 1 from pro_appointment_requests where id=$2 and client_user_id=$1 and owner_id=$3) then pro_client_installment_reminders_run($3,null,$1) else 0 end n) select prueba_there(case when n>=0 then pro_client_project_overview($1,$2) end) v from x`, [person, args.requestId, owner]],
  "file_comments.create": said("comment_create"), "file_comments.archive": said("comment_archive"), "file_comments.restore": said("comment_restore"),
  "file_mentions.targets": ({ owner, args }) => ["select pro_work_file_mention_targets($1,$2) v", [owner, args.workId]], "file_mentions.of": ({ owner, args }) => ["select pro_work_file_comment_mentions_read($1,$2,$3::uuid[]) v", [owner, args.workId, args.comments]],
  "file_mentions.comment": ({ owner, id, args }) => [`select pro_work_file_comment_with_mentions($1,$2::jsonb)${again("pro_work_file_mention_actions")} v`, [owner, { action: "comment_create", actionId: id, ...args }, id]],
  "file_mentions.inbox": ({ person, args }) => ["select pro_work_file_mention_inbox($1,$2)-'nextCursor' v", [person, args.status]], "file_mentions.mark_read": ({ person, id, args }) => [`select pro_work_file_mention_notice_mark_read($1,$2::jsonb)${again("pro_work_file_mention_notice_actions")} v`, [person, { action: "mark_read", actionId: id, ...args }, id]],
};
export const states = {
  async postgres(q, owner) {
    const rows = (text) => q(text, [owner]);
    return {
      ...(await beforeStates.postgres(q, owner)), fileSaid: await rows("select id::text id,body,revision,(archived_at is not null)::int archived from pro_work_file_comments where owner_id=$1"),
      fileMentions: await rows("select comment_id::text comment,recipient_id::text person,name,recipient_grant_id::text grant_id,recipient_source_invite_id::text invite from pro_work_file_comment_mentions where owner_id=$1"),
      fileNotices: await rows("select recipient_id::text person,comment_id::text comment,work_id job,actor_id::text actor,actor_name name,recipient_grant_id::text grant_id,service,file_name file,version_no version,excerpt,(read_at is not null)::int seen from pro_work_file_mention_notices where owner_id=$1"),
      told: await rows("select seq,due_date::text due,action,recipient_id::text client,request_id::text request from pro_client_installment_notices where owner_id=$1"),
    };
  },
  async object(tables, owner) {
    return { ...(await beforeStates.object(tables, owner)), ...(await tables({
      fileSaid: ["select id, body, revision, archived_at is not null archived from file_comments"], fileMentions: ["select comment_id comment, person, name, crew_id grant_id, invite_id invite from file_mentions"],
      fileNotices: ["select person, comment_id comment, job_id job, actor, actor_name name, crew_id grant_id, service, file_name file, version_no version, excerpt, read_at is not null seen from file_mention_notices"], told: ["select seq, due, action, client, request_id request from plan_client_notices"],
    })) };
  },
};
