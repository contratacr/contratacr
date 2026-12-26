-- Undo 851 (docs/infra/pro-permiso-una-pregunta.md). At any time and in any order with the code: without the function every request to /api/pro
-- asks about the account as before. Better with PRO_PERMISSION_ONE_QUESTION in 0 first, so nobody asks a question that is not answered.
begin;
set local lock_timeout='5s';
do $$ begin
 perform set_config('lock_timeout','300ms',true);
 for i in 1..40 loop
  begin
   drop function if exists public.pro_request_permission(uuid,text);
   drop table if exists public.pro_permission_state;
   exit;
  exception when lock_not_available then
   if i=40 then raise;end if;
  end;
  perform pg_sleep(0.1+random()*0.2);
 end loop;
 perform set_config('lock_timeout','5s',true);
end $$;
notify pgrst,'reload schema';
commit;
