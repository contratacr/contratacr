// The tables of one business (docs/infra/negocio-en-objetos.md). A version that was published is never changed: what is missing goes in a new one, at the end,
// and a new one only adds. `strict`: SQLite refuses a text where a number goes. Money is whole cents. Hours are milliseconds; days are "2026-12-28".
const axis = [
  `create table meta(key text primary key, value text not null) strict, without rowid`,
  // The key of each change that was made, with its answer: the same change again answers the same and does nothing.
  `create table receipts(person text not null, id text not null, command text not null, hash text not null, args text not null, result text not null, at integer not null, primary key(person, id)) strict, without rowid`,
  // What happened, in order. Never changed. One change can touch several things: its key is the id in each. The names are of the stages, as they were called then.
  `create table events(n integer primary key autoincrement, id text not null, at integer not null, person text not null, person_name text not null, action text not null, entity text not null, entity_id text not null, before text, after text, names text, unique(entity, entity_id, id)) strict`,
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

  ...["events", "receipts", "activity"].map((t) => `create trigger ${t}_fixed before update on ${t} begin select raise(abort, 'CHECK constraint failed: history is not changed'); end`),

  // The file is in R2; here is whose it is.
  `create table files(id text primary key, entity text not null, entity_id text not null, purpose text not null default 'file', name text not null, mime text not null, size integer not null check(size > 0), sha256 text not null check(length(sha256) = 64), object_key text not null unique, created_at integer not null, deleted_at integer) strict, without rowid`,
  `create index files_entity on files(entity, entity_id)`,
  // The same thing in another system. One of theirs is one of ours.
  `create table external_refs(system text not null, kind text not null, external_id text not null, entity text not null, entity_id text not null, data text not null default '{}', at integer not null, primary key(system, kind, external_id)) strict, without rowid`,
  `create index external_refs_entity on external_refs(entity, entity_id)`,
];

const team = [
  `create table members(id text primary key, person text not null unique, name text not null, email text not null, account_email text not null default '', role text not null check(role in ('admin', 'manager', 'member', 'read_only')), active integer not null default 1 check(active in (0, 1)), revision integer not null default 1 check(revision > 0), created_at integer not null, updated_at integer not null) strict, without rowid`,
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
  `create table lead_followups(kind text not null check(kind in ('manual', 'request')), lead_id text not null, due text, note text not null, status text not null default 'open' check(status in ('open', 'done')), revision integer not null default 1 check(revision > 0), updated_at integer not null, primary key(kind, lead_id)) strict, without rowid`,
  `create index lead_followups_due on lead_followups(status, due)`,
  `create table lead_assignments(kind text not null check(kind in ('manual', 'request')), lead_id text not null, person text, revision integer not null default 1 check(revision > 0), updated_at integer not null, primary key(kind, lead_id)) strict, without rowid`,
  // One opportunity makes one job. It keeps the opportunity as it was, and it does not let it be deleted.
  `create table lead_jobs(lead_id text primary key references leads(id), job_id text not null unique references jobs(id), action_id text not null unique, lead_revision integer not null check(lead_revision > 0), client_id text not null, snapshot text not null, result text not null, person_name text not null, created_at integer not null) strict, without rowid`,
  `create trigger lead_jobs_fixed before update on lead_jobs begin select raise(abort, 'CHECK constraint failed: history is not changed'); end`,
  `create trigger jobs_from_lead before update of client_id on jobs when new.client_id <> old.client_id and exists(select 1 from lead_jobs where job_id = old.id) begin select raise(abort, 'CHECK constraint failed: a job made from an opportunity keeps its client'); end`,
];

const STATUS = "check(status in ('requested', 'proposed', 'confirmed', 'declined', 'cancelled', 'completed'))", QUARTERS = (name: string) => `${name} between 15 and 480 and ${name} % 15 = 0`;
const LEAD = "kind text not null check(kind in ('manual', 'request')), lead_id text not null";
const appointments = [
  // Whoever asked for the job from the site, and its hours as numbers: two jobs are compared by them. A text that is not an hour has none.
  `alter table jobs add column booking_person text`,
  `alter table jobs add column starts_at integer`,
  `alter table jobs add column ends_at integer`,
  `create index jobs_time on jobs(starts_at)`,
  // The hours that the business opens one by one. The ones of every week are of the public profile (\`Hours\` in session.ts), and are never written here.
  `create table openings(starts text primary key, ends text not null, starts_at integer not null, ends_at integer not null check(ends_at > starts_at)) strict, without rowid`,
  `create table booking_settings(one integer primary key check(one = 1), enabled integer not null check(enabled in (0, 1)), revision integer not null check(revision > 0), updated_at integer not null) strict`,
  `create table visit_settings(one integer primary key check(one = 1), revision integer not null check(revision > 0), buffer_minutes integer not null, notice_minutes integer not null, questions text not null) strict`,

  // What somebody asks this business from ContrataCR. \`client\` is their account.
  `create table requests(position integer primary key autoincrement, id text not null unique, client text not null, client_name text not null, professional_id text not null, professional_name text not null, professional_slug text, service text not null, duration integer not null check(${QUARTERS("duration")}), location_kind text not null check(location_kind in ('agree', 'provider', 'customer', 'online')), location_text text not null, note text not null, preference text not null, requested_start integer, preferred_day text, proposed_start integer, proposed_duration integer check(${QUARTERS("proposed_duration")}), status text not null default 'requested' ${STATUS}, revision integer not null default 0 check(revision >= 0), job_id text unique references jobs(id), created_at integer not null, updated_at integer not null, check((proposed_start is null) = (proposed_duration is null))) strict`,
  `create index requests_client on requests(client, position)`,
  `create index requests_status on requests(status, position)`,
  `create table request_events(position integer primary key autoincrement, request_id text not null references requests(id) on delete cascade, person text not null, side text not null check(side in ('provider', 'client')), action text not null, note text not null default '', starts_at integer, ends_at integer, status text not null ${STATUS}, at integer not null) strict`,
  `create index request_events_request on request_events(request_id, position)`,
  // Another hour for one that was agreed. One waits at a time.
  `create table reschedules(position integer primary key autoincrement, id text not null unique, request_id text not null references requests(id) on delete cascade, from_start integer not null, from_end integer not null check(from_end > from_start), starts_at integer not null, duration integer not null check(${QUARTERS("duration")}), note text not null, request_revision integer not null, status text not null default 'proposed' check(status in ('proposed', 'accepted', 'declined', 'withdrawn')), revision integer not null default 1 check(revision > 0), created_at integer not null, updated_at integer not null) strict`,
  `create index reschedules_request on reschedules(request_id, position)`,
  `create unique index reschedules_waiting on reschedules(request_id) where status = 'proposed'`,
  // What the business wants to know before it goes, as it was when they asked, and what they answered.
  `create table preparations(request_id text primary key references requests(id) on delete cascade, questions text not null, policy_revision integer not null, revision integer not null default 0, answers text not null default '[]', updated_at integer not null) strict, without rowid`,
  `create table preparation_events(request_id text not null references requests(id) on delete cascade, revision integer not null, answers text not null, at integer not null, primary key(request_id, revision)) strict, without rowid`,
  ...["request_events", "preparation_events"].map((t) => `create trigger ${t}_fixed before update on ${t} begin select raise(abort, 'CHECK constraint failed: history is not changed'); end`),

  // The commercial side of a request, which its client does not see: its stage (null: it follows by itself) and whether it was put away.
  `create table request_stages(request_id text primary key references requests(id) on delete cascade, stage_id text, revision integer not null check(revision > 0), updated_at integer not null) strict, without rowid`,
  `create table request_shelf(request_id text primary key references requests(id) on delete cascade, archived integer not null check(archived in (0, 1)), revision integer not null check(revision > 0), updated_at integer not null) strict, without rowid`,
  // The stages, once the business changes them. The six of the site have no name of their own here.
  `create table stages(id text primary key, name text, position integer not null, hidden integer not null default 0 check(hidden in (0, 1)), retired integer not null default 0 check(retired in (0, 1)), reassign_to text references stages(id) deferrable initially deferred, check((hidden = 1) = (reassign_to is not null)), check(reassign_to is null or reassign_to <> id)) strict, without rowid`,

  // What the business writes down for itself about one of the two. The client never sees it.
  `create table lead_notes(id text primary key, ${LEAD}, entry text not null check(entry in ('note', 'call')), outcome text check(outcome in ('good_discussion', 'no_answer', 'call_later', 'not_interested')), body text not null, revision integer not null default 1 check(revision > 0), removed integer not null default 0 check(removed in (0, 1)), created_at integer not null, updated_at integer not null, check((entry = 'call') = (outcome is not null)), check(entry = 'call' or body <> '')) strict, without rowid`,
  `create index lead_notes_lead on lead_notes(kind, lead_id, created_at)`,
  `create table lead_tags(${LEAD}, key text not null, tag text not null, primary key(kind, lead_id, key)) strict, without rowid`,
  `create table lead_tasks(id text primary key, ${LEAD}, title text not null, due text, done integer not null default 0 check(done in (0, 1)), revision integer not null default 1 check(revision > 0), created_at integer not null, updated_at integer not null) strict, without rowid`,
  `create index lead_tasks_lead on lead_tasks(kind, lead_id, created_at)`,
  // Where they come from. The six of the site have a row only once they change; \`name\` null: the one of the site.
  `create table channels(id text primary key, name text, archived integer not null default 0 check(archived in (0, 1)), revision integer not null check(revision > 0), created_at integer not null, updated_at integer not null) strict, without rowid`,
  `create table lead_origins(${LEAD}, channel_id text, revision integer not null check(revision > 0), updated_at integer not null, primary key(kind, lead_id)) strict, without rowid`,
];

