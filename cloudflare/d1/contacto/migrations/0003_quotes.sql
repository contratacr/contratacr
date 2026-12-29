-- Besides those: the client's phone and e-mail of a quote (docs/infra/datos-de-contacto.md, "Cotizaciones"; 953 in Supabase). The same table, with one more kind. What it already has stays.
create table contacts_next(
 kind text not null check(kind in('request','job','offer','account','professional','quote')),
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
insert into contact_state(k,v) values('mode:quote','off'),('fresh:quote','0'),('trust:quote','0'),('pass:quote',''),('done:quote','');
