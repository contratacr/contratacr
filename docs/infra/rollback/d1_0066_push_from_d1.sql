-- Undo 0066 of D1 (docs/infra/push-directo.md), with `push` of `avisos` in 0, `push_dues` empty and APP_PHONES_D1_READ and APP_PHONES_D1_SYNC in 0 and deployed. No notice is touched.
drop trigger if exists push_dues_gone;
drop table if exists push_dues;
drop table if exists app_phone_accounts;
delete from copy_state where area='aparatos' or (area='avisos' and (k='push' or k like 'push\_%' escape '\'));
