-- Synthetic places for the D1 equality test (docs/infra/directorio-d1.md). Only in a throwaway database named d1_bench.
do $$ begin if current_database() not like 'd1\_bench%' then raise exception 'Only in d1_bench';end if;end $$;
set session_replication_role=replica;-- no foreign keys to people, no triggers
select setseed(0.42);
create temp table sec(v text,n int,kinds text[]);
insert into sec values('restaurant',6653,null),('cafe_bar',1900,'{cafe,bakery,bar,pub}'),('fuel',420,null),('pharmacy',1250,null),('grocery',900,null),
 ('vehicle_dealer',160,null),('real_estate',240,null),('convenience',1700,'{pulperia,minisuper,kiosk}'),('hardware',1100,'{hardware,paint,building_materials}'),
 ('lodging',2900,'{hotel,hostel,guest_house,cabins}'),('health',900,'{clinic,doctors,dentist,optician}'),('vet_pets',620,'{veterinary,pet_shop}'),
 ('auto_services',1500,'{repair,motorcycle_repair,car_wash,tyres}'),('beauty',1300,'{hairdresser,barber,beauty,nails}'),('fitness',420,'{gym,yoga,crossfit}'),
 ('tours',500,'{museum,gallery,tour_operator}'),('banking',800,'{bank,atm,exchange}'),('parking',300,'{public,covered}'),('car_wash',150,'{car_wash,detailing}'),
 ('attraction',700,'{waterfall,beach,viewpoint}'),('retail',1500,'{clothes,shoes,electronics}'),('mall',90,'{mall,plaza}'),('food_shop',500,'{butcher,seafood,market}'),
 ('government',500,'{municipality,post_office,court}'),('education',800,'{university,college,school}'),('transport',160,'{bus_station,airport}');
create temp table ct as select row_number() over(order by c.id) i,c.name c,p.name p,9.0+random()*1.9 lat,-85.5+random()*2.4 lng from cantones c join provincias p on p.id=c.provincia_id;
create temp table w1 as select row_number() over() i,x from unnest(array['La Casona','El Buen Sabor','Ñandú','D''Lucía','Café Müller','Super 7eleven','Taller 5e9f9 Norte','2x1 Pizza',
 '100% Natural','¡Olé!','AM PM','Más x Menos','El Rincón','Mc','Don Beto','KFC','Pali','La Esquina de la Abuela','Ópticas Visión','Pão & Cia','La Unión','Bar','San José','Farmacia Fischel',
 'Ferretería EPA','Hotel','Marisquería','Peluquería','B.A.C','Ω Omega','Banco Nacional','İstanbul','Pizza Hut','Soda Tapia','Rosti','El Patio','Sabor a Leña']) x;
