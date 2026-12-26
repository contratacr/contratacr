-- D1 may be the first to save the favourites (docs/infra/escrituras-d1.md). Deploy the code that knows this table BEFORE applying it.
-- pending_writes: what was saved here and Supabase does not have yet. Only the key (["table","owner",...]), never the card: what is
--  sent is the row as it is at that moment, or its absence. `n` changes with every write of that key. `lease`: someone is sending it
--  until then. `next_at`: not before, after a failure.
-- `leads` in copy_state: 1 while D1 is the one that knows. Only the cron changes it.
create table pending_writes(area text not null,k text not null,owner text not null,n text not null,at integer not null,lease integer not null default 0,
 taken text not null default '',next_at integer not null default 0,tries integer not null default 0,primary key(area,k)) without rowid;
create index pending_writes_owner on pending_writes(owner,area);
-- One of each, as in Supabase. A copy that was halfway may have two: the one read last stays.
delete from saved_item_rows where _k in(select a._k from saved_item_rows a join saved_item_rows b on b.user_id=a.user_id and b.item_type=a.item_type and b.item_id=a.item_id and(b._at>a._at or(b._at=a._at and b._k>a._k)));
delete from saved_professional_rows where _k in(select a._k from saved_professional_rows a join saved_professional_rows b on b.client_id=a.client_id and b.professional_id=a.professional_id and(b._at>a._at or(b._at=a._at and b._k>a._k)));
create unique index saved_item_rows_own on saved_item_rows(user_id,item_type,item_id);
create unique index saved_professional_rows_own on saved_professional_rows(client_id,professional_id);
insert into copy_state(area,k,v) values('favoritos','leads','0');