const CENTS = (name: string) => `${name} between 0 and 10000000000`;
const work = [
  // What there is to do in a job, and when: tasks, the stages of the work, their plan, what waits for what, and the dates that matter. One revision for the plan of each job.
  `create table job_tasks(id text primary key, job_id text not null references jobs(id), title text not null, details text not null, due text, assignee text not null, status text not null default 'open' check(status in ('open', 'done')), archived integer not null default 0 check(archived in (0, 1)), revision integer not null default 1 check(revision > 0), created_at integer not null, updated_at integer not null) strict, without rowid`,
  `create index job_tasks_job on job_tasks(job_id, id)`,
  `create table job_plans(job_id text primary key references jobs(id), revision integer not null check(revision > 0), updated_at integer not null) strict, without rowid`,
  `create table job_phases(id text not null, job_id text not null references jobs(id), title text not null, position integer not null check(position between 0 and 999), archived integer not null default 0 check(archived in (0, 1)), primary key(job_id, id)) strict, without rowid`,
  `create table task_plans(task_id text primary key references job_tasks(id), job_id text not null, phase_id text, starts text, ends text, foreign key(job_id, phase_id) references job_phases(job_id, id), check((starts is null) = (ends is null)), check(starts is null or starts <= ends)) strict, without rowid`,
  `create index task_plans_job on task_plans(job_id)`,
  `create table task_waits(task_id text not null references job_tasks(id), before_id text not null references job_tasks(id), primary key(task_id, before_id), check(task_id <> before_id)) strict, without rowid`,
  `create table job_milestones(id text not null, job_id text not null references jobs(id), title text not null, day text not null, notes text not null, archived integer not null default 0 check(archived in (0, 1)), primary key(job_id, id)) strict, without rowid`,
  `create table work_calendar(one integer primary key check(one = 1), revision integer not null check(revision > 0), work_days text not null, exceptions text not null) strict`,

  // What the business buys. \`job_id\`: the job that it is a cost of, by the line \`line_id\`.
  `create table suppliers(id text primary key, name text not null, identification text not null, email text not null, phone text not null, archived integer not null default 0 check(archived in (0, 1))) strict, without rowid`,
  `create table expenses(id text primary key, supplier_id text not null references suppliers(id), supplier_name text not null, day text not null, due text check(due is null or due >= day), concept text not null, amount_cents integer not null check(amount_cents between 1 and 10000000000), job_id text references jobs(id), line_id text references job_costs(id), created_at integer not null, check((job_id is null) = (line_id is null))) strict, without rowid`,
  `create index expenses_job on expenses(job_id)`,
  // What a job cost: hours and expenses. A line is never changed: another one takes it back (\`reversal_id\`), and a corrected one says which one it replaces.
  `create table job_costs(position integer primary key autoincrement, id text not null unique, job_id text not null references jobs(id), kind text not null check(kind in ('time', 'time_void', 'expense', 'expense_unlink')), day text not null, minutes integer check(minutes between 1 and 1440), hourly_cents integer check(${CENTS("hourly_cents")}), amount_cents integer check(amount_cents >= 0), note text not null, expense_id text references expenses(id), supplier_name text, reversal_id text unique references job_costs(id), replaces_id text unique references job_costs(id), created_at integer not null, check((kind in ('time', 'time_void')) = (minutes is not null)), check((kind in ('expense', 'expense_unlink')) = (expense_id is not null)), check((kind in ('time', 'expense')) = (reversal_id is null))) strict`,
  `create index job_costs_job on job_costs(job_id, position)`,
  `create trigger job_costs_fixed before update on job_costs begin select raise(abort, 'CHECK constraint failed: history is not changed'); end`,
  `create trigger jobs_with_costs before update of client_id on jobs when new.client_id <> old.client_id and exists(select 1 from job_costs where job_id = old.id) begin select raise(abort, 'CHECK constraint failed: a job with costs keeps its client'); end`,

  // The hours. What each hour costs and is charged at is written with it: changing the activity later does not change it.
  `create table activities(id text primary key, name text not null, rate_cents integer not null check(${CENTS("rate_cents")}), cost_cents integer check(${CENTS("cost_cents")}), billable integer not null check(billable in (0, 1)), archived integer not null default 0 check(archived in (0, 1)), revision integer not null default 1 check(revision > 0)) strict, without rowid`,
  `create table time_entries(id text primary key, job_id text not null references jobs(id), activity_id text references activities(id), minutes integer not null check(minutes between 1 and 1440), day text not null, billable integer not null check(billable in (0, 1)), rate_cents integer, cost_cents integer, note text not null, line_id text not null unique references job_costs(id), person text not null, person_name text not null, revision integer not null default 1 check(revision > 0), created_at integer not null) strict, without rowid`,
  `create index time_entries_day on time_entries(day)`,
  // One open for each person, wherever it is.
  `create table timers(id text primary key, person text not null, person_name text not null, job_id text not null references jobs(id), activity_id text references activities(id), billable integer not null check(billable in (0, 1)), note text not null, status text not null check(status in ('running', 'stopped', 'saved', 'discarded')), started_at integer not null, stopped_at integer, entry_id text references time_entries(id), revision integer not null default 1 check(revision > 0), check((status = 'running') = (stopped_at is null)), check((status = 'saved') = (entry_id is not null))) strict, without rowid`,
  `create unique index timers_open on timers(person) where status in ('running', 'stopped')`,

  // What a file of a job has besides the rest: it is there once its bytes are (\`ready\`), and once shared it stays as it was shared.
  `create table job_files(file_id text primary key references files(id), source_name text not null, raw_sha256 text not null check(length(raw_sha256) = 64), ready integer not null default 0 check(ready in (0, 1)), client text, client_name text, service text, shared_at integer, check(shared_at is null or ready = 1)) strict, without rowid`,

  // The link that a business gives its client to follow a job. The ones from before are kept in \`old_links\`: they open nothing, and nobody goes to look for them elsewhere.
  `create table tracking(job_id text primary key references jobs(id), token text not null unique check(length(token) = 43), status text not null, description text not null, promised text, show_balance integer not null check(show_balance in (0, 1)), revoked_at integer, created_at integer not null, updated_at integer not null) strict, without rowid`,
  `create table old_links(token text primary key, job_id text not null references jobs(id)) strict, without rowid`,
  `create table tracking_events(n integer primary key autoincrement, job_id text not null references tracking(job_id), status text not null, note text not null, at integer not null) strict`,
  `create index tracking_events_job on tracking_events(job_id, n)`,
  `create table preferences(one integer primary key check(one = 1), simple_mode integer not null check(simple_mode in (0, 1)), templates text not null, statuses text, updated_at integer not null) strict`,
];

