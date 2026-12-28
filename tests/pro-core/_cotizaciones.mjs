// The quotes, for the comparator: which function of the database answers each command today, and the rows of each side in one shape. Not a test.
import { functions as before, ROUTES as BEFORE, states as beforeStates } from "./_trabajos.mjs";

const again = (table, who = "actor_id") => `(select case when exists(select 1 from ${table} where ${who}=$1 and action_id=($2::jsonb->>'actionId')::uuid) then '{"replayed":true}'::jsonb else '{}'::jsonb end)`;
const there = (sql) => `select prueba_there(${sql}) v`;
const write = (action) => ({ owner, id, args }) => [`select pro_private_estimate_mutate($1,$2::jsonb)||${again("pro_private_estimate_actions")} v`, [owner, { action, actionId: id, ...args }]];
const publication = (action, who = "owner") => (c) => [`select pro_private_estimate_publication_mutate($1,$2::jsonb,$3)||${again("pro_private_estimate_publication_actions")} v`, [c[who], { action, actionId: c.id, ...c.args }, "0".repeat(64)]];
/** What is of its route today (private-estimate-publications), written here as it has it: a link and its answer are added to the version, and who answered it is not said. */
export const ROUTES = `${BEFORE}
create function prueba_sharing(o uuid, e uuid) returns jsonb language sql as $$ select v||jsonb_build_object('byLink',v->'recipientId'='null'::jsonb) from (select pro_private_estimate_publication_context(o,e) v) x $$;
create function prueba_version(o uuid, p uuid) returns jsonb language plpgsql as $$ declare v jsonb:=pro_private_estimate_publication_read(o,p); a jsonb; l pro_estimate_links; begin
 select jsonb_build_object('answer',answer,'source',source,'method',method,'name',name,'at',at) into a from quote_answers where publication_id=p and undone_at is null; select * into l from pro_estimate_links where publication_id=p;
 return v||jsonb_build_object('answerable',jsonb_build_object('code',l.public_code,'answer',a),'recipient',jsonb_build_object('recipientId',case when a is null then v->'recipient'->'recipientId' end,'email',coalesce(v->'recipient'->>'email',l.email))); end $$;
create function prueba_quote(k text) returns jsonb language sql as $$ select jsonb_build_object('here',pro_estimate_link_read(k) is not null,'quote',pro_estimate_link_read(k)) $$;
create function prueba_code() returns text language sql as $$ select substr(encode(sha256(gen_random_uuid()::text::bytea),'hex'),1,20) $$;`;
export const functions = {
  ...before,
  "leads.progress": ({ owner, args }) => ["select pro_lead_commercial_progress($1,$2,$3) v", [owner, args.kind, args.id]],
  "quotes.context": ({ owner, args }) => ["select pro_private_estimate_context($1,$2,$3,$4) v", [owner, args.clientId ?? null, args.sourceKind ?? null, args.sourceId ?? null]],
  "quotes.list": ({ owner, args }) => ["select pro_private_estimate_read($1,null,$2,$3,$4,$5,$6,$7,$8) v", [owner, args.status ?? "draft", args.q ?? "", args.clientId ?? null, args.currency ?? null, args.after ?? null, args.sourceKind ?? null, args.sourceId ?? null]],
  "quotes.read": ({ owner, args }) => [there("pro_private_estimate_read($1,$2,'draft','',null,null,$3)"), [owner, args.estimateId, args.after ?? null]],
  "quotes.of_job": ({ owner, args }) => ["select pro_project_estimates_page($1,$2,$3,$4) v", [owner, args.workId, args.scope ?? "project", args.after ?? null]],
  "quotes.sales": ({ owner, args }) => ["select pro_private_estimate_sales_page($1,$2,$3,$4,$5::jsonb) v", [owner, args.status ?? "all", args.q ?? "", args.clientId ?? null, args.after ?? null]],
  "quotes.save": write("save"), "quotes.duplicate": write("duplicate"), "quotes.archive": write("archive"), "quotes.restore": write("restore"),
  "issuer.read": ({ owner }) => ["select pro_invoice_issuer_read($1) v", [owner]], "issuer.save": ({ owner, args }) => ["select pro_invoice_issuer_save($1,$2,$3::jsonb) v", [owner, args.revision, args.issuer]],
  "quotes.sharing": ({ owner, args }) => [there("prueba_sharing($1,$2)"), [owner, args.estimateId]], "quotes.recipients": ({ owner, args }) => [there("pro_private_estimate_publication_bindings($1,$2,$3)"), [owner, args.estimateId, args.after ?? null]],
  "quotes.versions": ({ owner, args }) => ["select pro_private_estimate_publication_list($1,'owner',$2,$3) v", [owner, args.after ?? null, args.estimateId ?? null]], "quotes.version": ({ owner, args }) => ["select prueba_version($1,$2) v", [owner, args.publicationId]],
  "quotes.version_history": ({ owner, args }) => ["select pro_private_estimate_publication_history($1,$2,$3) v", [owner, args.publicationId, args.after ?? null]],
  "quotes.publish": publication("publish"), "quotes.withdraw": publication("withdraw"), "quotes.respond_changes": publication("respond_changes"),
  "quotes.share": ({ owner, args }) => ["select pro_estimate_link_publish($1,$2,$3,prueba_code(),$4) v", [owner, args.estimateId, args.estimateRevision, args.email]],
  "quotes.answer": ({ owner, args }) => ["select pro_estimate_business_answer($1,$2,'accept',$3) v", [owner, args.publicationId, args.method ?? null]], "quotes.undo": ({ owner, args }) => ["select pro_estimate_business_answer($1,$2,'undo') v", [owner, args.publicationId]],
  "received.list": ({ person, args }) => ["select pro_private_estimate_publication_list($1,'client',$2) v", [person, args.after ?? null]], "received.read": ({ person, args }) => ["select pro_private_estimate_publication_read($1,$2) v", [person, args.publicationId]],
  "received.history": ({ person, args }) => ["select pro_private_estimate_publication_history($1,$2,$3) v", [person, args.publicationId, args.after ?? null]],
  "received.accept": publication("accept", "person"), "received.decline": publication("decline", "person"), "received.request_changes": publication("request_changes", "person"),
  "quotes.page": ({ args }) => ["select prueba_quote($1) v", [args.code]], "quotes.link_answer": ({ args }) => ["select pro_estimate_link_answer($1,$2,$3,$4) v", [args.code, args.action, args.seen, args.name]],
  "quotes.job_context": ({ owner, args }) => ["select pro_private_estimate_work_context($1,$2) v", [owner, args.publicationId]], "quotes.job_candidates": ({ owner, args }) => ["select pro_private_estimate_work_candidates($1,$2,$3,$4) v", [owner, args.publicationId, args.q ?? "", args.after ?? null]],
  "quotes.agreement": ({ owner, args }) => ["select pro_private_estimate_work_mapping($1,$2,$3) v", [owner, args.publicationId ?? null, args.workId ?? null]],
  "quotes.to_job": ({ owner, id, args }) => [`select pro_private_estimate_work_continue($1,$2::jsonb)||${again("pro_private_estimate_work_actions")} v`, [owner, { action: "continue", actionId: id, ...args }]],
  "quotes.recorded": ({ owner, args }) => ["select pro_quote_recorded_acceptance_read($1,$2::jsonb) v", [owner, args]],
  "quotes.record": ({ owner, id, args }) => [`select pro_quote_record_acceptance($1,$2::jsonb)||${again("pro_quote_recorded_acceptances", "owner_id")} v`, [owner, { action: "external", actionId: id, ...args }]],
};