create temp table w2 as select row_number() over() i,x from unnest(array['','','','','Centro','del Norte','de Doña Ana','No. 2','Express','& Hijos','S.A.','Pizza','Grill','24/7','Restaurante','(sucursal)','Escazú','Tica','Real','Sur']) x;
create temp table br as select row_number() over() i,x from unnest(array['Delta','DELTA','Uno','Puma','Total','BAC','B.A.C','Bac','Más x Menos','MAS X MENOS','Mas x Menos','Pali','Palí','AM PM','AM/PM','Am Pm','Banco Nacional','BCR','McDonald''s']) x;
create temp table cu as select row_number() over() i,x from unnest(array['comida-tipica','pizza','italiana','mariscos','china','sushi','vegetariana','comida-rapida','carnes','postres']) x;
insert into dir_places(id,slug,vertical_id,name,admin_area_1,admin_area_2,admin_area_3,locality,address_line,lat,lng,location_precision,phone,website,email,attributes,status,verification_level,rating_avg,rating_count,created_at,updated_at,claim_status)
select md5('p'||g)::uuid,
 trim(both '-' from left(replace(dir_normalize(nm),' ','-'),50))||'-'||to_hex(g),
 v,nm,case when r1<0.97 then case when g%211=0 then upper(p) else p end end,case when r1<0.95 then case when g%197=0 then lower(c) else c end end,
 case when r2<0.6 then (array['Carmen','Merced','San Rafael','San Antonio','Ángeles'])[1+g%5] end,
 case when r3<0.7 then (array['Barrio Luján','Centro','La Paz','Pueblo Nuevo','Calle 5'])[1+g%5] end,
 case when r4<0.6 then 'Avenida '||(g%40)||', '||(g%9)*50||' metros '||(array['norte','sur','este','oeste'])[1+g%4]||' del parque' end,
 case when r5<0.96 then round((lat+(random()-0.5)*0.12)::numeric,6) end,case when r5<0.96 then round((lng+(random()-0.5)*0.12)::numeric,6) end,
 case when r5>=0.96 then 'unknown' else (array['exact','street','locality','area'])[1+g%4] end,
 case when r6<0.55 then '+506 2'||lpad((g*7919%1000000)::text,7,'0') end,case when r7<0.3 then 'https://ejemplo.test/'||g end,case when r7<0.1 then 'correo'||g||'@ejemplo.test' end,
 jsonb_strip_nulls(jsonb_build_object('kind',case when r8<0.93 then kinds[1+g%array_length(kinds,1)] end,
  'cuisines',case when v in('restaurant','cafe_bar') and r9<0.5 then (select jsonb_agg(x order by i) from cu where i in(1+g%10,1+(g/10)%10)) end,
  'soda',case when v='restaurant' and g%9=0 then true when v='restaurant' and g%50=1 then false end,
  'brand',case when v in('fuel','banking') and r9<0.7 then (select x from br where i=1+(g*31)%19) end,
  'chain',case when v='grocery' and r9<0.6 then (select x from br where i=1+(g*17)%19) end,
  'atm',case when v='banking' and g%4=0 then true end,'publicService',case when v in('health','education') and g%5=0 then true end,
  'priceLevel',case when v in('restaurant','cafe_bar') and g%6=0 then 1+(g/6)%4 end,
  'licenseNumber',case when v='pharmacy' then 'LIC-SECRETA-'||g end,
  'open24h',case when v='fuel' and g%7=0 then true end,'wifi',case when g%8=0 then true end,'whatsapp',case when g%12=0 then 'https://wa.me/5068'||lpad((g%1000000)::text,7,'0') end)),
 case when r10<0.92 then 'published' when r10<0.95 then 'hidden' when r10<0.97 then 'draft' when r10<0.99 then 'removed' else 'closed_permanently' end,
 (array['imported','imported','imported','unverified','claimed','verified','license_verified'])[1+(case when r11<0.93 then g%4 else 4+g%3 end)],
 case when r12<0.35 then round((2.5+random()*2.5)::numeric,2) end,case when r12<0.35 then 1+floor(power(random(),4)*3000)::int else 0 end,
 timestamptz '2026-11-01 00:00+00'+((g*37)%4000)*interval '1 minute'+(g%3)*interval '0.000501 second',timestamptz '2026-12-01 00:00+00'+(g%9000)*interval '1.0005 minute',
 case when r11>=0.93 then 'claimed' else 'unclaimed' end
from(select g,s.v,s.kinds,ct.*,(select x from w1 where i=1+floor(z.a*37)::int)||coalesce(nullif(' '||(select x from w2 where i=1+floor(z.b*20)::int),' '),'')||case when z.a*1000-floor(z.a*1000)<0.4 then ' '||(g%300) else '' end nm,
  random() r1,random() r2,random() r3,random() r4,random() r5,random() r6,random() r7,random() r8,random() r9,random() r10,random() r11,random() r12
 from(select row_number() over()::int g,v,kinds from sec,generate_series(1,(n/0.92)::int)) s
 cross join lateral(select random() a,random() b,random() c where s.g>0) z join ct on ct.i=1+floor(power(z.c,2)*(select count(*) from ct))::int) q;
