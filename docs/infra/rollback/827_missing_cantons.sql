-- Undo of 827. The rows that already use one of the added cantons keep it: only the ones nobody uses are removed.
begin;
delete from public.cantones c where id in('sj-tu','al-rc','pu-pa','pu-mv','pu-pj')
 and not exists(select 1 from public.projects p where p.canton_id=c.id) and not exists(select 1 from public.professionals p where p.canton_id=c.id);
update public.cantones set name='Valverde Vega' where id='al-va';
update public.cantones set name='Aguirre' where id='pu-ag';
commit;