const json = (rows, ...keys) => rows.map((r) => ({ ...r, ...Object.fromEntries(keys.map((k) => [k, typeof r[k] === "string" ? JSON.parse(r[k]) : r[k]])) }));
const CENTS = ["subtotal_cents", "discount_cents", "tax_cents", "total_cents"], floats = CENTS.map((c) => `${c}::float8 ${c}`).join(",");
export const states = {
  async postgres(q, owner) {
    const rows = (text) => q(text, [owner]);
    return {
      ...(await beforeStates.postgres(q, owner)),
      issuer: await rows("select revision,issuer_name name,issuer_id_type id_type,issuer_id identification,issuer_email email,issuer_phone phone,issuer_address address,issuer_activity activity from pro_invoice_issuer_settings where user_id=$1"),
      quotes: await rows(`select d.id::text,d.client_id,client_snapshot client,nullif(source,'null'::jsonb) source,issuer,title,notes,currency,to_char(valid_until,'YYYY-MM-DD') valid_until,(select jsonb_agg(content order by position) from pro_private_estimate_items where owner_id=d.owner_id and estimate_id=d.id) lines,${floats},revision,archived::int archived,b.recipient_id::text recipient,b.client_id recipient_client,b.proof->>'requestId' recipient_request from pro_private_estimates d left join pro_private_estimate_publication_recipients b on b.owner_id=d.owner_id and b.estimate_id=d.id where d.owner_id=$1`),
      quoteHistory: await rows("select estimate_id::text quote,action_id::text id,action,before_estimate before,after_estimate after from pro_private_estimate_history where owner_id=$1"),
      quoteVersions: await rows(`select v.id::text,estimate_id::text quote_id,version,estimate_revision quote_revision,client_id,content,content_hash "contentHash",status,revision,recipient_id::text recipient,public_code code,email from pro_private_estimate_publications v join pro_private_estimate_publication_states s on s.publication_id=v.id left join pro_estimate_links l on l.publication_id=v.id where owner_id=$1`),
      quoteEvents: await rows("select v.version,v.estimate_id::text quote,e.revision,action,case when actor_id=$1 then 'owner' else 'client' end side,note from pro_private_estimate_publication_events e join pro_private_estimate_publications v on v.id=e.publication_id where v.owner_id=$1"),
      quoteAnswers: await rows("select v.version nth,v.estimate_id::text quote,answer,source,method,name,(undone_at is not null)::int undone from quote_answers a join pro_private_estimate_publications v on v.id=a.publication_id where v.owner_id=$1"),
      quoteJobs: await rows("select a.work_id job_id,a.publication_id::text version_id,a.estimate_id::text quote_id,client_id,title,currency,total_cents::float8 total_cents,accepted_action_id::text accepted_id,accepted_actor_id::text accepted_person,to_char(accepted_at at time zone 'UTC','YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"') accepted_at,work_snapshot job,case when r.method is not null then jsonb_build_object('method',r.method,'acceptedOn',r.accepted_on,'acceptedByName',r.accepted_by_name,'evidenceNote',r.evidence_note) end recorded from pro_private_estimate_work_agreements a left join pro_quote_recorded_acceptances r on r.publication_id=a.publication_id where a.owner_id=$1"),
      made: await rows("select lead_id::text,work_id::text job_id,action_id::text from pro_manual_lead_works where owner_id=$1"),
    };
  },
  async object(tables, owner) {
    const t = await tables({
      issuer: ["select revision, name, id_type, identification, email, phone, address, activity from issuer"],
      quotes: [`select id, client_id, client, source, issuer, title, notes, currency, valid_until, lines, ${CENTS.join(", ")}, revision, archived, recipient, recipient_client, recipient_request from quotes`],
      quoteHistory: ["select entity_id quote, id, action, before, after from events where entity = 'quote'"],
      quoteVersions: ['select id, quote_id, version, quote_revision, client_id, content, hash "contentHash", status, revision, recipient, code, email from quote_versions'],
      quoteEvents: ["select v.version, v.quote_id quote, e.revision, e.action, e.side, e.note from quote_events e join quote_versions v on v.id = e.version_id"],
      quoteAnswers: ["select v.version nth, v.quote_id quote, answer, source, method, name, undone_at is not null undone from quote_answers a join quote_versions v on v.id = a.version_id"],
      quoteJobs: ["select job_id, version_id, quote_id, client_id, title, currency, total_cents, accepted_id, accepted_person, strftime('%Y-%m-%dT%H:%M:%SZ', accepted_at / 1000, 'unixepoch') accepted_at, job, recorded from quote_jobs"],
      made: ["select lead_id, job_id, action_id from lead_jobs"],
    });
    return { ...(await beforeStates.object(tables, owner)), ...t, quotes: json(t.quotes, "client", "source", "issuer", "lines"), quoteHistory: json(t.quoteHistory, "before", "after"), quoteVersions: json(t.quoteVersions, "content"), quoteJobs: json(t.quoteJobs, "job", "recorded") };
  },
};
