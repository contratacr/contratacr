-- 928 (2026-12-27): "Oftalmología", next to Cardiología, Dermatología and the other medical specialties that already have their own service. Nothing else changes: whoever is a
-- "Médico especialista" stays there. Undo: docs/infra/rollback/928_ophthalmology.sql.
insert into public.categories(id,name,name_en,group_id,is_active,is_hidden,es_salud,supports_videoconsulta)
values('oftalmologia','Oftalmología','Ophthalmology','salud',true,false,true,true) on conflict(id) do nothing;
