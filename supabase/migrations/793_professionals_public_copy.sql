-- 793 (professionals, 2026-12-23): what the copy of the public professional profiles in Cloudflare D1 needs from this database
-- (docs/infra/profesionales-d1.md). Same design as 782 for the directory. Nothing changes for the current readers.
--  1. prof_sync_log: one short row per change of a public profile or of anything its page shows (name and photo of the account,
--     reviews, followers, offers, jobs, public CV, old addresses). Written by triggers, so every path counts. Without a reader
--     for two days the triggers write nothing.
--  2. prof_sync_changes / prof_sync_list / prof_sync_rows: small reads for the copy. They return ONLY what a visitor without an
--     account already receives. Never: e-mail, identity number, WhatsApp number, internal notes, moderation reasons, who follows
--     or who wrote (only the public name and photo of a published review). The call number only when the professional made it
--     public («accepts calls»), as the page prints it today.
-- Only profiles that the public search lists: a suspended, hidden, disabled, rejected or withheld profile is answered as gone.
-- Service role only. Undo: drop the triggers, functions and two tables named prof_sync_*.
begin;
set local lock_timeout='5s';

create table public.prof_sync_state(one boolean primary key default true check(one),read_at timestamptz);
insert into public.prof_sync_state(one) values(true);
create table public.prof_sync_log(id bigint generated always as identity primary key,professional_id uuid not null);
alter table public.prof_sync_state enable row level security;
alter table public.prof_sync_log enable row level security;
revoke all on public.prof_sync_state,public.prof_sync_log from public,anon,authenticated;
grant select,insert,update,delete on public.prof_sync_state,public.prof_sync_log to service_role;

create function public.prof_sync_active() returns boolean language sql stable set search_path=public,pg_temp as $$
 select exists(select 1 from public.prof_sync_state where read_at>clock_timestamp()-interval '2 days') $$;
-- «maria-perez» of «maria-perez-1a2b3c4d»: the short address people share.
create function public.prof_sync_base(p_slug text) returns text language sql immutable set search_path=pg_catalog,pg_temp as $$
 select regexp_replace(p_slug,'-[a-z0-9]{8}$','') $$;

create function public.prof_sync_note_professional() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
-- Columns that no visitor sees: their changes are not copied.
declare unseen text[]:=array['updated_at','flag_count','is_flagged','banned_reason','banned_at','verification_reason','verification_method','verification_provider',
 'verification_updated_at','verified_at','id_document_note','no_cr_id','contact_email','contact_preference','availability','availability_public','created_app_environment','created_source_host','created_supabase_project_ref'];
begin
 if not public.prof_sync_active() then return null;end if;
 if tg_op='UPDATE' and to_jsonb(new)-unseen=to_jsonb(old)-unseen then return null;end if;
 insert into public.prof_sync_log(professional_id) values(coalesce(new.id,old.id));
 -- A short address stops being anybody's when a second person has it, and comes back when there is one again.
 if tg_op<>'UPDATE' or new.slug is distinct from old.slug then
  insert into public.prof_sync_log(professional_id) select p.id from public.professionals p
   where p.id<>coalesce(new.id,old.id) and public.prof_sync_base(p.slug) in(public.prof_sync_base(new.slug),public.prof_sync_base(old.slug));
 end if;
 return null;
end $$;
create function public.prof_sync_note_account() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if public.prof_sync_active() then
  insert into public.prof_sync_log(professional_id) select p.id from public.professionals p where p.profile_id=new.id
   union select r.professional_id from public.reviews r where r.client_id=new.id and r.professional_id is not null;
 end if;
 return null;
end $$;
-- Tables with a column that says whose profile it is (the argument of the trigger).
create function public.prof_sync_note_child() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if public.prof_sync_active() then
  insert into public.prof_sync_log(professional_id) select p.id from public.professionals p
   where p.id in((to_jsonb(new)->>tg_argv[0])::uuid,(to_jsonb(old)->>tg_argv[0])::uuid);
 end if;
 return null;
end $$;
create function public.prof_sync_note_cv() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if (coalesce(new.publico,false) or coalesce(old.publico,false)) and public.prof_sync_active() then
  insert into public.prof_sync_log(professional_id) select p.id from public.professionals p where p.profile_id=coalesce(new.user_id,old.user_id);
 end if;
 return null;
