-- 700 (taxonomy study 2026-12-09, rollout step 5, owner OK). Service catalogue clean-up: LABELS AND VISIBILITY ONLY.
-- No id is renamed or deleted and no professional, service row, suggestion or notification is touched (AGENTS.md: ids keep
-- their professionals; adding aliases never publishes a pending service nor sends a decision notification).
--
-- 1. Duplicated concepts: the duplicate id is hidden from the menus (is_hidden). Its professionals keep working because
--    the code maps the duplicate to the live id (src/lib/data/service-id-aliases.ts): a search for the live id also matches
--    the duplicate, the duplicate shows the live label, and /profesionales/<duplicate> answers 308 to the live id's URL.
--       cafeteria → cafeterias            farmacia → farmacias              gasolinera → gasolineras
--       cctv → camaras_seguridad          sistemas_de_seguridad → alarmas   control_plagas → fumigacion
--       sublimacion_y_personalizacion → sublimaciones                       sistemas_de_riego → riego_automatizado
--       preparacion_para_examenes_de_admision → preparacion_universitaria   quiropodia → podologia
--    (The 55 ids that were already hidden keep is_hidden; the clear ones are aliased in the same code map.)
-- 2. Labels without platform names and the approved typo fixes (ids unchanged):
--       airbnb «Airbnb» → «Casas y apartamentos por días» (the word «airbnb» stays a search alias)
--       tecnologia «TI» → «Servicios de TI»; neuropsicologa → «Neuropsicología»; venta_repuestos_automotris → «Repuestos automotrices»
--    Hotel, hostel, cabina, airbnb, pizzería, mariscos, comida asiática and comida rápida point to their directory
--    subcategory in code (LEGACY_BUSINESS_CATEGORIES.filter, service-business-sections.ts); no database change for that.
-- Idempotent: every update only touches rows that still differ. Run on TEST first (supabase-migrations.yml, target test).
--
-- ROLLBACK (manual, only if the owner asks): the previous values are below; ids and professionals never changed.
--   update public.categories set is_hidden=false where id in ('cafeteria','farmacia','gasolinera','cctv','sistemas_de_seguridad',
--     'control_plagas','sublimacion_y_personalizacion','sistemas_de_riego','preparacion_para_examenes_de_admision','quiropodia');
--   update public.categories set name='Airbnb' where id='airbnb';
--   update public.categories set name='TI' where id='tecnologia';
--   update public.categories set name='Neuropsicóloga' where id='neuropsicologa';
--   update public.categories set name='Repuestos automotriz' where id='venta_repuestos_automotris';
--   (name_en: set back to null for those four ids if it was null before; the public catalogue then derives it again.)
-- and remove the matching entries from service-id-aliases.ts in the same deploy.
begin;

update public.categories set is_hidden=true
 where id in('cafeteria','farmacia','gasolinera','cctv','sistemas_de_seguridad','control_plagas','sublimacion_y_personalizacion',
  'sistemas_de_riego','preparacion_para_examenes_de_admision','quiropodia')
  and is_hidden is distinct from true;

update public.categories c set name=v.name,name_en=v.name_en
 from (values
  ('airbnb','Casas y apartamentos por días','Vacation rentals'),
  ('tecnologia','Servicios de TI','IT services'),
  ('neuropsicologa','Neuropsicología','Neuropsychology'),
  ('venta_repuestos_automotris','Repuestos automotrices','Auto parts')
 ) as v(id,name,name_en)
 where c.id=v.id and (c.name is distinct from v.name or c.name_en is distinct from v.name_en);

commit;
