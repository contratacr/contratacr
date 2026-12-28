-- Besides requests: jobs, promotions, accounts and professional profiles (docs/infra/datos-de-contacto.md; 932 in Supabase). The same table, with more kinds. What it already has stays.
create table contacts_next(
 kind text not null check(kind in('request','job','offer','account','professional')),
 item text not null,
 owner text not null,
 key_name text not null,
 sealed text not null,
 at integer not null,
 primary key(kind,item)
) without rowid;
insert into contacts_next select kind,item,owner,key_name,sealed,at from contacts;
drop table contacts;
alter table contacts_next rename to contacts;
create index contacts_owner on contacts(owner);
-- Each kind has its own switch and its own comparison; those of requests keep their names without a kind.
insert into contact_state(k,v) select s.k||':'||x.kind,s.v
 from(select 'mode' k,'off' v union all select 'fresh','0' union all select 'trust','0' union all select 'pass','' union all select 'done','') s,
 (select 'job' kind union all select 'offer' union all select 'account' union all select 'professional') x;
