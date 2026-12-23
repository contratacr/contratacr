-- Synthetic professionals for the tests of the D1 copy (docs/infra/profesionales-d1.md). Only for a throwaway local database.
-- Nobody here is real. Marks that must never reach the copy: PRIVADO, @ejemplo.test, WhatsApp 8800xxxx.
begin;
set local session_replication_role=replica;
select setseed(0.42);
create temp table c as select id,row_number() over(order by id)-1 n from public.categories;
create temp table z as select id,provincia_id,row_number() over(order by id)-1 n from public.cantones;
create temp table n as select i,md5('pro'||i)::uuid id,md5('acc'||i)::uuid acc,('x'||substr(md5('h'||i),1,7))::bit(28)::int h,
 (array['María','José','Ana','Luis','Óscar','Sofía'])[1+i%6]||' '||(array['Pérez','Núñez','Rojas','Ureña','Solís'])[1+i%5]||' '||(array['Mora','Vargas','Quirós'])[1+(i/7)%3] nom from generate_series(1,480) i;
insert into public.profiles(id,email,full_name,avatar_url,role,is_disabled) select acc,'pro'||i||'@ejemplo.test',nom,case when h%3>0 then 'https://res.cloudinary.com/demo/image/upload/v1/'||i||'.jpg' end,'professional',i%41=0 from n;
insert into public.profiles(id,email,full_name,avatar_url,role) select md5('cli'||i)::uuid,'cli'||i||'@ejemplo.test','Cliente '||i,case when i%2=0 then 'https://ejemplo.test.invalid/'||i||'.jpg' end,'client' from generate_series(1,200) i;
insert into public.professionals(id,profile_id,slug,whatsapp,call_phone,allow_phone_call,contact_email,bio,business_name,public_business_name_only,category_id,professions,services,pricing,hourly_rate,years_experience,
 provincia_id,canton_id,search_provincias,search_cantones,coverage_provincias,coverage_areas,coverage_country,workplaces,videoconsulta,service_type,languages,insurance_networks,certifications,cv_profile,portfolio_urls,portfolio_items,social_links,
 rating_avg,review_count,is_verified,is_featured,is_available,verification_status,is_banned,banned_reason,oculto_del_buscador,verification_reason,id_document_note,lat,lng,work_hours,created_at)
select n.id,n.acc,
 case when i%3=0 then 'negocio-'||i||'-'||substr(md5('s'||i),1,10) else 'persona-'||(case when i%50=1 then 1 else i end)||'-'||substr(md5('s'||i),1,8) end,
 case i%5 when 0 then '' when 1 then '+506 8800-'||lpad((i%10000)::text,4,'0') else '8800'||lpad((i%10000)::text,4,'0') end,case when i%7=0 then '2222 '||lpad((i%10000)::text,4,'0') when i%7=1 then '' end,i%2=0,'pro'||i||'@ejemplo.test',
 case when i%9=0 then null else 'Trabajo en '||(array['pintura','CONSTRUCCIÓN','diseño','Ñandú','jardinería'])[1+h%5]||'. Atención en todo momento, número '||i||E'.\nSegunda línea con % y _ y "comillas".' end,
 case when i%3=0 then (array['Pinturas Ágiles','TALLER Ñoño','Diseños S.A.','Soda & Café'])[1+h%4]||' '||i end,i%6=0,c1.id,
 case when i%11=0 then '{}' else array[c1.id,c2.id] end,
 case when i%13=0 then '[]' when i%17=0 then jsonb_build_array(jsonb_build_object('id','a','name','PRIVADO apagado','category',c1.id,'active',false,'priceAmount',5))
  else jsonb_build_array(jsonb_build_object('id','s1','name','Uno','category',c1.id,'active',true,'priceType',(array['por_hora','por_consulta','por_proyecto','a_convenir'])[1+h%4],'priceAmount',case when h%4<3 then 1000*(1+h%90) end,'description','Descripción uno'),
   jsonb_build_object('id','s2','name','PRIVADO apagado','category',c3.id,'active',false,'description','PRIVADO'),jsonb_build_object('id','s3','name','Tres','category',c2.id)) end,
 case when i%19=0 then '[{"id":"p","type":"por_hora","amount":9000}]'::jsonb else '[]' end,case when i%4=0 then 5000+h%9000 end,h%30,
 z1.provincia_id,z1.id,array[z1.provincia_id,z2.provincia_id],array[z1.id,z2.id],case when i%8=0 then array[z2.provincia_id] else '{}' end,jsonb_build_array(jsonb_build_object('level','canton','cantonId',z2.id,'cantonName','Cantón '||z2.id,'nota','PRIVADO')),i%23=0,
 jsonb_build_array(jsonb_build_object('id','w1','name','Local','level','canton','cantonId',z1.id,'provinciaId',z1.provincia_id,'address',case when i%3=1 then '' else 'Calle '||i end,'lat',9.7+(h%700)/1000.0,'lng',-84.6+(h%900)/1000.0)||case when i%10=0 then '{"receivesClients":false}'::jsonb else '{}' end),
 i%6=0,(array['presencial','domicilio',null])[1+i%3],case when i%4=1 then array['es','en'] when i%4=2 then array['es'] else '{}' end,case when i%5=0 then array['ins','otra'] else '{}' end,
 case when i%4=0 then '[{"id":"c1","name":"Curso","year":2020}]'::jsonb else '[]' end,'{"education":[{"title":"Bachiller","organization":"Colegio","period":"2010","description":""}],"experience":[],"skills":["orden"]}',
 (array(select 'https://res.cloudinary.com/demo/image/upload/f'||i||'-'||k||'.jpg' from generate_series(1,h%6) k)),case when i%2=0 then jsonb_build_array(jsonb_build_object('id','k','url','https://ejemplo.test.invalid/a.jpg','title','Caso')) else '[]' end,'{"instagram":"cuenta"}',
 (h%11)/2.0-(case when h%11=10 then 0.13 else 0 end),h%9,i%4=0,i%30=0,i%12<>0,(array['pending','verified','verified','under_appeal'])[1+h%4],false,null,false,'PRIVADO motivo','PRIVADO nota',9.9,-84.1,
 case when i%5=0 then '{"weekly":[{"weekday":1,"start":"08:00","end":"17:00"}],"closedDates":[]}'::jsonb end,timestamptz '2025-01-01'+i*interval '7 hours 13 seconds 123457 microseconds'
