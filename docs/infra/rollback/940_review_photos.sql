-- Undo 940. At any time and in any order with the code: without it the reviews have no photos, and the option is not offered.
-- The photos stop being shown, and where their files are is lost. To delete the files too, list them first:
--  select photo_store,unnest(array[path_1600,path_800,path_320]) from public.review_photos;
begin;
set local lock_timeout='5s';
drop function if exists public.account_deletion_review_photos(uuid);
drop function if exists public.review_photo_moderate(uuid,text,text,text);
drop function if exists public.review_photo_object(uuid,uuid,boolean);
drop function if exists public.review_photos_own(uuid,uuid);
drop function if exists public.review_photos_public(uuid);
drop function if exists public.review_photo_remove(uuid,uuid);
drop function if exists public.review_photo_add(uuid,jsonb);
drop function if exists public.review_photo_free_slot(uuid);
drop function if exists public.review_photos_visible(uuid);
drop table if exists public.review_photos;
notify pgrst,'reload schema';
commit;