const TOTAL = (name: string) => `${name} integer not null check(${name} between 0 and 9000000000000)`;
const quotes = [
  // Who sells, as the documents say it.
  `create table issuer(one integer primary key check(one = 1), revision integer not null check(revision > 0), name text not null, id_type text not null check(id_type in ('', 'individual', 'company', 'dimex', 'nite', 'foreign')), identification text not null, email text not null, phone text not null, address text not null, activity text not null, updated_at integer not null) strict`,
  // A quote while it is written. \`client\` is the client as it was then; \`source\`, the opportunity or the job that it is for, which does not change. \`recipient\`: the account
  // that it was given to, for good, and the request that proves it.
  `create table quotes(id text primary key, client_id text not null references clients(id), client text not null, source_kind text check(source_kind in ('manual', 'work')), source_id text, source text, issuer text not null, title text not null, notes text not null, currency text not null check(currency in ('CRC', 'USD')), valid_until text, lines text not null, ${["subtotal_cents", "discount_cents", "tax_cents", "total_cents"].map(TOTAL).join(", ")}, revision integer not null check(revision > 0), archived integer not null default 0 check(archived in (0, 1)), recipient text, recipient_client text, recipient_request text, created_at integer not null, updated_at integer not null) strict, without rowid`,
  `create index quotes_page on quotes(archived, created_at)`,
  `create index quotes_source on quotes(source_kind, source_id)`,
  // What was shared, word by word. It is never rewritten: a correction is another version, and at most one of each quote was accepted.
  `create table quote_versions(id text primary key, quote_id text not null references quotes(id), version integer not null check(version > 0), quote_revision integer not null, client_id text not null, content text not null, hash text not null check(length(hash) = 64), code text unique, email text, revision integer not null default 1 check(revision > 0), status text not null check(status in ('awaiting_claim', 'shared', 'changes_requested', 'accepted', 'declined', 'withdrawn', 'superseded')), recipient text, created_at integer not null, unique(quote_id, version), check(recipient is not null or status not in ('shared', 'changes_requested', 'accepted', 'declined'))) strict, without rowid`,
  `create index quote_versions_recipient on quote_versions(recipient, created_at)`,
  `create unique index quote_versions_accepted on quote_versions(quote_id) where status = 'accepted'`,
  `create trigger quote_versions_fixed before update of quote_id, version, quote_revision, client_id, content, hash, code, created_at on quote_versions when new.content <> old.content or new.hash <> old.hash or new.quote_id <> old.quote_id or new.version <> old.version or new.quote_revision <> old.quote_revision or new.client_id <> old.client_id or new.code is not old.code or new.created_at <> old.created_at begin select raise(abort, 'CHECK constraint failed: what was shared is not changed'); end`,
  // Whoever answers by the link has no account: \`person\` is an id made for that answer, of nobody.
  `create table quote_events(version_id text not null references quote_versions(id), revision integer not null, id text not null, action text not null, side text not null check(side in ('owner', 'client')), person text not null, note text not null, at integer not null, primary key(version_id, revision)) strict, without rowid`,
  `create trigger quote_events_fixed before update on quote_events begin select raise(abort, 'CHECK constraint failed: history is not changed'); end`,
  // What was answered without an account: by the link, with the name that was written, or written down by the business.
  `create table quote_answers(id text primary key, version_id text not null references quote_versions(id), answer text not null check(answer in ('accepted', 'declined')), source text not null check(source in ('link', 'business')), method text check(method in ('whatsapp', 'phone', 'in_person', 'other')), name text, at integer not null, undone_at integer, check(answer <> 'accepted' or source <> 'link' or name is not null)) strict, without rowid`,
  `create unique index quote_answers_one on quote_answers(version_id) where undone_at is null`,
  // One accepted version is the agreement of one job. \`recorded\`: how the business knows, when nobody answered here.
  `create table quote_jobs(job_id text primary key references jobs(id), version_id text not null unique references quote_versions(id), quote_id text not null, client_id text not null, title text not null, currency text not null, ${TOTAL("total_cents")}, accepted_id text not null, accepted_person text not null, accepted_at integer not null, job text not null, recorded text, created_at integer not null) strict, without rowid`,
  `create trigger quote_jobs_fixed before update on quote_jobs begin select raise(abort, 'CHECK constraint failed: what was agreed is not changed'); end`,
  `create trigger jobs_with_quote before update of client_id, booking_person on jobs when (new.client_id <> old.client_id or new.booking_person is not old.booking_person) and exists(select 1 from quote_jobs where job_id = old.id) begin select raise(abort, 'CHECK constraint failed: the job of an accepted quote keeps its client'); end`,
];

const METHOD = "('cash', 'card', 'transfer', 'sinpe', 'other')";
const money = [
  // What was agreed for a job by hand, and what came in, in order. A line is never changed: another one takes a payment back (\`reversal_id\`), and what is agreed now is the last
  // that was written. A payment without a job is of a charge that has none.
  `create table entries(position integer primary key autoincrement, id text not null unique, client_id text not null references clients(id), job_id text references jobs(id), kind text not null check(kind in ('agreement', 'payment', 'payment_void')), amount_cents integer not null check(${CENTS("amount_cents")}), note text not null, reversal_id text unique references entries(id), person text not null, created_at integer not null, check((kind = 'payment_void') = (reversal_id is not null)), check(job_id is not null or kind = 'payment'), check(kind = 'agreement' or amount_cents > 0)) strict`,
  `create index entries_job on entries(job_id, position)`,
  `create index entries_client on entries(client_id, position)`,
  `create trigger entries_fit before insert on entries when new.kind = 'payment_void' and not exists(select 1 from entries where id = new.reversal_id and kind = 'payment' and job_id is new.job_id and client_id = new.client_id and amount_cents = new.amount_cents) begin select raise(abort, 'CHECK constraint failed: it takes back another thing'); end`,
  `create trigger jobs_with_money before update of client_id on jobs when new.client_id <> old.client_id and exists(select 1 from entries where job_id = old.id) begin select raise(abort, 'CHECK constraint failed: a job with money keeps its client'); end`,
  // When and how a payment came in, once it is said (revision 0), and each correction after it with its reason. The last one counts.
  `create table payment_details(id text not null unique, payment_id text not null references entries(id), revision integer not null check(revision >= 0), received text not null check(received >= '1900-01-01'), method text not null check(method in ${METHOD}), reference text not null, reason text, person text not null, at integer not null, primary key(payment_id, revision), check((revision = 0) = (reason is null))) strict, without rowid`,
  // The receipt of a payment, with the names as they were when it was made. The amount, the hour and the note are the ones of the payment.
  `create table payment_receipts(payment_id text primary key references entries(id), client_name text not null, job_title text not null, receiver text not null, issuer text not null, created_at integer not null) strict, without rowid`,

  // What the business asks to be paid. \`lines\`: as it came from the job; \`detail\`: the lines that the business wrote instead, and then \`source_cents\` is the amount of the first
  // ones. \`mark\`: how the job was then. \`paid_revision\` and \`shelf_revision\`: what was applied to it, and whether it was put away.
  `create table charges(id text primary key, client_id text not null references clients(id), kind text not null check(kind in ('work', 'direct')), source_id text not null, job_id text references jobs(id), title text not null, notes text not null, receiver text not null, preparation text, basis text not null check(basis in ('agreement', 'manual')), lines text not null, detail text, source_cents integer check(${CENTS("source_cents")}), source_tax_cents integer, total_cents integer not null check(${CENTS("total_cents")}), tax_cents integer, agreed_cents integer, paid_cents integer, balance_cents integer, mark text not null, revision integer not null check(revision > 0), paid_revision integer not null default 0, archived integer not null default 0 check(archived in (0, 1)), shelf_revision integer not null default 0, created_at integer not null, updated_at integer not null, unique(kind, source_id), check(kind <> 'work' or job_id is not null), check((detail is null) = (source_cents is null))) strict, without rowid`,
  `create index charges_page on charges(archived, created_at)`,
  `create index charges_client on charges(client_id)`,
  // Which payment covers which charge. A payment that was taken back covers nothing.
  `create table allocations(id text primary key, charge_id text not null references charges(id), payment_id text not null references entries(id), amount_cents integer not null check(amount_cents between 1 and 10000000000), created_at integer not null, voided_at integer, void_reason text, check((voided_at is null) = (void_reason is null))) strict, without rowid`,
  `create index allocations_charge on allocations(charge_id, created_at)`,
  `create index allocations_payment on allocations(payment_id)`,
  `create view covered as select a.* from allocations a where a.voided_at is null and not exists(select 1 from entries e where e.reversal_id = a.payment_id)`,
  `create trigger allocations_fit after insert on allocations begin
     select raise(abort, 'CHECK constraint failed: allocation over the payment') where (select sum(amount_cents) from allocations where payment_id = new.payment_id and voided_at is null) > (select amount_cents from entries where id = new.payment_id and kind = 'payment') or exists(select 1 from entries where reversal_id = new.payment_id) or not exists(select 1 from entries where id = new.payment_id and kind = 'payment');
     select raise(abort, 'CHECK constraint failed: allocation over the charge') where (select sum(amount_cents) from covered where charge_id = new.charge_id) > (select total_cents from charges where id = new.charge_id) or not exists(select 1 from charges c join entries e on e.id = new.payment_id where c.id = new.charge_id and c.client_id = e.client_id and c.job_id is e.job_id);
   end`,
  `create trigger allocations_fixed before update on allocations when old.voided_at is not null or new.id <> old.id or new.charge_id <> old.charge_id or new.payment_id <> old.payment_id or new.amount_cents <> old.amount_cents or new.created_at <> old.created_at begin select raise(abort, 'CHECK constraint failed: a written amount is not changed'); end`,
  `create trigger charges_covered before update of total_cents, client_id, job_id on charges when new.client_id <> old.client_id or new.job_id is not old.job_id or new.total_cents < (select coalesce(sum(amount_cents), 0) from covered where charge_id = old.id) begin select raise(abort, 'CHECK constraint failed: a charge under what was paid of it'); end`,
  ...["entries", "payment_details", "payment_receipts"].map((t) => `create trigger ${t}_fixed before update on ${t} begin select raise(abort, 'CHECK constraint failed: history is not changed'); end`),
  // What a new charge starts with.
  `create table charge_settings(one integer primary key check(one = 1), revision integer not null check(revision > 0), sale_condition text not null, credit_days integer not null, payment_method text not null, date_mode text not null, notes text not null, updated_at integer not null) strict`,
];

