-- D1 may be the first to save the description of a business (docs/infra/lo-del-dueno-primero-d1.md, escrituras-d1.md). Needs 0004 and 0047. It only adds: before or after the code that knows it,
-- and BEFORE 912 of Supabase, which is what fills this column. Off until `about` is 1, which goes after 912. Back to 0 at any time: what waits is sent all the same.
alter table dir_place_about add column revision integer;
create unique index dir_place_about_own on dir_place_about(place_id);
insert into copy_state(area,k,v) values('ficha','about','0');