-- Hours: ordinary, split, past midnight, all week round, minutes at the edges.
insert into dir_place_hours(place_id,weekday,seq,opens,closes)
select id,d,k.seq,k.o,k.c from(select id,('x'||substr(md5(id::text),1,6))::bit(24)::int h from dir_places) p cross join generate_series(0,6) d cross join lateral(
 select 0 seq,time '00:00' o,time '23:59' c where h%23=1 union all select 0,time '00:00',time '24:00' where h%23=2
 union all select 0,time '08:00',time '17:30' where h%23 in(3,4,5) and d between 1 and 6 union all select 0,time '06:15',time '12:00' where h%23=6
 union all select 1,time '13:00',time '21:45' where h%23=6 union all select 0,time '18:00',time '02:30' where h%23 in(7,8) and d<>1
 union all select 0,time '00:00',time '23:59' where h%23=9 and d<6 union all select 0,time '10:00',time '00:00' where h%23=10) k;
insert into dir_place_media(id,place_id,kind,url,source_id,status,origin) select md5('m'||id)::uuid,id,'photo','https://ejemplo.test/foto/'||slug,'osm',case when h%10<8 then 'active' else 'hidden' end,'seed'
 from(select id,slug,('x'||substr(md5(id::text),7,6))::bit(24)::int h from dir_places) p where h%5<3;
insert into dir_place_order_links(place_id,channel,value,updated_by) select id,(array['whatsapp','web','phone'])[1+h%3],(array['https://wa.me/50688887777','https://pedidos.test/a','+506 8888 7777'])[1+h%3],md5('u')::uuid
 from(select id,('x'||substr(md5(id::text),13,6))::bit(24)::int h from dir_places) p where h%11=0;
insert into dir_place_managers(id,place_id,user_id,role,claim_id,granted_by) select md5('o'||id)::uuid,id,md5('u'||id)::uuid,'owner',md5('c'||id)::uuid,md5('u')::uuid from dir_places where claim_status='claimed' and substr(md5(id::text),1,1)<'d';
insert into dir_moderation_log(actor_id,action_id,kind,target_id,place_id,decision,after) select md5('u')::uuid,md5('l'||id)::uuid,'place',id,id,'create','{}' from dir_places where substr(md5(id::text),1,2)='a7';
insert into dir_reservation_settings(place_id,enabled,updated_by) select id,substr(md5(id::text),3,1)<'c',md5('u')::uuid from dir_places where claim_status='claimed';
insert into dir_place_offers(id,place_id,title,terms,starts_on,ends_on,status,created_by) select md5('f'||id||k)::uuid,id,'Oferta','Condiciones',date '2026-12-18'+k,date '2026-12-20'+k*3,case when k=2 then 'ended' else 'active' end,md5('u')::uuid
 from dir_places,generate_series(0,2) k where substr(md5(id::text),2,2) in('b1','b2','b3');
insert into pro_menu_settings(place_id,prices_include_iva,updated_at) select id,substr(md5(id::text),4,1)<'8',timestamptz '2026-12-10 10:00+00' from dir_places where claim_status='claimed' and vertical_id in('restaurant','cafe_bar');
insert into pro_menu_sections(id,place_id,name_es,sort) select md5('ms'||place_id)::uuid,place_id,'Platos',1 from pro_menu_settings;
insert into pro_menu_items(id,place_id,section_id,name_es,price_minor,sort,status,updated_at) select md5('mi'||place_id||k)::uuid,place_id,md5('ms'||place_id)::uuid,'Plato '||k,(1500+(('x'||substr(md5(place_id::text||k),1,5))::bit(20)::int%9000))*100,k,'published',timestamptz '2026-12-11 10:00+00'+k*interval '1 second'
 from pro_menu_settings,generate_series(1,4) k where substr(md5(place_id::text),5,1)<'d';