const notes = [
  // What a business writes down about a job, for itself. The history of each one is in `events`.
  `create table job_notes(id text primary key, job_id text not null references jobs(id), kind text not null check(kind in ('note', 'call')), body text, occurred_at integer not null, minutes integer check(minutes between 0 and 1440), direction text check(direction in ('inbound', 'outbound')), contact text, pinned integer not null default 0 check(pinned in (0, 1)), archived_at integer, revision integer not null default 1 check(revision > 0), created_at integer not null, updated_at integer not null,
    check(kind = 'call' or (body is not null and minutes is null and direction is null and contact is null)), check(kind = 'note' or (minutes is not null and direction is not null)), check(pinned = 0 or archived_at is null)) strict, without rowid`,
  `create index job_notes_job on job_notes(job_id, occurred_at)`,
  // What was sent to a client from here. \`job_id\` is only what the screen said: the job may not be there any more.
  `create table contacts(id text primary key, client_id text not null references clients(id), job_id text, kind text not null check(kind in ('whatsapp', 'review_request')), template text not null, body text not null, person text not null, created_at integer not null) strict, without rowid`,
  `create index contacts_client on contacts(client_id, created_at)`,
];

const details = [
  // What a business writes down about a job, for itself. The types of the start are rows from the first day; theirs has no name: each language says it.
  `create table job_types(id text primary key, system_key text unique, name text, position integer not null, archived integer not null default 0 check(archived in (0, 1)), check(name is not null or system_key is not null)) strict, without rowid`,
  `insert into job_types(id, system_key, position) select lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-8' || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6))), value, key + 1
     from json_each('["remodel","new_construction","addition","maintenance","repair","design","commercial"]')`,
  `create table job_tags(id text primary key, name text not null) strict, without rowid`,
  `create table job_details(job_id text primary key references jobs(id), color text, type_id text references job_types(id), code text, budget_cents integer check(budget_cents between 0 and 10000000000000), address text, billing_address text, shipping_address text, vat_code text, revision integer not null check(revision > 0), updated_at integer not null) strict, without rowid`,
  `create unique index job_details_code on job_details(upper(code))`,
  `create table job_tag_links(job_id text not null references job_details(job_id), tag_id text not null references job_tags(id), position integer not null, primary key(job_id, position), unique(job_id, tag_id)) strict, without rowid`,
  `create index job_tag_links_tag on job_tag_links(tag_id)`,
  // The list of jobs: the words of the business for where each one is, when it was last seen and what is on top.
  `create table job_statuses(id text primary key, name text not null, color text not null, position integer not null, created_at integer not null) strict, without rowid`,
  `create table job_hub(job_id text primary key references jobs(id), viewed_at integer, pinned integer not null default 0 check(pinned in (0, 1)), status_id text references job_statuses(id)) strict, without rowid`,
];

const shown = [
  // What each person that works here was told, once each: `source_key` says about what. `draft`: they also want it by e-mail, which is not sent yet.
  `create table notices(id text primary key, person text not null, event text not null, source_key text not null, title text not null check(title <> ''), body text not null, link text not null, draft integer not null default 0 check(draft in (0, 1)), created_at integer not null, read_at integer, unique(person, event, source_key)) strict, without rowid`,
  `create index notices_page on notices(person, created_at)`,
  // Of what each one wants to hear, and how.
  `create table notice_settings(person text primary key, prefs text not null, due_soon_days integer not null check(due_soon_days between 0 and 14), overdue_grace_days integer not null check(overdue_grace_days between 0 and 30), revision integer not null check(revision > 0), updated_at integer not null) strict, without rowid`,
  `create table notice_channels(person text primary key, whatsapp text not null, revision integer not null check(revision > 0), updated_at integer not null) strict, without rowid`,
  `create table notice_extras(person text primary key, digest text not null, push text not null, revision integer not null check(revision > 0), updated_at integer not null) strict, without rowid`,

  // Which charges the client of a job sees in their account, since when, and what happened with each.
  `create table charge_deliveries(charge_id text primary key references charges(id), status text not null check(status in ('sent', 'recalled')), sent_at integer not null, viewed_at integer, revision integer not null default 1 check(revision > 0), updated_at integer not null) strict, without rowid`,
  `create table charge_delivery_events(n integer primary key autoincrement, id text not null unique, charge_id text not null references charges(id), action text not null check(action in ('send', 'resend', 'recall', 'view', 'email_sandbox_sent', 'email_failed')), at integer not null, provider_ref text) strict`,
  `create index charge_delivery_events_charge on charge_delivery_events(charge_id, at)`,
  `create trigger charge_delivery_events_fixed before update on charge_delivery_events begin select raise(abort, 'CHECK constraint failed: history is not changed'); end`,
  // Which parts of a job its client sees. Without a row, the first three.
  `create table job_views(job_id text primary key references jobs(id), ${["updates", "daily_logs", "files", "allowances", "selections", "schedule", "punchlist", "contracts", "mood_boards", "finances", "payment_plan"].map((n) => `${n} integer not null check(${n} in (0, 1))`).join(", ")}, welcome text, revision integer not null default 1 check(revision > 0), created_at integer not null, updated_at integer not null) strict, without rowid`,
];

