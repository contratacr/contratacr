-- Undo of 965_arrival_counts. The counts are lost; the site keeps working (arrivals are simply not counted).
drop function if exists public.record_arrival(text,text,text);
drop table if exists public.arrival_counts;
notify pgrst,'reload schema';
