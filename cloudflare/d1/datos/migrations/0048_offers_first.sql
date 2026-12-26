-- D1 may be the first to save an offer of a business (docs/infra/lo-del-dueno-primero-d1.md, escrituras-d1.md). Needs 0004 and 0047. It only adds: before or after the code that knows it.
-- Off until `offers` is 1, which goes AFTER 910 of Supabase: without that function what is saved here would wait. Back to 0 at any time: what waits is sent all the same.
create unique index dir_place_offers_own on dir_place_offers(id);
insert into copy_state(area,k,v) values('ficha','offers','0');
