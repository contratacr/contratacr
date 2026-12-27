-- What whoever manages a business was told that was saved and Supabase refused when it arrived (docs/infra/lo-del-dueno-primero-d1.md, section 6). Needs 0024 and 0027. It only adds: before
-- or after the code that knows it. Until it is here nothing of `ficha` is saved first.
-- `acts`: every action that a note carries, since several quick ones travel as one. `refused`: that action no longer counts as done.
alter table pending_writes add column acts text;
alter table first_actions add column refused integer;
-- PRIVATE: read only by the person of `actor`, from their session. One line for each screen and business, until they close it; never what the change said. It leaves with the account.
create table refused_changes(actor text not null,part text not null,place_id text not null,at integer not null,primary key(actor,part,place_id)) without rowid;
