-- D1 may be the first to save a change of the menu of a business (docs/infra/menu-primero-d1.md, escrituras-d1.md). Needs 0004, 0024 and 0027. It only adds: before or after the code that
-- knows it, and BEFORE 909 of Supabase, which is what fills these columns. `leads` as in 0024: only the cron changes it.
alter table pro_menu_settings add column revision integer;
alter table pro_menu_settings add column menu_version integer;
alter table pro_menu_sections add column revision integer;
alter table pro_menu_items add column revision integer;
alter table pro_menu_items add column origin text;
-- How the queue finds each row.
create unique index pro_menu_settings_own on pro_menu_settings(place_id);
create unique index pro_menu_sections_own on pro_menu_sections(id);
create unique index pro_menu_items_own on pro_menu_items(id);
insert into copy_state(area,k,v) values('ficha','leads','0');
