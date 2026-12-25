-- D1 may be the first to save the lists of businesses (docs/infra/escrituras-d1.md, guardados-d1.md section 7). Needs 0003 and 0024. Deploy the code
-- that knows it BEFORE applying it. first_actions: what a person already did, by the identifier of the action, with its answer: asked again, it is
-- not done twice. Its count is the hourly limit. The cron deletes what is older than a day. `leads` as in 0024: only the cron changes it.
create table first_actions(area text not null,owner text not null,id text not null,n text not null,input text not null,result text,at integer not null,primary key(area,owner,id)) without rowid;
create index first_actions_at on first_actions(at);
create index dir_saved_lists_id on dir_saved_lists(id);
insert into copy_state(area,k,v) values('guardados','leads','0');