/** What a business keeps of its clients besides who they are: tags, fields of its own, other phones and e-mails, lists that were brought and two that were the same. */
const contactbook = [
  `create table client_tags(client_id text not null references clients(id), key text not null, tag text not null check(length(tag) between 1 and 40), primary key(client_id, key)) strict, without rowid`,
  `create index client_tags_key on client_tags(key)`,
  `create table client_merges(merged_id text primary key references clients(id), kept_id text not null references clients(id) check(kept_id <> merged_id), id text not null unique, merged_name text not null, at integer not null) strict, without rowid`,
  `create table client_imports(id text primary key, file_name text not null, format text not null check(format in ('csv', 'vcard')), total integer not null, created integer not null, skipped integer not null, created_ids text not null, at integer not null) strict, without rowid`,
  `create table client_fields(id text primary key, label text not null check(length(label) between 1 and 60), kind text not null check(kind in ('text', 'number', 'date', 'select')), options text not null, position integer not null, archived integer not null default 0 check(archived in (0, 1)), created_at integer not null, updated_at integer not null) strict, without rowid`,
  `create table client_field_values(client_id text not null references clients(id), field_id text not null references client_fields(id), value text not null check(length(value) between 1 and 500), primary key(client_id, field_id)) strict, without rowid`,
  `create index client_field_values_field on client_field_values(field_id, value)`,
  `create table client_channels(client_id text not null references clients(id), id text not null, kind text not null check(kind in ('phone', 'email')), value text not null, value_key text not null, label text not null default '', position integer not null, primary key(client_id, id), unique(client_id, kind, value_key)) strict, without rowid`,
  `create table client_extras(client_id text primary key references clients(id), revision integer not null check(revision > 0), updated_at integer not null) strict, without rowid`,
];

/** What is said of an expense besides what it is: its number, its tax, who pays it, its receipt and what was paid of it. */
const spending = [
  `create table expense_details(expense_id text primary key references expenses(id), ref text not null unique, taxable integer not null default 0 check(taxable in (0, 1)), revision integer not null default 1 check(revision > 0), billable integer not null default 0 check(billable in (0, 1)), payment_method text, vat_rate_bps integer, category text) strict, without rowid`,
  `insert into expense_details(expense_id, ref) select id, printf('GA-%05d', row_number() over(order by created_at, id)) from expenses`,
  `insert into meta(key, value) select 'expense_refs', cast(count(*) as text) from expenses having count(*) > 0`,
  `create table expense_payments(id text primary key, expense_id text not null references expenses(id), kind text not null check(kind in ('payment', 'reverse')), payment_id text unique references expense_payments(id), amount_cents integer not null check(amount_cents between 1 and 10000000000), day text not null, method text not null check(method in ('cash', 'transfer', 'card', 'other')), reference text not null, note text not null, created_at integer not null, check((kind = 'reverse') = (payment_id is not null))) strict, without rowid`,
  `create index expense_payments_expense on expense_payments(expense_id, id)`,
  `create table expense_receipts(id text primary key, expense_id text not null references expenses(id), object_key text not null, name text not null, mime text not null check(mime in ('image/jpeg', 'application/pdf')), size integer not null check(size > 0), sha256 text not null check(length(sha256) = 64), archived integer not null default 0 check(archived in (0, 1)), created_at integer not null) strict, without rowid`,
  `create unique index expense_receipts_one on expense_receipts(expense_id) where archived = 0`,
];

/** What a business and whoever asked for a job write to each other. The files of a message are in `files`, with its same id. */
const talks = [
  `create table messages(n integer primary key autoincrement, id text not null unique, request_id text not null references requests(id) on delete cascade, job_id text not null references jobs(id), side text not null check(side in ('pro', 'client')), person text not null, name text not null, body text not null check(length(body) between 1 and 2000), created_at integer not null) strict`,
  `create index messages_request on messages(request_id, n)`,
  `create trigger messages_fixed before update on messages begin select raise(abort, 'CHECK constraint failed: what was written is not changed'); end`,
  // Until when each side has read.
  `create table message_reads(request_id text not null references requests(id) on delete cascade, side text not null check(side in ('pro', 'client')), read_at integer not null, primary key(request_id, side)) strict, without rowid`,
];

/** Where each file of a job is: its folder, the name that it is shown with, and whether it is in the trash. One without a row is where it was put, as it came. */
const folders = [
  `create table job_folders(id text primary key, job_id text not null references jobs(id), parent_id text references job_folders(id), name text not null check(length(name) between 1 and 80), trashed_at integer, client_visible integer not null default 0 check(client_visible in (0, 1)), revision integer not null default 1 check(revision > 0), created_at integer not null, check(parent_id is null or parent_id <> id)) strict, without rowid`,
  `create index job_folders_job on job_folders(job_id)`,
  `create index job_folders_parent on job_folders(parent_id)`,
  `create table job_file_places(file_id text primary key references files(id), folder_id text references job_folders(id), display_name text, favorite integer not null default 0 check(favorite in (0, 1)), trashed_at integer, revision integer not null default 1 check(revision > 0), updated_at integer not null) strict, without rowid`,
  `create index job_file_places_folder on job_file_places(folder_id)`,
];

/** What a business hands over when it finishes a job: the draft, its photos, and each version as it was given. */
const handovers = [
  `create table handover_drafts(job_id text primary key references jobs(id), content text not null, note text not null, revision integer not null default 0 check(revision >= 0), updated_at integer not null) strict, without rowid`,
  `create table handover_photos(file_id text primary key references files(id), ready integer not null default 0 check(ready in (0, 1))) strict, without rowid`,
  `create table handovers(job_id text not null references jobs(id), version integer not null check(version > 0), client text not null, content text not null, service text not null, completed_at text not null, published_at integer not null, acknowledged_at integer, primary key(job_id, version)) strict, without rowid`,
  `create index handovers_client on handovers(client)`,
  `create trigger handovers_fixed before update on handovers when old.acknowledged_at is not null or new.job_id <> old.job_id or new.version <> old.version or new.client <> old.client or new.content <> old.content or new.service <> old.service or new.completed_at <> old.completed_at or new.published_at <> old.published_at begin select raise(abort, 'CHECK constraint failed: what was given is not changed'); end`,
];

/** The account of a customer in a job: the codes that the business gives, by their hash, and who asked to join the job of a quote that they accepted. A request says whether it was asked
 *  from the site (`booking`) or is the place of an account that was invited (`project_invite`). */
const invited = [
  `alter table requests add column origin text not null default 'booking' check(origin in ('booking', 'project_invite'))`,
  `create table job_invites(id text primary key, job_id text not null references jobs(id), code_hash text not null unique check(length(code_hash) = 64), created_at integer not null, expires_at integer not null check(expires_at > created_at), revoked_at integer, accepted_by text, accepted_at integer, request_id text, check((accepted_by is null) = (accepted_at is null)), check(accepted_at is null or revoked_at is null)) strict`,
  `create index job_invites_job on job_invites(job_id, created_at)`,
  `create trigger job_invites_fixed before update on job_invites when new.code_hash <> old.code_hash or new.job_id <> old.job_id or new.expires_at <> old.expires_at or new.created_at <> old.created_at or (old.accepted_at is not null and (new.accepted_at is not old.accepted_at or new.accepted_by is not old.accepted_by)) or (old.revoked_at is not null and new.revoked_at is not old.revoked_at) begin select raise(abort, 'CHECK constraint failed: a code is not changed'); end`,
  `create table link_consents(version_id text primary key references quote_versions(id), client text not null, client_name text not null default '', at integer not null, request_id text) strict, without rowid`,
];

/** The installment plan of a job: each revision as it was written, what its client accepted, its history, the reminders that were written down, what each client was told, and which
 *  charge is of which installment (`source_key`: plan, revision and number). `base_entry`: the last line of money when the plan started; what comes after it covers it. `base_position` is the
 *  place of that line in the database, only of a plan that came from there, to say it again on the way back. */
