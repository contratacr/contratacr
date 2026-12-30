// What a business keeps of its clients besides who they are, for the comparator: which function of the database answers each command today. Not a test.
import { functions as before, ROUTES as BEFORE, states as beforeStates } from "./_avisos.mjs";

const contacts = (action) => ({ owner, id, args }) => ["select pro_contacts_mutate($1,$2::jsonb) v", [owner, { action, actionId: id, ...args }]], fields = (action) => ({ owner, person, id, args }) => ["select pro_contact_fields_mutate($1,$2::jsonb,$3) v", [owner, { action, actionId: id, ...args }, person === owner ? null : person]];
const tags = (action) => ({ owner, args }) => ["select pro_contact_tags_manage($1,$2::jsonb) v", [owner, { action, ...args }]];
export const ROUTES = BEFORE;
export const functions = {
  ...before,
  "clientbook.read": ({ owner }) => ["select pro_contacts_read($1) v", [owner]], "clientbook.export": ({ owner, args }) => ["select pro_contacts_export($1,$2,$3,$4) v", [owner, args.tag, args.group, args.archived]], "clientbook.preview": ({ owner, args }) => ["select pro_contacts_preview($1,$2::jsonb) v", [owner, JSON.stringify(args.rows)]],
  "clientbook.import": contacts("import"), "clientbook.tags": contacts("tags"), "clientbook.merge": contacts("merge"), "clientbook.rename_tag": tags("tag_rename"), "clientbook.delete_tag": tags("tag_delete"),
  "clientfields.read": ({ owner }) => ["select pro_contact_fields_read($1) v", [owner]], "clientfields.save": fields("field_save"), "clientfields.archive": fields("field_archive"), "clientfields.restore": fields("field_restore"), "clientfields.reorder": fields("field_reorder"),
  "clientextras.read": ({ owner, args }) => ["select pro_contact_extras_read($1,$2) v", [owner, args.id]], "clientextras.save": fields("extras_save"), "clientextras.export": ({ owner }) => ["select pro_contact_extras_export($1) v", [owner]],
  "clientextras.preview": ({ owner, args }) => ["select pro_contact_extras_preview($1,$2::jsonb,$3::jsonb) v", [owner, JSON.stringify(args.rows), JSON.stringify(args.extras)]], "clientextras.import": ({ owner, person, id, args }) => ["select pro_contact_extras_import($1,$2::jsonb,$3) v", [owner, { action: "import", actionId: id, ...args }, person === owner ? null : person]],
  "clientextras.promote": ({ owner, id, args }) => ["select pro_contact_channel_promote($1,$2::jsonb) v", [owner, { action: "channel_promote", actionId: id, ...args }]],
};
const json = (rows, ...keys) => rows.map((r) => ({ ...r, ...Object.fromEntries(keys.map((k) => [k, typeof r[k] === "string" ? JSON.parse(r[k]) : r[k]])) }));
/** Who changed the first phone is known in the object; the database does not write it. */
const unsaid = (rows) => rows.map((e) => ("main" in e.after ? { ...e, person: "" } : e));
export const states = {
  async postgres(q, owner) {
    const rows = (text) => q(text, [owner]);
    return {
      ...(await beforeStates.postgres(q, owner)),
      clientTags: await rows("select client_id client,tag from pro_contact_tags where owner_id=$1"), clientFields: await rows("select id::text,label,kind,to_jsonb(options) options,position place,archived::int from pro_contact_field_defs where owner_id=$1"), clientFieldsRevision: await rows("select revision from pro_contact_field_heads where owner_id=$1"),
      clientValues: await rows("select client_id client,field_id::text field,value from pro_contact_field_values where owner_id=$1"), clientChannels: await rows("select client_id client,kind,value,value_key,label,position place from pro_contact_channels where owner_id=$1"), clientExtras: await rows("select client_id client,revision from pro_contact_extra_heads where owner_id=$1"),
      clientMerges: await rows("select merged_id merged,kept_id kept,merged_name name from pro_contact_merges where owner_id=$1"), clientImports: await rows("select action_id::text id,file_name,format,total,created,skipped from pro_contact_imports where owner_id=$1"),
      clientFieldsBefore: unsaid(await rows("select action_id::text id,subject,action,before_value before,after_value after,actor_name person from pro_contact_field_history where owner_id=$1")),
    };
  },
  async object(tables, owner) {
    const t = await tables({
      clientTags: ["select client_id client, tag from client_tags"], clientFields: ["select id, label, kind, options, position place, archived from client_fields"], clientFieldsRevision: ["select cast(value as integer) revision from meta where key = 'client_fields_revision'"],
      clientValues: ["select client_id client, field_id field, value from client_field_values"], clientChannels: ["select client_id client, kind, value, value_key, label, position place from client_channels"], clientExtras: ["select client_id client, revision from client_extras"],
      clientMerges: ["select merged_id merged, kept_id kept, merged_name name from client_merges"], clientImports: ["select id, file_name, format, total, created, skipped from client_imports"], clientFieldsBefore: ["select id, entity_id subject, action, before, after, person_name person from events where entity = 'client_fields'"],
    });
    return { ...(await beforeStates.object(tables, owner)), ...t, clientFields: json(t.clientFields, "options"), clientFieldsBefore: unsaid(json(t.clientFieldsBefore, "before", "after")) };
  },
};
