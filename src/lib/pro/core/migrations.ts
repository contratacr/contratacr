// The tables of one business (docs/infra/negocio-en-objetos.md). A version that was published is never changed: what is missing goes in a new one, at the end,
// and a new one only adds. `strict`: SQLite refuses a text where a number goes. Money is whole cents. Hours are milliseconds; days are "2026-12-28".
const axis = [
  `create table meta(key text primary key, value text not null) strict, without rowid`,
  // The key of each change that was made, with its answer: the same change again answers the same and does nothing.
  `create table receipts(person text not null, id text not null, command text not null, hash text not null, result text not null, at integer not null, primary key(person, id)) strict, without rowid`,
  // What happened, in order. Never changed.
  `create table events(n integer primary key autoincrement, id text not null unique, at integer not null, person text not null, person_name text not null, action text not null, entity text not null, entity_id text not null, before text, after text) strict`,
  `create index events_entity on events(entity, entity_id, n)`,
  // What whoever works in the business of another person did there.
  `create table activity(n integer primary key autoincrement, at integer not null, person text not null, person_name text not null, role text not null, capability text not null, method text not null, path text not null) strict`,
  // What the outside has to know (who works here, which codes are waiting): written with the change, delivered afterwards.
  `create table outbox(n integer primary key autoincrement, topic text not null, key text not null, value text not null, at integer not null) strict`,
  `create table counters(name text primary key, last integer not null check(last >= 0)) strict, without rowid`,
  `create table modules(module text primary key, enabled integer not null check(enabled in (0, 1)), source text not null check(source in ('owner', 'admin', 'billing')), revision integer not null default 1 check(revision > 0), updated_at integer not null) strict, without rowid`,

  `create table clients(id text primary key, position integer not null, name text not null, email text not null default '', phone text not null default '', notes text not null default '', identification text, trade_name text, grouping text, address text, archived integer not null default 0 check(archived in (0, 1)), created_at integer not null, updated_at integer not null) strict, without rowid`,
  `create index clients_position on clients(archived, position)`,
  // One quote makes one job.
  `create table jobs(id text primary key, position integer not null, client_id text not null references clients(id), client_name text not null, service text not null, stage text not null check(stage in ('new', 'quoting', 'scheduled', 'completed')), starts text not null default '', ends text not null default '', quote_id text unique, cancelled integer not null default 0 check(cancelled in (0, 1)), revision integer not null default 1 check(revision > 0), created_at integer not null, updated_at integer not null) strict, without rowid`,
  `create index jobs_client on jobs(client_id, position)`,

  // What is owed, what came in, and which payment covers which charge. A correction is a new row or `voided_at`, never another amount.
  `create table charges(id text primary key, number integer unique, client_id text not null references clients(id), job_id text references jobs(id), label text not null, amount_cents integer not null check(amount_cents between 0 and 1000000000000), due text, voided_at integer, created_at integer not null) strict, without rowid`,
  `create index charges_client on charges(client_id)`,
  `create index charges_job on charges(job_id)`,
  `create table payments(id text primary key, number integer unique, client_id text not null references clients(id), job_id text references jobs(id), label text not null, method text not null default '', amount_cents integer not null check(amount_cents between 1 and 1000000000000), received text not null, voided_at integer, created_at integer not null) strict, without rowid`,
  `create index payments_client on payments(client_id)`,
  `create table allocations(payment_id text not null references payments(id), charge_id text not null references charges(id), amount_cents integer not null check(amount_cents > 0), at integer not null, primary key(payment_id, charge_id)) strict, without rowid`,
  `create index allocations_charge on allocations(charge_id)`,
  ...["insert", "update"].map((when) => `create trigger allocations_fit_${when} after ${when} on allocations begin
     select raise(abort, 'CHECK constraint failed: allocation over the payment') where (select sum(amount_cents) from allocations where payment_id = new.payment_id) > (select amount_cents from payments where id = new.payment_id and voided_at is null) or exists(select 1 from payments where id = new.payment_id and voided_at is not null);
     select raise(abort, 'CHECK constraint failed: allocation over the charge') where (select sum(amount_cents) from allocations where charge_id = new.charge_id) > (select amount_cents from charges where id = new.charge_id) or exists(select 1 from charges where id = new.charge_id and voided_at is not null) or (select client_id from charges where id = new.charge_id) <> (select client_id from payments where id = new.payment_id);
   end`),
  // An amount that was written down is not changed.
  ...["charges", "payments"].map((t) => `create trigger ${t}_amount before update of amount_cents, client_id on ${t} when new.amount_cents <> old.amount_cents or new.client_id <> old.client_id begin select raise(abort, 'CHECK constraint failed: a written amount is not changed'); end`),
  ...["events", "receipts", "activity"].map((t) => `create trigger ${t}_fixed before update on ${t} begin select raise(abort, 'CHECK constraint failed: history is not changed'); end`),

  // The file is in R2; here is whose it is.
  `create table files(id text primary key, entity text not null, entity_id text not null, purpose text not null default 'file', name text not null, mime text not null, size integer not null check(size > 0), sha256 text not null check(length(sha256) = 64), object_key text not null unique, created_at integer not null, deleted_at integer) strict, without rowid`,
  `create index files_entity on files(entity, entity_id)`,
  // The same thing in another system. One of theirs is one of ours.
  `create table external_refs(system text not null, kind text not null, external_id text not null, entity text not null, entity_id text not null, data text not null default '{}', at integer not null, primary key(system, kind, external_id)) strict, without rowid`,
  `create index external_refs_entity on external_refs(entity, entity_id)`,
];