const installments = [
  `create table plans(id text primary key, job_id text not null references jobs(id), status text not null default 'active' check(status in ('active', 'cancelled')), revision integer not null check(revision between 1 and 100000), base_paid_cents integer not null, base_entry text, base_position integer, created_at integer not null, updated_at integer not null, cancelled_at integer, cancel_reason text check(cancel_reason is null or length(cancel_reason) between 1 and 500), check((status = 'cancelled') = (cancelled_at is not null))) strict, without rowid`,
  `create unique index plans_one_active on plans(job_id) where status = 'active'`,
  `create index plans_job on plans(job_id, created_at)`,
  `create table plan_revisions(plan_id text not null references plans(id), revision integer not null check(revision between 1 and 100000), total_cents integer not null check(total_cents between 100 and 10000000000), down_payment_cents integer not null check(down_payment_cents >= 0 and down_payment_cents < total_cents), frequency text not null check(frequency in ('weekly', 'biweekly', 'monthly', 'custom')), fee_cents integer not null check(fee_cents between 0 and 1000000000), late_fee_cents integer not null check(late_fee_cents between 0 and 1000000000), terms text not null check(length(terms) <= 1000), content_hash text not null check(length(content_hash) = 64), action_id text not null, created_at integer not null, primary key(plan_id, revision)) strict, without rowid`,
  `create table plan_items(plan_id text not null, revision integer not null, seq integer not null check(seq between 0 and 60), kind text not null check(kind in ('down', 'installment')), amount_cents integer not null check(amount_cents between 1 and 10000000000), due text, milestone_id text, task_id text, primary key(plan_id, revision, seq), foreign key(plan_id, revision) references plan_revisions(plan_id, revision), check((kind = 'down') = (seq = 0)), check((due is not null) + (milestone_id is not null) + (task_id is not null) = 1)) strict, without rowid`,
  `create table plan_acceptances(plan_id text not null, revision integer not null, client text not null, request_id text not null, content_hash text not null check(length(content_hash) = 64), action_id text not null, accepted_at integer not null, primary key(plan_id, revision), foreign key(plan_id, revision) references plan_revisions(plan_id, revision)) strict, without rowid`,
  ...["plan_revisions", "plan_items", "plan_acceptances"].map((t) => `create trigger ${t}_fixed before update on ${t} begin select raise(abort, 'CHECK constraint failed: what was written is not changed'); end`),
  `create table plan_history(n integer primary key autoincrement, actor text not null, action_id text not null, plan_id text not null references plans(id), job_id text not null, action text not null check(action in ('create', 'edit', 'cancel', 'accept', 'invoice')), revision integer not null, at integer not null, unique(actor, action_id)) strict`,
  `create index plan_history_job on plan_history(job_id, n)`,
  `create table plan_reminders(n integer primary key autoincrement, id text not null unique, plan_id text not null references plans(id), revision integer not null, seq integer not null, job_id text not null references jobs(id), kind text not null check(kind in ('upcoming', 'late_light', 'late_moderate', 'late_severe')), channel text not null check(channel in ('app', 'email', 'sms')), status text not null check(status in ('recorded', 'queued', 'sandbox_sent', 'failed')), due text not null, pending_cents integer not null check(pending_cents > 0), days_overdue integer not null check(days_overdue >= 0), created_at integer not null, sent_at integer, provider_ref text, unique(plan_id, revision, seq, kind, channel)) strict`,
  `create table plan_client_notices(plan_id text not null references plans(id), revision integer not null, seq integer not null, due text not null, action text not null check(action in ('installment_due_soon', 'installment_overdue')), client text not null, request_id text not null, created_at integer not null, primary key(plan_id, revision, seq, due, action, client)) strict, without rowid`,
  `create table plan_charges(charge_id text primary key references charges(id), job_id text not null references jobs(id), source_key text not null, amount_cents integer not null check(amount_cents between 0 and 10000000000), description text not null) strict, without rowid`,
  `create index plan_charges_key on plan_charges(source_key)`,
];

/** The reminders of appointments that were given (pro_appointment_reminder_receipts): once for each request, hour and person. */
const reminded = [
  `create table reminders(request_id text not null references requests(id) on delete cascade, starts_at integer not null, ends_at integer not null, recipient text not null, at integer not null, notice_id text, invalidated_at integer not null default 0, reason text, primary key(request_id, starts_at, recipient), check(ends_at > starts_at)) strict, without rowid`,
];

/** What is written of a client for its documents (pro_client_fiscal_settings). */
const receivers = [
  `create table client_fiscal(client_id text primary key references clients(id), name text not null check(length(trim(name)) between 1 and 160), identification text not null check(length(identification) <= 40), email text not null check(length(email) <= 254), phone text not null check(length(phone) <= 30), address text not null check(length(address) <= 500), identification_type text not null check(identification_type in ('', 'individual', 'company', 'dimex', 'nite', 'foreign')), activity text not null check(length(activity) <= 12 and activity not glob '*[^0-9.]*'), province text not null check(length(province) <= 80), canton text not null check(length(canton) <= 80), district text not null check(length(district) <= 80), neighborhood text not null check(length(neighborhood) <= 100), revision integer not null default 1 check(revision > 0), updated_at integer not null) strict, without rowid`,
];

/** The budget of a job by codes, its markup and VAT, what its client is shown, and what came from what was agreed. A job with a budget keeps its client. */
const budgeted = [
  `create table budget_state(job_id text primary key references jobs(id), client_id text not null, revision integer not null check(revision > 0)) strict, without rowid`,
  `create table budget_codes(job_id text not null references budget_state(job_id), id text not null, kind text not null check(kind in ('group', 'item')), code text not null, title text not null, parent_id text, planned_cents integer check(planned_cents between 0 and 9000000000000), archived integer not null default 0 check(archived in (0, 1)), primary key(job_id, id), unique(job_id, code), foreign key(job_id, parent_id) references budget_codes(job_id, id)) strict, without rowid`,
  `create table budget_assignments(job_id text not null references budget_state(job_id), kind text not null check(kind in ('material', 'time', 'expense')), source_id text not null, code_id text, primary key(job_id, kind, source_id), foreign key(job_id, code_id) references budget_codes(job_id, id)) strict, without rowid`,
  `create table budget_actions(id text primary key, job_id text not null references budget_state(job_id), revision integer not null, input text not null, before text, result text not null, context text, at integer not null, unique(job_id, revision)) strict, without rowid`,
  `create table budget_settings(job_id text not null, code_id text not null, library_id text, markup_bp integer check(markup_bp between 0 and 100000), vat_code text, primary key(job_id, code_id), foreign key(job_id, code_id) references budget_codes(job_id, id)) strict, without rowid`,
  `create table budget_extra(job_id text primary key references budget_state(job_id), revision integer not null check(revision > 0)) strict, without rowid`,
  `create table budget_shares(job_id text not null references budget_state(job_id), id text primary key, snapshot text not null, shared_at integer not null, revoked_at integer, revoked_reason text check(revoked_reason in ('revoked', 'replaced'))) strict, without rowid`,
  `create unique index budget_shares_active on budget_shares(job_id) where revoked_at is null`,
  `create table budget_extra_actions(id text primary key, job_id text not null references budget_state(job_id), input text not null, result text not null, at integer not null) strict, without rowid`,
  `create table budget_syncs(job_id text not null references budget_state(job_id), source_kind text not null check(source_kind in ('estimate', 'change')), source_id text not null, action_id text not null, applied_at integer not null, created_codes integer not null, planned_cents integer not null, unallocated_cents integer not null default 0, codes text not null, primary key(job_id, source_kind, source_id)) strict, without rowid`,
  `create table budget_sync_actions(id text primary key, job_id text not null references budget_state(job_id), input text not null, result text not null, at integer not null) strict, without rowid`,
  ...["budget_actions", "budget_syncs", "budget_sync_actions", "budget_extra_actions"].map((t) => `create trigger ${t}_fixed before update on ${t} begin select raise(abort, 'CHECK constraint failed: history is not changed'); end`),
  `create trigger jobs_with_budget before update of client_id on jobs when new.client_id <> old.client_id and exists(select 1 from budget_state where job_id = old.id) begin select raise(abort, 'CHECK constraint failed: a job with a budget keeps its client'); end`,
];

