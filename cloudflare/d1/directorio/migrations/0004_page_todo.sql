-- A place that changes again while its page is still waiting (docs/infra/directorio-d1.md, section 10). The triggers of 0002 said "insert or ignore", but in SQLite the way of solving a
-- conflict is the one of the statement that fires them, and a place is stored with "on conflict do update": it failed, the run stopped, and every one after it, because the pages that wait
-- are copied last. The same triggers, which now look first. No table and no row changes; what was stopped goes on by itself in the next run.
drop trigger page_ins;
drop trigger page_upd;
create trigger page_ins after insert on place begin delete from page where slug=new.slug; insert into page_todo(slug) select new.slug where not exists(select 1 from page_todo t where t.slug=new.slug); end;
create trigger page_upd after update of src_ms on place begin delete from page where slug=new.slug; insert into page_todo(slug) select new.slug where not exists(select 1 from page_todo t where t.slug=new.slug); end;