const team = [
  `create table members(id text primary key, person text not null unique, name text not null, email text not null, role text not null check(role in ('admin', 'manager', 'member', 'read_only')), active integer not null default 1 check(active in (0, 1)), revision integer not null default 1 check(revision > 0), created_at integer not null, updated_at integer not null) strict, without rowid`,
  `create table invites(id text primary key, email text not null, role text not null check(role in ('admin', 'manager', 'member', 'read_only')), code_hash text not null unique, status text not null default 'pending' check(status in ('pending', 'accepted', 'cancelled')), revision integer not null default 1 check(revision > 0), subject text not null, body text not null, expires_at integer not null, created_at integer not null) strict, without rowid`,
  // A copy of a role that can only take away. `name_key`: the name in small letters, one per role that is not archived.
  `create table custom_roles(id text primary key, name text not null, name_key text not null, base_role text not null check(base_role in ('admin', 'manager', 'member', 'read_only')), capabilities text not null, archived integer not null default 0 check(archived in (0, 1)), revision integer not null check(revision > 0), updated_at integer not null) strict, without rowid`,
  `create unique index custom_roles_name on custom_roles(name_key) where archived = 0`,
  `create table member_roles(member_id text primary key references members(id) on delete cascade, role_id text not null references custom_roles(id)) strict, without rowid`,
  `create table module_denies(one integer primary key check(one = 1), revision integer not null check(revision > 0), denies text not null) strict`,
];

const leads = [
  // Only where there is one: two clients without identification are two clients.
  `create unique index clients_identification on clients(identification) where identification <> ''`,
  // What a search looks at, without accents or capitals (pro_catalog_search).
  `alter table clients add column search text not null default ''`,
  `create index clients_page on clients(archived, id)`,

  // An opportunity that the business wrote down itself. The requests that arrive from ContrataCR come with the appointments. \`stage_id\` null: the stage follows by itself.
  `create table leads(id text primary key, client_id text not null references clients(id), title text not null, description text not null, address text not null, source_label text not null, project_type text not null, expected_start text, currency text not null check(currency in ('CRC', 'USD')), revenue_cents integer check(revenue_cents between 0 and 1000000000000), budget_cents integer check(budget_cents between 0 and 1000000000000), profit_cents integer check(profit_cents between -1000000000000 and 1000000000000), stage_id text, revision integer not null default 1 check(revision > 0), archived integer not null default 0 check(archived in (0, 1)), created_at integer not null, updated_at integer not null) strict, without rowid`,
  `create index leads_page on leads(archived, created_at)`,
  `create index leads_client on leads(client_id)`,
  `create table lead_followups(lead_id text primary key references leads(id) on delete cascade, due text, note text not null, status text not null default 'open' check(status in ('open', 'done')), revision integer not null default 1 check(revision > 0), updated_at integer not null) strict, without rowid`,
  `create index lead_followups_due on lead_followups(status, due)`,
  `create table lead_assignments(lead_id text primary key references leads(id) on delete cascade, person text, revision integer not null default 1 check(revision > 0), updated_at integer not null) strict, without rowid`,
  // One opportunity makes one job. It keeps the opportunity as it was, and it does not let it be deleted.
  `create table lead_jobs(lead_id text primary key references leads(id), job_id text not null unique references jobs(id), lead_revision integer not null check(lead_revision > 0), client_id text not null, snapshot text not null, result text not null, person_name text not null, created_at integer not null) strict, without rowid`,
  `create trigger lead_jobs_fixed before update on lead_jobs begin select raise(abort, 'CHECK constraint failed: history is not changed'); end`,
  `create trigger jobs_from_lead before update of client_id on jobs when new.client_id <> old.client_id and exists(select 1 from lead_jobs where job_id = old.id) begin select raise(abort, 'CHECK constraint failed: a job made from an opportunity keeps its client'); end`,
];

/** Version 1 is the first. */
export const MIGRATIONS: readonly (readonly string[])[] = [axis, team, leads];