from n join c c1 on c1.n=n.h%24 join c c2 on c2.n=n.h%(select count(*) from c) join c c3 on c3.n=(n.h/7)%(select count(*) from c) join z z1 on z1.n=n.h%81 join z z2 on z2.n=(n.h/5)%81;
update public.professionals p set is_banned=true,banned_reason='PRIVADO' from n where n.id=p.id and i%37=0;
update public.professionals p set oculto_del_buscador=true from n where n.id=p.id and i%43=0;
update public.professionals p set verification_status='rejected' from n where n.id=p.id and i%47=0;
insert into public.professional_slug_aliases(slug,professional_id) select slug,id from public.professionals;
insert into public.professional_slug_aliases(slug,professional_id) select 'antes-'||i,id from n where i%10=0;
insert into public.professional_slug_aliases(slug,professional_id) select 'compartida-'||i/20,id from n where i%20 in(3,4);
insert into public.reviews(id,professional_id,client_id,rating,comment,created_at,moderation_status,moderation_reason,job_title,project_id,whatsapp_contact_id)
 select md5('r'||i||'-'||k)::uuid,id,md5('cli'||1+(h+k)%200)::uuid,1+(h+k)%5,'Comentario '||k||case when k=3 then ' PRIVADO oculto' else '' end,timestamptz '2026-01-01'+(i*7+k)*interval '1 hour',case when k=3 then 'hidden' else 'published' end,case when k=3 then 'PRIVADO' end,
  case when k=1 then 'Trabajo' end,case when k=1 then md5('x'||i)::uuid end,case when k=2 then md5('y'||i)::uuid end from n,generate_series(1,4) k where k<=h%5;
insert into public.moderation_holds(target_type,target_id,previous_state,reason) select 'review',md5('r'||i||'-4')::uuid,'{}','PRIVADO' from n where i%2=0;
insert into public.professional_follows(follower_id,professional_id) select md5('cli'||k)::uuid,id from n,generate_series(1,3) k where k<=h%4 and i%2=0;-- under 1000: more than that the database's own count is cut short
insert into public.professional_cv_files(professional_id,path,mime,size,visible) select id,'PRIVADO/'||i,'application/pdf',100,i%2=0 from n where i%5=0;
insert into public.cv_documents(user_id,tipo,titulo,datos,publico) select acc,'cv','PRIVADO','{}',i%14=0 from n where i%7=0;
insert into public.professional_offers(professional_id,title,description,status,created_at,valid_until) select id,'Oferta '||k,'Descripción larga de la oferta',case when k=2 then 'draft' else 'published' end,timestamptz '2026-10-01'+(i*20+k)*interval '1 minute',case when k=3 then date '2026-10-02' end from n,generate_series(1,10) k where i%9=0;
insert into public.job_posts(employer_id,title,description,employment_type,workplace_type,status,created_at) select id,'Empleo','Descripción larga del empleo que se publica aquí','full_time','remote',case when i%2=0 then 'published' else 'paused' end,timestamptz '2026-11-01'+i*interval '1 minute' from n where i%15=0;
insert into public.dir_place_legacy_links(professional_id,place_id,category_id,match_method,status,legacy_slug,legacy_snapshot,created_by) select id,md5('pl'||i)::uuid,'restaurantes','staff',case when i%2=0 then 'confirmed' else 'rolled_back' end,'x-'||i,'{}',id from n where i%60=5 or i%60=10;
commit;
