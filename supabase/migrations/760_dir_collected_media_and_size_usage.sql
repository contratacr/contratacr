-- 760 (2026-12-12, owner decision with his lawyer: Google Maps, social networks and the business's own website are allowed
-- sources WITH CREDIT for photos, logos, phone, hours and website of directory places). Used by
-- scripts/directory/import-collected.mjs (dry run by default). See docs/directory-photos.md, «Datos recolectados».
-- * dir_data_sources: 'google-maps', 'facebook', 'instagram', 'website' (kind 'partner'), so dir_place_mutate records the
--   real origin of a filled phone / website / hours in dir_field_provenance (ref = source page, observedAt = collectedAt).
-- * dir_place_media origin 'collected': a reviewed photo from one of those sources. Stored like a Commons photo (three
--   variants + sha256, no uploader), status active/hidden/removed only, attribution {source, sourceUrl, provider,
--   author?, collectedAt} with source in the four ids above and an https source page. The rest of the 541 shape is
--   unchanged (copied verbatim).
-- * dir_import_size_usage(): database size and Supabase Storage usage (all buckets: the 1 GB of the Free plan is shared),
--   read by the importer before every batch (warn 80 %, abort 90 %). SECURITY DEFINER because storage.objects and
--   pg_database_size are not reachable through PostgREST; executable only by service_role.
begin;

insert into public.dir_data_sources(id,name,kind,license,attribution,url,allows_phone,share_alike,public_attribution) values
 ('google-maps','Google Maps','partner','Ficha pública del negocio / public business listing','Google Maps','https://www.google.com/maps',true,false,false),
 ('facebook','Facebook','partner','Página pública del negocio / public business page','Facebook','https://www.facebook.com',true,false,false),
 ('instagram','Instagram','partner','Perfil público del negocio / public business profile','Instagram','https://www.instagram.com',true,false,false),
 ('website','Sitio web del negocio / business website','partner','Sitio propio del negocio / the business''s own website','Sitio web del negocio / business website',null,true,false,false)
on conflict(id) do nothing;

do $$begin
 alter table public.dir_place_media drop constraint if exists dir_place_media_upload_shape;
 alter table public.dir_place_media add constraint dir_place_media_upload_shape check(
   origin in('seed','owner','user','commons','openverse','collected')
   and (origin='seed' or (sha256~'^[a-f0-9]{64}$' and width between 200 and 1600 and height between 200 and 1600
     and path_1600~'^dir-places/[0-9a-f-]{36}/1600\.(webp|jpg)$' and path_800~'^dir-places/[0-9a-f-]{36}/800\.(webp|jpg)$' and path_320~'^dir-places/[0-9a-f-]{36}/320\.(webp|jpg)$'
     and (origin in('commons','openverse','collected') or uploader_id is not null)))
   and (origin<>'commons' or (uploader_id is null and status in('active','hidden','removed') and attribution->>'source'='wikimedia-commons'
     and length(coalesce(attribution->>'license',''))>0 and coalesce(attribution->>'sourceUrl','')~'^https://commons\.wikimedia\.org/'))
   and (origin<>'openverse' or (uploader_id is null and attribution->>'source'='openverse'
     and length(coalesce(attribution->>'license',''))>0 and coalesce(attribution->>'sourceUrl','')~'^https://'))
   and (origin<>'collected' or (uploader_id is null and status in('active','hidden','removed')
     and attribution->>'source' in('google-maps','facebook','instagram','website') and coalesce(attribution->>'sourceUrl','')~'^https://'))
   and (origin<>'owner' or review_id is null)
   and (caption is null or (length(caption) between 1 and 200 and caption!~*'(https?://|www\.)'))
   and (moderation_reason is null or length(moderation_reason) between 3 and 1000)
   and revision>0 and (status<>'pending' or origin in('user','openverse')));
end $$;

create or replace function public.dir_import_size_usage() returns jsonb
language sql stable security definer set search_path=pg_catalog,pg_temp as $$
 select jsonb_build_object(
  'dbBytes',pg_catalog.pg_database_size(pg_catalog.current_database()),
  'storageBytes',coalesce((select sum(coalesce((o.metadata->>'size')::bigint,0)) from storage.objects o),0),
  'buckets',coalesce((select jsonb_object_agg(b.bucket_id,b.bytes) from(
    select o.bucket_id,sum(coalesce((o.metadata->>'size')::bigint,0)) bytes from storage.objects o group by o.bucket_id) b),'{}'::jsonb)) $$;
revoke all on function public.dir_import_size_usage() from public,anon,authenticated;
grant execute on function public.dir_import_size_usage() to service_role;

commit;
