-- Undo 942: the grants and the two policies of 010, as they were. Before going back to a version of the site from before 942.
begin;
set local lock_timeout='5s';
grant insert,update,delete,truncate,references,trigger on public.projects to anon,authenticated;
drop policy if exists "Clients can insert projects" on public.projects;
create policy "Clients can insert projects" on public.projects for insert with check(auth.uid()=client_id);
drop policy if exists "Clients can update their projects" on public.projects;
create policy "Clients can update their projects" on public.projects for update using(auth.uid()=client_id);
commit;
notify pgrst,'reload schema';
