-- 796 (directory, 2026-12-23): the brand page asks for every branch on every visit (199 KB for 903 branches) although it almost
-- never changes. This reader calculates the same answer and sends it whole only when it is not the one the server already has.
-- {"v": fingerprint, "brand": dir_brand_public} the first time or after any change; {"v": fingerprint} when it is the same;
-- null when dir_brand_public says null. So a branch or a brand that is hidden is still out of the very next answer.
-- Additive: dir_brand_public does not change, and the code keeps using it while this one does not exist.
-- Undo: drop function public.dir_brand_public_if_changed(text,text).
begin;
create or replace function public.dir_brand_public_if_changed(p_slug text,p_known text default null) returns jsonb
language sql stable security invoker set search_path=public,pg_temp as $$
 select case when x.brand is null then null
  when md5(x.brand::text)=p_known then jsonb_build_object('v',p_known)
  else jsonb_build_object('v',md5(x.brand::text),'brand',x.brand) end
 from (select public.dir_brand_public(p_slug) as brand offset 0) x $$;
revoke all on function public.dir_brand_public_if_changed(text,text) from public,anon,authenticated;
grant execute on function public.dir_brand_public_if_changed(text,text) to service_role;
commit;
notify pgrst,'reload schema';