/** What is put off until a day (pro_lead_snoozes), and the lists that were brought from a file with what came out of each row (pro_lead_imports). */
const inboxes = [
  `create table lead_snoozes(${LEAD}, until text not null, note text not null default '' check(length(note) <= 500), active integer not null check(active in (0, 1)), revision integer not null check(revision > 0), updated_at integer not null, primary key(kind, lead_id)) strict, without rowid`,
  `create table lead_imports(id text primary key, file_name text not null check(length(file_name) between 1 and 160), total_rows integer not null check(total_rows between 1 and 200), created_leads integer not null, created_clients integer not null, reused_clients integer not null, skipped_duplicates integer not null, revision integer not null default 1 check(revision > 0), undone_at integer, undo_action_id text, archived_on_undo integer, created_at integer not null, check((undone_at is null) = (undo_action_id is null) and (undone_at is null) = (archived_on_undo is null))) strict, without rowid`,
  `create index lead_imports_page on lead_imports(created_at, id)`,
  `create table lead_import_rows(import_id text not null references lead_imports(id), row_number integer not null check(row_number between 1 and 200), status text not null check(status in ('created', 'existing_client', 'duplicate')), lead_id text, client_id text not null, client_created integer not null default 0 check(client_created in (0, 1)), primary key(import_id, row_number), check((status = 'duplicate') = (lead_id is null)), check(client_created = 0 or status = 'created')) strict, without rowid`,
  `create index lead_import_rows_lead on lead_import_rows(lead_id) where lead_id is not null`,
];

/** What went for good from the trash of a job, once its days were over (pro_file_purge_receipts): how much, and the names of the first fifty. */
const purged = [
  `create table file_purges(id text primary key, job_id text not null, files integer not null, folders integer not null, kept integer not null, bytes integer not null, items text not null, at integer not null) strict, without rowid`,
  `create index file_purges_job on file_purges(job_id, at)`,
  `create trigger file_purges_fixed before update on file_purges begin select raise(abort, 'CHECK constraint failed: history is not changed'); end`,
];

/** What is said about a task, with what it said before each change, and the files of its job that go with it (pro_task_center_*). */
const discussed = [
  `create table task_comments(id text primary key, job_id text not null, task_id text not null references job_tasks(id), author text not null, author_name text not null, body text not null check(length(body) between 1 and 1000), mentions text not null, created_at integer not null, edited_at integer, deleted_at integer, deleted_by text, check((deleted_at is null) = (deleted_by is null))) strict, without rowid`,
  `create index task_comments_page on task_comments(task_id, created_at)`,
  `create trigger task_comments_fixed before update of id, job_id, task_id, author, author_name, mentions, created_at on task_comments begin select raise(abort, 'CHECK constraint failed: history is not changed'); end`,
  `create table task_comment_versions(comment_id text not null references task_comments(id), rev integer not null check(rev > 0), kind text not null check(kind in ('edit', 'delete')), body text not null, person text not null, at integer not null, primary key(comment_id, rev)) strict, without rowid`,
  `create trigger task_comment_versions_fixed before update on task_comment_versions begin select raise(abort, 'CHECK constraint failed: history is not changed'); end`,
  `create table task_files(task_id text not null references job_tasks(id), file_id text not null references files(id), job_id text not null, linked_by text not null, linked_by_name text not null, linked_at integer not null, unlinked_at integer, unlinked_by text, primary key(task_id, file_id), check((unlinked_at is null) = (unlinked_by is null))) strict, without rowid`,
  `create index task_files_file on task_files(file_id)`,
];

/** The versions of a file, called by the first one, and what is said about it by the business and by whoever was given it (pro_work_file_versions, _comments). */
const versioned = [
  `create table file_families(id text primary key references files(id), job_id text not null, current integer not null check(current between 1 and 100), versions integer not null check(versions between 2 and 100), revision integer not null default 1 check(revision > 0), created_at integer not null, updated_at integer not null, check(current <= versions)) strict, without rowid`,
  `create table file_family_members(file_id text primary key references files(id), family_id text not null references file_families(id)) strict, without rowid`,
  `create index file_family_members_family on file_family_members(family_id)`,
  `create table file_versions(family_id text not null references file_families(id), n integer not null check(n between 1 and 100), file_id text not null references file_family_members(file_id), kind text not null check(kind in ('original', 'upload', 'restore')), restored_from integer check(restored_from between 1 and 99), note text check(note is null or length(note) between 1 and 500), person text not null, created_at integer not null, primary key(family_id, n), check((kind = 'restore') = (restored_from is not null)), check(restored_from is null or restored_from < n), check((kind = 'original') = (n = 1))) strict, without rowid`,
  `create table file_comments(id text primary key, job_id text not null, family_id text not null references files(id), thread text not null check(thread in ('team', 'client')), version_no integer check(version_no between 1 and 100), author_kind text not null check(author_kind in ('owner', 'client')), author text not null, author_name text not null check(length(author_name) <= 160), body text not null check(length(body) between 1 and 2000), revision integer not null default 1 check(revision > 0), edited_at integer, archived_at integer, created_at integer not null, updated_at integer not null, check(author_kind = 'owner' or thread = 'client'), check(thread = 'team' or version_no is not null)) strict, without rowid`,
  `create index file_comments_page on file_comments(family_id, thread, created_at)`,
  `create table file_comment_events(comment_id text not null references file_comments(id), id text not null, person text not null, action text not null check(action in ('create', 'edit', 'archive', 'restore')), before text, after text not null, at integer not null, primary key(comment_id, id)) strict, without rowid`,
  ...["file_family_members", "file_versions", "file_comment_events"].map((t) => `create trigger ${t}_fixed before update on ${t} begin select raise(abort, 'CHECK constraint failed: history is not changed'); end`),
  `create trigger file_comments_fixed before update of id, job_id, family_id, thread, version_no, author_kind, author, author_name, created_at on file_comments begin select raise(abort, 'CHECK constraint failed: history is not changed'); end`,
];

/** What of a job each charge asks for (pro_invoice_billing_items): it stands while its charge is not put away. The installments are in plan_charges. */
const byparts = [
  `create table charge_items(charge_id text not null references charges(id), n integer not null check(n between 1 and 100), job_id text not null references jobs(id), type text not null check(type in ('estimate_line', 'agreement', 'time', 'expense')), source_key text not null check(length(source_key) between 1 and 200), percent_bps integer check(percent_bps between 1 and 10000), amount_cents integer not null check(amount_cents between 0 and 10000000000), description text not null check(length(description) between 1 and 200), primary key(charge_id, n), check((type in ('estimate_line', 'agreement')) = (percent_bps is not null))) strict, without rowid`,
  `create index charge_items_source on charge_items(type, source_key)`,
  `create index charge_items_job on charge_items(job_id)`,
];

/** What is left to finish in a job (pro_work_punch_items): tasks of the job, some with a photo. And the lists of tasks that a business uses again (pro_task_templates). */
const repeated = [
  `create table punch_items(task_id text primary key references job_tasks(id), job_id text not null references jobs(id), photo_file_id text references files(id), photo_required integer not null default 0 check(photo_required in (0, 1)), revision integer not null default 1 check(revision > 0), created_at integer not null, updated_at integer not null) strict, without rowid`,
  `create index punch_items_job on punch_items(job_id)`,
  `create index punch_items_photo on punch_items(photo_file_id)`,
  `create table task_templates(id text primary key, name text not null check(length(trim(name)) between 1 and 80), notes text not null default '' check(length(notes) <= 1000), revision integer not null default 1 check(revision > 0), archived integer not null default 0 check(archived in (0, 1))) strict, without rowid`,
  `create table task_template_rows(template_id text not null references task_templates(id), id text not null, position integer not null check(position between 0 and 99), title text not null check(length(trim(title)) between 1 and 160), details text not null default '' check(length(details) <= 2000), assignee text not null default '' check(length(assignee) <= 160), due_offset integer check(due_offset between -80000 and 80000), primary key(template_id, id), unique(template_id, position)) strict, without rowid`,
  `create table task_template_tags(template_id text not null references task_templates(id), tag text not null check(length(tag) between 1 and 30), key text not null, primary key(template_id, key)) strict, without rowid`,
];

