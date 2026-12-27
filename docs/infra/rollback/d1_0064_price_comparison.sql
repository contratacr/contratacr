-- Undo 0064 of D1 (docs/infra/comparador-d1.md). First COMPARE_D1_READ and COMPARE_D1_SYNC in 0 and deployed. Nothing waits here: Supabase has everything.
drop index if exists price_items_slug;
drop index if exists price_published_item;
drop table if exists price_replaced;
drop table if exists price_offers_current;
drop table if exists price_stores;
drop table if exists price_catalog;
delete from copy_gone where tbl in('price_catalog','price_stores','price_offers_current','price_replaced');
delete from copy_state where area='comparador';
delete from message_shadow where what like 'comparador\_%' escape '\' or what like 'dif\_comparador\_%' escape '\';
