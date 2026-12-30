// What arrives from the pages of a business, two photos of a job side by side, a quote for another customer and who opens each folder of the library, for the comparator: which function of the database answers each command today. Not a test.
import { functions as before, ROUTES as BEFORE, states as beforeStates } from "./_presentacion.mjs";

const PROFILE = ["portfolio_urls text[]", "portfolio_items jsonb", "services jsonb", "bio text", "rating numeric", "review_count int", "city text", "province text", "provincia_id int", "canton_id int", "rating_avg numeric", "professions text[]", "category_id text"];
/** What the page of a site reads of the public profile, which is not of these tests. */
export const ROUTES = `${BEFORE}
alter table professionals ${PROFILE.map((c) => `add column if not exists ${c}`).join(",")};create table if not exists provincias(id int,name text);create table if not exists cantones(id int,name text);
create function prueba_library(o uuid) returns jsonb language sql stable as $$ select jsonb_build_object('given',coalesce((select jsonb_agg(jsonb_build_object('folderId',folder_id,'userId',member_user_id,'level',level) order by folder_id,member_user_id) from pro_company_folder_access where owner_id=o),'[]'),
 'members',coalesce((select jsonb_agg(jsonb_build_object('userId',member_user_id,'name',member_name,'role',role) order by lower(member_name),member_user_id) from pro_company_members where owner_id=o and active),'[]')) $$;`;
