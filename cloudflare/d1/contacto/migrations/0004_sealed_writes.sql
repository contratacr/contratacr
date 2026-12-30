-- What a person saved with contact details in it and Supabase does not have yet (docs/infra/negocio-primero-d1.md): the whole call, encrypted. It leaves as soon as Supabase answers.
-- `act` is the one that whoever saved it sent: repeated, it is the same row. `item`, what it is about in its part (a business, a case, the place of a day and an hour): what waits for one goes in order. Never anything that is worked out from what it says.
create table sealed_writes(
 actor text not null,
 act text not null,
 part text not null,
 item text not null,
 key_name text not null,
 sealed text not null,
 at integer not null,
 next_at integer not null,
 tries integer not null default 0,
 lease integer not null default 0,
 refused integer not null default 0 check(refused in(0,1)),
 -- How many times in its turn the database answered and did not take it, and since when; a silence does not count. After too many it is put aside (`parked`): it is not sent, it holds nobody, and it
 -- stays until the team decides. `warned`: whoever saved it was told, once, that it is detained.
 answered integer not null default 0,
 since integer not null default 0,
 parked integer not null default 0 check(parked in(0,1)),
 warned integer not null default 0 check(warned in(0,1)),
 primary key(actor,act)
) without rowid;
create index sealed_writes_item on sealed_writes(item);
create index sealed_writes_due on sealed_writes(next_at);
-- Each minute takes some of each part, so that many of one do not hold the others.
create index sealed_writes_turn on sealed_writes(part,next_at);
-- `0` (Supabase saves, as always), `compare` (Supabase saves, and it is counted whether D1 would have said the same) or `1`. Only a person changes it, and it counts at once.
insert into contact_state(k,v) values('first:places','0'),('first:claims','0');
