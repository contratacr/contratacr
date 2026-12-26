-- 799 (professionals, 2026-12-23): the copy of the public profiles follows "show only the business name".
-- prof_sync_export (migration 793) is the same function with one change: for a profile with that choice and a business name,
-- the name of the account in the copy is the business name. The application applies the same rule when it reads the database
-- (src/lib/professionals/public-name.ts), so the order of this migration and the deploy does not matter.
-- The fingerprint of those profiles changes with it; they are noted so the copy takes them in its next minute instead of
-- waiting for the nightly comparison. Small write: one short row per such profile.
-- Undo: run the prof_sync_export of migration 793 again.
begin;
set local lock_timeout='5s';
set local statement_timeout='60s';

create or replace function public.prof_sync_export(p_ids uuid[]) returns table(id uuid,j jsonb) language sql stable set search_path=public,pg_temp as $$
 with bases as materialized(select public.prof_sync_base(p.slug) base,count(*) n from public.professionals p group by 1)
 select p.id,jsonb_build_object(
  'p',jsonb_build_object('id',p.id,'profile_id',p.profile_id,'slug',p.slug,'hourly_rate',p.hourly_rate,'is_verified',p.is_verified,'is_featured',p.is_featured,'is_available',p.is_available,
   'rating_avg',p.rating_avg,'review_count',p.review_count,'bio',p.bio,'years_experience',p.years_experience,'portfolio_urls',p.portfolio_urls,'category_id',p.category_id,'professions',p.professions,
   'pricing',p.pricing,'services',p.services,'languages',p.languages,'business_name',p.business_name,'public_business_name_only',p.public_business_name_only,'workplaces',p.workplaces,
   'verification_status',p.verification_status,'insurance_networks',p.insurance_networks,'lat',p.lat,'lng',p.lng,'service_type',p.service_type,'videoconsulta',p.videoconsulta)
  ||jsonb_build_object('portfolio_items',p.portfolio_items,'allow_phone_call',p.allow_phone_call,'coverage_areas',p.coverage_areas,'coverage_provincias',p.coverage_provincias,'coverage_country',p.coverage_country,
   'certifications',p.certifications,'cv_profile',p.cv_profile,'social_links',p.social_links,'work_hours',p.work_hours,
   'full_name',case when p.public_business_name_only and btrim(coalesce(p.business_name,''))<>'' then btrim(p.business_name) else f.full_name end,'avatar_url',f.avatar_url,'province',v.name,'canton',c.name),
  'x',jsonb_build_object(
   'hasWhatsapp',regexp_replace(coalesce(p.whatsapp,''),'\D','','g')<>'',
   'hasCallPhone',coalesce(p.allow_phone_call,false) and regexp_replace(coalesce(p.call_phone,'')||coalesce(p.whatsapp,''),'\D','','g')<>'',
   -- The number the page prints for everybody, only with «accepts calls» (telefonoVisible, profesionales/[slug]/page.tsx).
   'phone',case when p.allow_phone_call then substring(regexp_replace(regexp_replace(coalesce(nullif(p.call_phone,''),p.whatsapp,''),'\D','','g'),'^506(?=\d{8}$)','') from '^\d{8}$') end,
   'cvFile',exists(select 1 from public.professional_cv_files z where z.professional_id=p.id and z.visible) or public.has_public_cv_document(p.id),
   'followers',(select count(*) from public.professional_follows z where z.professional_id=p.id),
   'moved',exists(select 1 from public.dir_place_legacy_links z where z.professional_id=p.id and z.status='confirmed'),
   'reviews',(select coalesce(jsonb_agg(jsonb_build_object('id',r.id,'rating',r.rating,'comment',r.comment,'created_at',r.created_at,'job_title',r.job_title,
      'source',case when r.project_id is not null then 'verified' when r.whatsapp_contact_id is not null then 'contact' else 'direct' end,'name',a.full_name,'avatar',a.avatar_url) order by r.created_at,r.id),'[]')
     from public.reviews r left join public.profiles a on a.id=r.client_id where r.professional_id=p.id and r.moderation_status='published' and not public.content_is_held('review',r.id)),
   'offers',(select coalesce(jsonb_agg(to_jsonb(o) order by o.created_at desc,o.id),'[]') from(select o.id,o.professional_id,o.service_category_id,o.title,o.description,o.offer_type,o.service_label,o.image_urls,o.price_now,o.price_before,
       o.currency,o.price_unit,o.location_label,o.valid_until,o.quantity_available,o.status,o.created_at
      from public.professional_offers o where o.professional_id=p.id and o.status='published' and not public.content_is_held('offer',o.id) order by o.created_at desc,o.id limit 8) o),
   'jobs',(select coalesce(jsonb_agg(to_jsonb(o) order by o.created_at desc,o.id),'[]') from(select o.id,o.employer_id,o.service_category_id,o.duration_label,o.experience_level,o.title,o.description,o.responsibilities,o.requirements,o.benefits,
       o.employment_type,o.workplace_type,o.provincia_id,o.canton_id,o.location_label,o.salary_min,o.salary_max,o.salary_period,o.currency,o.show_salary,o.openings,o.application_deadline,o.status,o.created_at
      from public.job_posts o where o.employer_id=p.id and o.status='published' and not public.content_is_held('job',o.id) order by o.created_at desc,o.id limit 8) o)),
  'k',jsonb_build_object('created',floor(extract(epoch from p.created_at)*1000000)::bigint,'provincia_id',p.provincia_id,'canton_id',p.canton_id,'search_provincias',p.search_provincias,'search_cantones',p.search_cantones,
   -- Every address that leads here and to nobody else: old ones, then the short one.
   'names',(select coalesce(jsonb_agg(n order by n),'[]') from(
      select z.slug n from public.professional_slug_aliases z where z.professional_id=p.id and z.slug<>p.slug
       and not exists(select 1 from public.professional_slug_aliases y where y.slug=z.slug and y.professional_id<>p.id) and not exists(select 1 from public.professionals y where y.slug=z.slug)
      union select b.base from bases b where b.base=public.prof_sync_base(p.slug) and b.base<>p.slug and b.n=1 and not exists(select 1 from public.professionals y where y.slug=b.base)
       and not exists(select 1 from public.professional_slug_aliases y where y.slug=b.base and y.professional_id<>p.id)) z)))
 from public.professionals p left join public.profiles f on f.id=p.profile_id left join public.provincias v on v.id=p.provincia_id left join public.cantones c on c.id=p.canton_id
 where p.id in(select public.prof_sync_public(p_ids)) $$;

insert into public.prof_sync_log(professional_id)
 select p.id from public.professionals p
 where p.public_business_name_only and btrim(coalesce(p.business_name,''))<>'' and public.prof_sync_active();

commit;