const there = (sql) => `select prueba_there(${sql}) v`, again = (table, who, key, id) => `||case when exists(select 1 from ${table} where ${who}=$1 and ${key}=${id}::uuid) then '{"replayed":true}'::jsonb else '{}'::jsonb end`;
const pair = (action) => ({ owner, id, args }) => ["select pro_work_file_comparisons_mutate($1,$2::jsonb) v", [owner, { action, actionId: id, ...args }]], COPY = "pro_private_estimate_destination_copy";
export const functions = {
  ...before,
  "arrivals.site": ({ owner, id, args }) => [`select jsonb_build_object('ok',pro_site_submit((select slug from pro_sites where owner_id=$1),$2::jsonb)->'ok')${again("pro_site_submissions", "owner_id", "submission_id", "$3")} v`, [owner, { submissionId: id, marketingConsent: false, code: null, utm: {}, ...args }, id]],
  "arrivals.form": ({ owner, id, args }) => [`select pro_contact_form_submit($2,$3,$4::jsonb,$5::jsonb)-'repeated'${again("pro_contact_form_submissions", "owner_id", "id", "$3")} v`, [owner, args.form, id, args.row, JSON.stringify(args.answers)]],
  "arrivals.answers": ({ owner, args }) => ["select pro_contact_form_lead_answers($1,$2) v", [owner, args.leadId]],
  "comparisons.list": ({ owner, args }) => [there("pro_work_file_comparisons_read($1,$2)"), [owner, args.workId]], ...Object.fromEntries(["create", "update", "visibility", "archive", "restore"].map((a) => [`comparisons.${a}`, pair(a)])),
  "bookings.comparisons": ({ person, args }) => [there("pro_work_file_comparisons_client_read($1,$2)"), [person, args.requestId]], "bookings.comparison_photo": ({ person, args }) => [there("pro_work_file_comparison_client_download($1,$2,$3,$4)"), [person, args.requestId, args.comparisonId, args.side]],
  "quotes.copy_source": ({ owner, args }) => [`select ${COPY}_source($1,$2::jsonb) v`, [owner, args.source]], "quotes.copy_context": ({ owner, args }) => [`select ${COPY}_context($1,$2,$3,$4) v`, [owner, args.clientId ?? null, args.sourceKind ?? null, args.sourceId ?? null]],
  "quotes.copy_choices": ({ owner, args }) => [`select ${COPY}_options($1,$2,$3,$4,$5) v`, [owner, args.kind, args.q ?? "", args.after ?? null, args.fingerprint ?? null]],
  "quotes.copy_to": ({ owner, id, args }) => [`select ${COPY}_mutate($1,$2::jsonb)${again("pro_private_estimate_destination_copies", "actor_id", "action_id", "$3")} v`, [owner, { action: "copy_to_destination", actionId: id, ...args }, id]],
  "library.access": ({ owner }) => ["select prueba_library($1) v", [owner]],
  "library.mine": ({ person, owner }) => ["select jsonb_build_object('items',coalesce((select jsonb_agg(g-'userId') from jsonb_array_elements(prueba_library($1)->'given') g where g->>'userId'=$2),'[]')) v", [owner, person]],
  "library.give": ({ owner, id, args: { level, ...args } }) => ["select jsonb_build_object('ok',true)||case when (pro_company_folder_access_mutate($1,$2::jsonb)->>'replayed')::boolean then '{\"replayed\":true}'::jsonb else '{}'::jsonb end v", [owner, { action: level === null ? "revoke" : "grant", actionId: id, ...args, ...(level !== null && { level }) }]],
};
/** An opportunity that arrives gets an id made up by each side: where it came from is compared without it. */
const told = (s) => ({ ...s, placed: s.placed.map(({ id: _, lead: __, ...r }) => JSON.parse(JSON.stringify(r, (k, v) => (k === "id" && typeof v === "string" && v.length === 36 ? "" : v)))) });
export const states = {
  async postgres(q, owner) {
    const rows = (text) => q(text, [owner]);
    return {
      ...told(await beforeStates.postgres(q, owner)), answers: await rows("select id::text id,form_public_id::text form,answers::jsonb::text answers from pro_contact_form_submissions where owner_id=$1"),
      pairs: await rows("select work_id job,before_file_id::text before,after_file_id::text after,title,caption,client_visible::int shown,archived::int archived,revision from pro_work_file_comparisons where owner_id=$1"),
      pairEvents: await rows("select action,after_row->>'title' title,(after_row->>'revision')::int revision from pro_work_file_comparison_events where owner_id=$1"),
      folderAccess: await rows("select folder_id::text folder,member_user_id::text person,level from pro_company_folder_access where owner_id=$1"),
    };
  },
  async object(tables, owner) {
    const mine = await tables({
      answers: ["select id, form, answers from lead_answers"], pairs: ["select job_id job, before_id before, after_id after, title, caption, shown, archived, revision from comparisons"],
      pairEvents: ["select action, json_extract(after, '$.title') title, json_extract(after, '$.revision') revision from events where entity = 'comparison'"], folderAccess: ["select folder_id folder, person, level from folder_access"],
    });
    // jsonb gives its keys back in its own order.
    return { ...told(await beforeStates.object(tables, owner)), ...mine, answers: mine.answers.map((r) => ({ ...r, answers: jsonb(JSON.parse(r.answers)) })) };
  },
};
const jsonb = (v) => (Array.isArray(v) ? `[${v.map(jsonb).join(", ")}]` : v && typeof v === "object" ? `{${Object.keys(v).sort((a, b) => a.length - b.length || (a < b ? -1 : 1)).map((k) => `${JSON.stringify(k)}: ${jsonb(v[k])}`).join(", ")}}` : JSON.stringify(v));
/** The site of a business and its contact form, published: they stay in the database. `slug`: its address. */
export async function pages(c, owner, slug) {
  const content = { title: "Negocio de Prueba", description: "Trabajos", language: "es", sections: [{ type: "hero", enabled: true, heading: "Hola", subheading: "x", cta: "Pedir" }, { type: "contact", enabled: true, heading: "Escriba", text: "Le respondemos." }] };
  const id = () => crypto.randomUUID(), site = async (more) => (await c.q("select pro_site_mutate($1,$2::jsonb) v", [owner, { actionId: id(), ...more }]))[0].v, { revision } = await site({ action: "save", revision: 0, slug, theme: "contratacr", content }); await site({ action: "publish", revision });
  const all = ["name", "email", "phone", "zip", "address", "message"], config = { labels: Object.fromEntries(all.map((k) => [k, k])), zip: { show: false, required: false }, address: { show: true, required: false }, questions: [], order: all, confirmation: "Gracias." };
  const form = async (input) => (await c.q("select pro_contact_form_mutate($1,$2::jsonb) v", [owner, input]))[0].v.form, saved = await form({ action: "save", revision: 0, config }); return { slug, form: (await form({ action: "publish", revision: saved.revision })).publicId };
}
/** A folder of the library, maybe inside another. */
export const folder = async (c, owner, name, parent = null) => { const id = crypto.randomUUID(); await c.q("insert into pro_company_folders(owner_id,id,parent_id,name,revision) values($1,$2,$3,$4,1)", [owner, id, parent, name]); return id; };
