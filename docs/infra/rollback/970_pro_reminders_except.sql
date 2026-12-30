-- Undo of supabase/migrations/970_pro_reminders_except.sql. ONLY with every business back in Supabase.
drop function if exists public.pro_appointment_reminders_run_except(timestamptz,integer,uuid[]);
