-- D1 may be the first to save the votes and reactions on the reviews of professionals (docs/infra/escrituras-d1.md, votos-d1.md). Needs 0021 and
-- 0024. Deploy the code that knows it BEFORE applying it. In `resenas`, which copies the reactions, it only says that what waits in the queue is not
-- to be touched: D1 never leads that area.
insert into copy_state(area,k,v) values('votos','leads','0'),('resenas','leads','0');
