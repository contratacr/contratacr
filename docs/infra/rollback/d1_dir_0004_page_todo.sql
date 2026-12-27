-- Undo 0004 of the directory's D1: the triggers of 0002, as they were. Only to go back: with them, a place that changes twice before its page is copied stops the copy.
drop trigger page_ins;
drop trigger page_upd;
create trigger page_ins after insert on place begin delete from page where slug=new.slug; insert or ignore into page_todo(slug) values(new.slug); end;
create trigger page_upd after update of src_ms on place begin delete from page where slug=new.slug; insert or ignore into page_todo(slug) values(new.slug); end;