-- 783: what the cards and pages show. Photos of every origin (menu last, never two at one moment), logos, reviews, events, texts, answers, brands.
alter table dir_place_media drop constraint dir_place_media_upload_shape;-- files and credits are not copied
insert into dir_place_media(id,place_id,kind,url,source_id,status,origin,sha256,width,height,sort,category,created_at,alt_es)
 select md5('n'||id||k)::uuid,id,case when k=0 then 'logo' else 'photo' end,'https://ejemplo.test/propia/'||slug||'/'||k,'osm',case when (h+k)%9=0 then 'pending' when (h+k)%10=0 then 'hidden' else 'active' end,
  (array['owner','collected','commons','user'])[case when h%40=0 then 4 else 1+(h+k)%3 end],encode(sha256((id::text||k)::bytea),'hex'),800,600,(k*7)%3,(array[null,'menu','food','interior'])[1+(h+k)%4],timestamptz '2026-12-01 00:00+00'+k*interval '1 minute',case when k=2 then 'Fachada' end
 from(select id,slug,('x'||substr(md5(id::text),8,6))::bit(24)::int h from dir_places) p cross join generate_series(0,15) k where h%4=0 and k<=h%16;
insert into dir_reviews(id,place_id,author_id,author_name_snapshot,rating,comment,moderation_status,moderation_reason,created_at)
 select md5('r'||id||k)::uuid,id,md5('a'||id||k)::uuid,'Persona '||k,1+k%5,'Muy buena atención '||k,case when k=2 then 'hidden' else 'published' end,case when k=2 then 'Motivo interno' end,timestamptz '2026-12-02 00:00+00'+k*interval '1 hour'
 from dir_places,generate_series(1,3) k where substr(md5(id::text),9,1)='a' and (k>1 or substr(md5(id::text),10,1)<'8');
insert into dir_events(id,place_id,title,starts_at,ends_at,description,status,moderation_status,moderation_reason,created_by)
 select md5('e'||id||k)::uuid,id,'Evento '||k,clock_timestamp()+(k*30-40)*interval '1 day',case when k=1 then clock_timestamp()+interval '1 day' end,'Descripción',case when k=3 then 'cancelled' else 'published' end,case when k=4 then 'hidden' else 'published' end,case when k=4 then 'Motivo interno' end,md5('u')::uuid
 from dir_places,generate_series(1,5) k where substr(md5(id::text),11,2) in('c1','c2') and k<>1;
insert into dir_place_about(place_id,about,updated_by) select id,'Somos '||name||E'\nBienvenidos',md5('u')::uuid from dir_places where substr(md5(id::text),12,1)='3';
insert into dir_place_attribute_answers(place_id,key,user_id,answer) select id,k,md5('w'||n)::uuid,case when n=4 and substr(md5(id::text),14,1)<'8' then 'no' else 'yes' end from dir_places,unnest(array['parking','sinpe']) k,generate_series(1,4) n where substr(md5(id::text),13,1)='5';
insert into dir_brands(id,slug,name,status) select md5('b'||n)::uuid,'marca-'||n,'Marca '||n,case when n=3 then 'hidden' else 'active' end from generate_series(1,5) n;
insert into dir_place_brands(place_id,brand_id,source,action_id) select id,md5('b'||(1+h%5))::uuid,'staff',md5('ba'||id)::uuid from(select id,('x'||substr(md5(id::text),15,6))::bit(24)::int h from dir_places) p where h%30=0;
insert into dir_field_provenance(place_id,field,source_id,action_id) select id,f,case when h%2=0 then 'osm' when f='hours' then 'google-maps' else 'store_web' end,md5('v'||id||f)::uuid from(select id,('x'||substr(md5(id::text),16,6))::bit(24)::int h from dir_places) p,unnest(array['name','hours']) f where h%3>0;
set session_replication_role=origin;
analyze;
-- The clock of the readers comes from one row, so both sides can be asked about the same moment.
create table bench_clock(t timestamptz);insert into bench_clock values(timestamptz '2026-12-22 12:10:30-06');
create function bench_now() returns timestamptz language sql stable as $$ select t from public.bench_clock $$;
do $$ begin execute regexp_replace(replace(pg_get_functiondef('public.dir_search_candidates'::regproc),'clock_timestamp()','public.bench_now()'),'\mnow\(\)','public.bench_now()','g');end $$;