end $$;
create function public.prof_sync_note_hold() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare h public.moderation_holds:=coalesce(new,old);
begin
 if public.prof_sync_active() then
  insert into public.prof_sync_log(professional_id)
   select p.id from public.professionals p where h.target_type='professional' and p.id=h.target_id
   union select r.professional_id from public.reviews r where h.target_type='review' and r.id=h.target_id and r.professional_id is not null
   union select o.professional_id from public.professional_offers o where h.target_type='offer' and o.id=h.target_id and o.professional_id is not null
   union select j.employer_id from public.job_posts j where h.target_type='job' and j.id=h.target_id and j.employer_id is not null;
 end if;
 return null;
end $$;

create trigger prof_sync_note after insert or update or delete on public.professionals for each row execute function public.prof_sync_note_professional();
create trigger prof_sync_note after update on public.profiles for each row
 when((old.full_name,old.avatar_url,old.is_disabled) is distinct from (new.full_name,new.avatar_url,new.is_disabled)) execute function public.prof_sync_note_account();
create trigger prof_sync_note after insert or update or delete on public.reviews for each row execute function public.prof_sync_note_child('professional_id');
create trigger prof_sync_note after insert or delete on public.professional_follows for each row execute function public.prof_sync_note_child('professional_id');
create trigger prof_sync_note after insert or update or delete on public.professional_slug_aliases for each row execute function public.prof_sync_note_child('professional_id');
create trigger prof_sync_note after insert or update or delete on public.professional_cv_files for each row execute function public.prof_sync_note_child('professional_id');
create trigger prof_sync_note after insert or update or delete on public.professional_offers for each row execute function public.prof_sync_note_child('professional_id');
create trigger prof_sync_note after insert or update or delete on public.job_posts for each row execute function public.prof_sync_note_child('employer_id');
create trigger prof_sync_note after insert or update or delete on public.dir_place_legacy_links for each row execute function public.prof_sync_note_child('professional_id');
create trigger prof_sync_note after insert or update or delete on public.cv_documents for each row execute function public.prof_sync_note_cv();
create trigger prof_sync_note after insert or update or delete on public.moderation_holds for each row execute function public.prof_sync_note_hold();

-- The profiles that the public search may list, among these.
create function public.prof_sync_public(p_ids uuid[]) returns setof uuid language sql stable set search_path=public,pg_temp as $$
 select p.id from public.professionals p left join public.profiles f on f.id=p.profile_id
 where p.id=any(p_ids) and p.slug is not null and p.is_banned is false and p.oculto_del_buscador is false and p.verification_status<>'rejected'
  and f.is_disabled is not true and not public.content_is_held('professional',p.id) $$;

