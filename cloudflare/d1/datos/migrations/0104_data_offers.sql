-- The promotions of the professionals, whole (src/lib/datos/promociones). `contact_whatsapp`: only a reference; the number is in the encrypted base.
create table datos_professional_offers(id text primary key,professional_id text not null,title text not null,description text not null,offer_type text not null,service_label text,image_urls text not null,price_now integer,price_before integer,currency text not null,price_unit text not null,
 location_label text,valid_until text,quantity_available integer,status text not null,created_at text not null,updated_at text not null,service_category_id text,contact_whatsapp text) without rowid;
create index datos_professional_offers_public on datos_professional_offers(status,created_at desc);
create index datos_professional_offers_own on datos_professional_offers(professional_id,created_at desc);
create index datos_professional_offers_recent on datos_professional_offers(created_at);
create index datos_professional_offers_ends on datos_professional_offers(valid_until) where valid_until is not null;
insert into datos_areas(area) values('promociones');
