-- What a result card and the public page of a place show besides 0001 (docs/infra/directorio-d1.md). Written only by the
-- sync of the Worker; every value comes from dir_sync_pages (migration 783). A place without its row here is read from the
-- source as before, so the lists of 0001 keep working while this fills up.
create table page(
 slug text primary key,
 listed integer not null,owned integer not null,-- site map: with contact data; claimed or verified
 c text not null,-- card extras
 p text not null) without rowid;
-- Places whose row is missing or old. Any write of a place removes its row and puts it here, in the same transaction.
create table page_todo(slug text primary key) without rowid;
create trigger page_ins after insert on place begin delete from page where slug=new.slug; insert or ignore into page_todo(slug) values(new.slug); end;
create trigger page_upd after update of src_ms on place begin delete from page where slug=new.slug; insert or ignore into page_todo(slug) values(new.slug); end;
create trigger page_del after delete on place begin delete from page where slug=old.slug; delete from page_todo where slug=old.slug; end;
insert into page_todo(slug) select slug from place;
insert into state(k,v) values('pages','1'),('pages_pause_until','0');
-- Nearest places of one kind, places of one kind in a zone, and the site map.
create index near_v on place(v,lat,lng,slug);
create index zone_v on place(v,a1,rc desc,ra desc);