-- The public data of these profiles. `k`: only to search and order (never shown).
create function public.prof_sync_export(p_ids uuid[]) returns table(id uuid,j jsonb) language sql stable set search_path=public,pg_temp as $$
 with bases as materialized(select public.prof_sync_base(p.slug) base,count(*) n from public.professionals p group by 1)
 select p.id,jsonb_build_object(
  'p',jsonb_build_object('id',p.id,'profile_id',p.profile_id,'slug',p.slug,'hourly_rate',p.hourly_rate,'is_verified',p.is_verified,'is_featured',p.is_featured,'is_available',p.is_available,
   'rating_avg',p.rating_avg,'review_count',p.review_count,'bio',p.bio,'years_experience',p.years_experience,'portfolio_urls',p.portfolio_urls,'category_id',p.category_id,'professions',p.professions,
   'pricing',p.pricing,'services',p.services,'languages',p.languages,'business_name',p.business_name,'public_business_name_only',p.public_business_name_only,'workplaces',p.workplaces,
   'verification_status',p.verification_status,'insurance_networks',p.insurance_networks,'lat',p.lat,'lng',p.lng,'service_type',p.service_type,'videoconsulta',p.videoconsulta)
  ||jsonb_build_object('portfolio_items',p.portfolio_items,'allow_phone_call',p.allow_phone_call,'coverage_areas',p.coverage_areas,'coverage_provincias',p.coverage_provincias,'coverage_country',p.coverage_country,
   'certifications',p.certifications,'cv_profile',p.cv_profile,'social_links',p.social_links,'work_hours',p.work_hours,
   'full_name',f.full_name,'avatar_url',f.avatar_url,'province',v.name,'canton',c.name),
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

-- `at`: when this was read, in microseconds of this database. Calls are answered one after another, so a later `at` always
-- means newer data: the copy never lets an older answer bring back a profile that a newer one removed.
create function public.prof_sync_rows(p_ids uuid[]) returns jsonb language plpgsql set search_path=public,pg_temp as $$
declare read_at bigint;res jsonb;
begin
 if p_ids is null or cardinality(p_ids)>100 then raise exception 'Invalid sync request' using errcode='22023';end if;
 perform pg_advisory_xact_lock(7930001);
 read_at:=floor(extract(epoch from clock_timestamp())*1000000);
 select jsonb_agg(e.j||jsonb_build_object('h',md5(e.j::text))) into res from public.prof_sync_export(p_ids) e;
 return jsonb_build_object('at',read_at,'rows',coalesce(res,'[]'),
  'gone',(select coalesce(jsonb_agg(x),'[]') from unnest(p_ids) x where x not in(select (r#>>'{p,id}')::uuid from jsonb_array_elements(coalesce(res,'[]')) r)));
end $$;

-- Next changes: every profile that left first, then up to p_limit profiles. `ids`: the notes this answer covers; they are
-- deleted when the next call brings them in p_done. `gap`: changes were not being noted: compare everything.
create function public.prof_sync_changes(p_done bigint[] default '{}',p_limit integer default 25) returns jsonb language plpgsql set search_path=public,pg_temp as $$
declare gap boolean;who uuid[];here uuid[];part uuid[];res jsonb;
begin
 if p_done is null or cardinality(p_done)>5000 or p_limit not between 1 and 100 then raise exception 'Invalid sync request' using errcode='22023';end if;
 perform pg_advisory_xact_lock(7930001);
 if cardinality(p_done)>0 then delete from public.prof_sync_log where id=any(p_done);end if;
 gap:=not public.prof_sync_active();
 update public.prof_sync_state set read_at=clock_timestamp() where read_at is null or read_at<clock_timestamp()-interval '10 minutes';
 select coalesce(array_agg(distinct x.professional_id),'{}') into who from(select l.professional_id from public.prof_sync_log l order by l.id limit 1000) x;
 select coalesce(array_agg(x),'{}') into here from public.prof_sync_public(who) x;
 part:=here[1:p_limit]||array(select x from(select unnest(who) x except select unnest(here)) g limit 100-p_limit);
 -- The notes are chosen before the data is read: what changes in between is noted again.
 res:=jsonb_build_object('ids',(select coalesce(jsonb_agg(x.id),'[]') from(select l.id from public.prof_sync_log l where l.professional_id=any(part) order by l.id limit 5000) x));
 return res||public.prof_sync_rows(part)||jsonb_build_object('gap',gap,'more',cardinality(part)<cardinality(who));
end $$;

-- The public profiles in small pages: id and fingerprint of what the copy should have.
create function public.prof_sync_list(p_after uuid default null,p_limit integer default 200) returns jsonb language plpgsql set search_path=public,pg_temp as $$
declare read_at bigint;page uuid[];
begin
 if p_limit not between 1 and 500 then raise exception 'Invalid sync request' using errcode='22023';end if;
 perform pg_advisory_xact_lock(7930001);
 read_at:=floor(extract(epoch from clock_timestamp())*1000000);
 select coalesce(array_agg(x.id order by x.id),'{}') into page from(select p.id from public.professionals p where p_after is null or p.id>p_after order by p.id limit p_limit) x;
 return jsonb_build_object('at',read_at,'rows',(select coalesce(jsonb_agg(jsonb_build_array(e.id,md5(e.j::text)) order by e.id),'[]') from public.prof_sync_export(page) e),
  'next',case when cardinality(page)=p_limit then page[p_limit] end);
end $$;

do $$ declare f text;begin
 foreach f in array array['prof_sync_active()','prof_sync_base(text)','prof_sync_note_professional()','prof_sync_note_account()','prof_sync_note_child()','prof_sync_note_cv()','prof_sync_note_hold()',
  'prof_sync_public(uuid[])','prof_sync_export(uuid[])','prof_sync_rows(uuid[])','prof_sync_changes(bigint[],integer)','prof_sync_list(uuid,integer)'] loop
  execute 'revoke all on function public.'||f||' from public,anon,authenticated';
  if f!~'note_' then execute 'grant execute on function public.'||f||' to service_role';end if;
 end loop;
end $$;
notify pgrst,'reload schema';
commit;
