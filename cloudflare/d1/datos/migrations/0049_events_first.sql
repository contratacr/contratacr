-- D1 may be the first to save an event of a business (docs/infra/lo-del-dueno-primero-d1.md, escrituras-d1.md). Needs 0004 and 0047. It only adds: before or after the code that knows it, and
-- BEFORE 911 of Supabase, which is what fills these columns. Off until `events` is 1, which goes after 911. Back to 0 at any time: what waits is sent all the same.
alter table dir_events add column revision integer;
alter table dir_events add column created_at text;
alter table dir_events add column updated_at text;
alter table dir_events add column moderation_reason text;
create unique index dir_events_own on dir_events(id);
insert into copy_state(area,k,v) values('ficha','events','0');