/** The people of only one job (pro_team_*), what they do and what is said about a task with them (pro_team_task_*). The files are only of the task. */
const crew = [
  `create table crew(id text primary key, job_id text not null references jobs(id), person text not null, name text not null default '' check(length(name) <= 160), role text not null check(role in ('viewer', 'contributor')), active integer not null default 1 check(active in (0, 1)), revision integer not null default 1 check(revision > 0), invite_id text not null, created_at integer not null, updated_at integer not null, unique(job_id, person)) strict, without rowid`,
  `create index crew_person on crew(person)`,
  `create table crew_invites(id text primary key, job_id text not null references jobs(id), email text not null, role text not null check(role in ('viewer', 'contributor')), code_hash text not null unique, status text not null default 'pending' check(status in ('pending', 'accepted', 'revoked')), revision integer not null default 1 check(revision > 0), created_at integer not null, expires_at integer not null, accepted_by text, crew_id text, accept_id text) strict, without rowid`,
  `create index crew_invites_job on crew_invites(job_id)`,
  `create table crew_events(id text primary key, job_id text not null references jobs(id), person text not null, person_name text not null, action_id text not null, action text not null, task_id text, title text, crew_id text, role text, before text, after text, at integer not null, unique(person, action_id)) strict, without rowid`,
  `create index crew_events_job on crew_events(job_id, at)`,
  `create table crew_notes(id text primary key, job_id text not null references jobs(id), person text not null, person_name text not null, body text not null check(length(body) between 1 and 1000), at integer not null) strict, without rowid`,
  `create index crew_notes_job on crew_notes(job_id, at)`,
  `create table task_crew(task_id text primary key references job_tasks(id), crew_id text not null, invite_id text not null, name text not null, updated_at integer not null) strict, without rowid`,
  `create table crew_comments(id text primary key, task_id text not null references job_tasks(id), person text not null, person_name text not null, body text not null check(length(body) between 1 and 1000), at integer not null) strict, without rowid`,
  `create index crew_comments_task on crew_comments(task_id, at)`,
  `create table crew_mentions(comment_id text not null references crew_comments(id), person text not null, name text not null, crew_id text, invite_id text, primary key(comment_id, person)) strict, without rowid`,
  `create table crew_notices(id text primary key, person text not null, comment_id text not null references crew_comments(id), job_id text not null, task_id text not null, actor text not null, actor_name text not null, crew_id text, invite_id text, open_crew_id text not null, task_title text not null, service text not null, created_at integer not null, read_at integer, unique(comment_id, person)) strict, without rowid`,
  `create index crew_notices_person on crew_notices(person, created_at)`,
  `create table crew_files(file_id text primary key references files(id), job_id text not null, person text not null, person_name text not null, crew_id text not null, invite_id text not null, source_name text not null, raw_sha256 text not null, ready integer not null default 0 check(ready in (0, 1)), shown_name text, trashed_at integer, revision integer not null default 0 check(revision >= 0), changed_at integer) strict, without rowid`,
  `create table crew_file_events(file_id text not null references files(id), id text not null, person text not null, action text not null check(action in ('file_rename', 'file_trash', 'file_restore')), before text not null, after text not null, at integer not null, primary key(file_id, id)) strict, without rowid`,
  `create table job_managers(job_id text not null references jobs(id), person text not null, name text not null, primary key(job_id, person)) strict, without rowid`,
  `alter table time_entries add column crew_id text`,
  ...["crew_events", "crew_notes", "crew_comments", "crew_mentions", "crew_file_events"].map((t) => `create trigger ${t}_fixed before update on ${t} begin select raise(abort, 'CHECK constraint failed: history is not changed'); end`),
];

/** Who is mentioned in what is said of a file, and the notice of each one (pro_work_file_comment_mentions, pro_work_file_mention_notices). */
const mentioned = [
  `create table file_mentions(comment_id text not null references file_comments(id), person text not null, name text not null check(length(name) between 1 and 160), crew_id text not null, invite_id text not null, created_at integer not null, primary key(comment_id, person)) strict, without rowid`,
  `create table file_mention_notices(id text primary key, person text not null, comment_id text not null references file_comments(id), job_id text not null, actor text not null, actor_name text not null, crew_id text not null, invite_id text not null, service text not null, file_name text not null, version_no integer, excerpt text not null check(length(excerpt) between 1 and 280), created_at integer not null, read_at integer, unique(comment_id, person)) strict, without rowid`,
  `create index file_mention_notices_person on file_mention_notices(person, created_at)`,
  `create trigger file_mentions_fixed before update on file_mentions begin select raise(abort, 'CHECK constraint failed: history is not changed'); end`,
];

/** The charges that are made again (pro_invoice_recurrences and what was made of each one), what the team writes on a file (pro_file_annotations), and how a job looks for its client (pro_client_presentations, pro_client_hidden_documents, pro_client_dashboard_opens). */
const again = [
  `create table recurring_charges(id text primary key, name text not null check(length(trim(name)) between 1 and 160), charge_id text not null references charges(id), charge_revision integer not null check(charge_revision > 0), frequency text not null check(frequency in ('weekly', 'monthly')), starts text not null, paused integer not null check(paused in (0, 1)), revision integer not null default 1 check(revision > 0)) strict, without rowid`,
  `create table recurring_made(plan_id text not null references recurring_charges(id), day text not null, charge_id text not null unique references charges(id), charge_revision integer not null, created_at integer not null, primary key(plan_id, day)) strict, without rowid`,
  `create table file_notes(id text primary key, file_id text not null references files(id), job_id text not null, kind text not null check(kind in ('pin', 'note')), page integer check(page between 1 and 2000), x real check(x between 0 and 1), y real check(y between 0 and 1), body text not null check(length(trim(body)) between 1 and 1000), author text not null, author_name text not null check(length(author_name) between 1 and 120), created_at integer not null, check((kind = 'pin') = (page is not null and x is not null and y is not null))) strict, without rowid`,
  `create index file_notes_file on file_notes(file_id, created_at)`,
  `create table job_covers(job_id text primary key references jobs(id), headline text check(length(headline) between 1 and 120), subtitle text check(length(subtitle) between 1 and 240), accent text not null default 'cyan' check(accent in ('cyan', 'navy', 'green', 'amber', 'rose', 'slate')), video text check(length(video) <= 300), weather integer not null default 0 check(weather in (0, 1)), city text, revision integer not null default 1 check(revision > 0), updated_at integer not null) strict, without rowid`,
  `create table hidden_documents(job_id text not null references jobs(id), kind text not null check(kind in ('contract', 'quote', 'file')), item_id text not null check(length(item_id) between 1 and 80), created_at integer not null, primary key(job_id, kind, item_id)) strict, without rowid`,
  `create table job_opens(job_id text not null references jobs(id), client text not null, first_at integer not null, last_at integer not null, times integer not null default 1 check(times > 0), primary key(job_id, client)) strict, without rowid`,
];

/** What arrives from the pages of the business, two photos of a job side by side, and which folders of the library each person of the team opens. */
const arrived = [
  `create table lead_answers(id text primary key, lead_id text, form text not null, answers text not null, created_at integer not null) strict, without rowid`,
  `create index lead_answers_lead on lead_answers(lead_id, created_at)`,
  `create table comparisons(id text primary key, job_id text not null references jobs(id), before_id text not null references files(id), after_id text not null references files(id), title text check(length(title) between 1 and 120), caption text check(length(caption) between 1 and 300), shown integer not null default 0 check(shown in (0, 1)), archived integer not null default 0 check(archived in (0, 1)), revision integer not null default 1 check(revision > 0), created_at integer not null, updated_at integer not null, check(before_id <> after_id)) strict, without rowid`,
  `create index comparisons_job on comparisons(job_id, created_at)`,
  `create table folder_access(folder_id text not null, person text not null, level text not null check(level in ('view', 'edit')), given_at integer not null, updated_at integer not null, primary key(folder_id, person)) strict, without rowid`,
];

/** Version 1 is the first. */
export const MIGRATIONS: readonly (readonly string[])[] = [axis, team, leads, appointments, work, quotes, money, notes, details, shown, contactbook, spending, talks, folders, handovers, invited, installments, reminded, receivers, budgeted, inboxes, purged, discussed, versioned, byparts, repeated, crew, mentioned, again, arrived];
