-- D1 may be the first to save a proposal, and the choice of one (docs/infra/escrituras-d1.md, solicitudes-d1.md section 12). Needs 0016, 0024 and 0027. Deploy the code that
-- knows it BEFORE applying it. `leads` as in 0024: only the cron changes it.
-- One for each professional and request, as in Supabase. A copy that was halfway may have two: the one read last stays.
delete from proposals where _k in(select a._k from proposals a join proposals b on b.project_id=a.project_id and b.professional_id=a.professional_id and(b._at>a._at or(b._at=a._at and b._k>a._k)));
create unique index proposals_own on proposals(project_id,professional_id);
-- What still has to be told: to the client, a proposal (its card in Mensajes, or its notice); to the professionals, that one of them was chosen. PRIVATE. It is
-- told only once Supabase has it, and the row leaves then, or when it is refused. Usually it lives a second; the job of every minute takes what a request could not finish.
create table proposal_tells(id text primary key,project_id text not null,professional_id text not null,data text not null,at integer not null,next integer not null,tries integer not null default 0) without rowid;
create index proposal_tells_next on proposal_tells(next);
insert into copy_state(area,k,v) values('solicitudes','leads','0');
