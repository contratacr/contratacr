-- Undo 941: the two columns are read again as 175 and 650 left them.
begin;
set local lock_timeout='5s';
grant select(photo_urls,guided_answers) on public.projects to authenticated;
commit;
notify pgrst,'reload schema';
