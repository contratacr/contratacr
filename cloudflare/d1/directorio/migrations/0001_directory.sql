-- Public copy of the published places of the directory (docs/infra/directorio-d1.md). Written only by the sync of the
-- Worker (src/lib/directory/d1/sync.ts); every value comes from dir_sync_places (migration 782): what dir_search already
-- shows, nothing else. The o_* columns are the order of each sort as one text (src/lib/directory/d1/encode.ts): the rows of
-- a page are read straight from an index.
create table state(k text primary key,v text not null) without rowid;
insert into state(k,v) values('schema','1'),('source',''),('complete','0'),('fresh_at','0'),('lease','0'),('pause_until','0'),
 ('walk_on','0'),('walk_run','0'),('walk_from','0'),('walk_cursor',''),('walk_started_at','0'),('walk_done_at','0');
-- Normalized section names (ES, EN).
create table section_name(n text primary key) without rowid;

create table place(
 slug text not null unique,
 sec text not null,-- section page of its vertical ('restaurantes'…); 'lugares' = every row
 v text not null,kind text,
 a1 text,a2 text,-- province and canton as written
 p1 text,p2 text,p3 text,-- normalized province, canton, district
 lat real,lng real,
 ra real,rc integer not null,
 is24 integer not null,hh integer not null,-- open 24 h; has opening hours
 cuis text,brand text,brand_label text,plv text,
 soda integer not null,atm integer not null,pub integer not null,res integer not null,
 price integer,-- menu median, céntimos (restaurants and cafés with a menu)
 nm text not null,kw text not null,txt text not null,lex text not null,hay text not null,-- search text, normalized
 o_rel text not null,o_best text not null,o_new text not null,o_dist text not null,o_pa text,o_pd text,-- o_pa/o_pd: sections with menu prices
 src_ms integer not null,-- last edit in the source
 seen integer not null);-- last comparison that found it
create table card(slug text primary key,j text not null) without rowid;
-- Opening times as seconds of the week (Sunday 00:00 = 0, Costa Rica), merged: [f,t).
create table open_at(slug text not null,t integer not null,f integer not null,primary key(slug,t)) without rowid;
create table offer(slug text not null,f text not null,t text not null,primary key(slug,f,t)) without rowid;
-- Places hidden from the application: an older read of the source cannot bring them back.
create table gone(slug text primary key,at integer not null) without rowid;

create index rel_s on place(sec,o_rel);
create index rel_sp on place(sec,p1,o_rel);
create index rel_sc on place(sec,p2,o_rel);
create index best_s on place(sec,o_best);
create index best_sp on place(sec,p1,o_best);
create index best_sc on place(sec,p2,o_best);
create index new_s on place(sec,o_new);
create index new_sp on place(sec,p1,o_new);
create index new_sc on place(sec,p2,o_new);
create index pa_s on place(sec,o_pa) where o_pa is not null;
create index pa_sp on place(sec,p1,o_pa) where o_pa is not null;
create index pa_sc on place(sec,p2,o_pa) where o_pa is not null;
create index pd_s on place(sec,o_pd) where o_pd is not null;
create index pd_sp on place(sec,p1,o_pd) where o_pd is not null;
create index pd_sc on place(sec,p2,o_pd) where o_pd is not null;
create index rel_a on place(o_rel);
create index rel_ap on place(p1,o_rel);
create index rel_ac on place(p2,o_rel);
create index best_a on place(o_best);
create index best_ap on place(p1,o_best);
create index best_ac on place(p2,o_best);
create index new_a on place(o_new);
create index new_ap on place(p1,o_new);
create index new_ac on place(p2,o_new);
create index geo_s on place(sec,lat);
create index geo_a on place(lat);
