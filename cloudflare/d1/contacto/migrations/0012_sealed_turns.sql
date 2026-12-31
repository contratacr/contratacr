-- After 0004 (docs/infra/negocio-primero-d1.md), in a file of its own: D1 runs each file once, by its name.
-- How many times in its turn the database answered and did not take it, and since when; a silence does not count. After too many it is put aside (`parked`): it is not sent, it holds nobody, and it
-- stays until the team decides. `warned`: whoever saved it was told, once, that it is detained. `item` is what it is about in its part: a business, a case, the place of a day and an hour.
alter table sealed_writes add column answered integer not null default 0;
alter table sealed_writes add column since integer not null default 0;
alter table sealed_writes add column parked integer not null default 0 check(parked in(0,1));
alter table sealed_writes add column warned integer not null default 0 check(warned in(0,1));
-- Each minute takes some of each part, so that many of one do not hold the others.
create index sealed_writes_turn on sealed_writes(part,next_at);
