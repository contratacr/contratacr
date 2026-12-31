// What a column of D1 is asked before it is accepted (docs/infra/datos-personales-en-d1.md).
/** Names that only hold one of a few known values, or a reference. Everything else that is text, and any name of CONTACT, is in a list of the document. */
export const NEUTRAL = /^(status|kind|type|role|slug|currency|unit_base|locale|source|channel|level|purpose|vertical|vertical_id|category|category_id|provincia_id|canton_id|service_category_id|moderation_status|owner_reply_status|reply_status|verification_level|verification_status|claim_status|contact_method|contact_mode|reaction|review_kind|target_kind|item_type|event_type|action|target|section|runtime|delivery_mode|audience|confidence|source_kind|message_type|last_sender|last_reply_role|icon_key|group_id|photo_store|decision)$/;
/** Never in D1 unless a business or a professional publishes it. */
export const CONTACT = /phone|telefono|whatsapp|mail|correo|recipient|cedula|address|token|(^|_)ip$|user_agent|referer|full_name|client_name|customer_name|sender_name/;
/** Named like one and is not: the mark of a change on its way (sin-leer-d1.md), and whether the person has the app on a phone, 0 or 1 (push-directo.md); and the mark of the trip of a business to its object (negocio-en-objetos.md). */
const NOT_CONTACT = ["chat_unread_marks.token", "datos_dir_import_extra_rows.email_status", "datos_dir_import_extra_rows.email_edited_at", "push_dues.phone", "pro_place.token"];
/** The lists of a table of the document: {table: {publico, decidir, sin}}. `area`: the first column is the area. */
export const listas = (doc, title, area) => Object.fromEntries(doc.split(`## ${title}`)[1].split("\n## ")[0].split("\n").filter((l) => /^\|.*`/.test(l)).map((l) => {
  const cells = l.split("|").slice(1, -1).map((x) => [...x.matchAll(/`(\w+)`/g)].map((m) => m[1])), [t, publico, decidir, sin] = area ? cells.slice(1) : cells; return [t[0], { publico, decidir, sin }];
}));
/** What is wrong with the columns of a table: [] is nothing. `columns`: {name: whether it is text}. */
/** `sealed`: columns that the engine of the data door keeps in the encrypted base; here they hold a reference (tests/datos/motor.test.mjs looks for the real values). */
export const revisar = (table, columns, allowed, sealed = []) => {
  const l = allowed[table] ?? { publico: [], decidir: [], sin: [] }, all = [...l.publico, ...l.decidir, ...l.sin], wrong = [];
  for (const [c, text] of Object.entries(columns)) {
    if (sealed.includes(c)) continue;
    if (CONTACT.test(c) && !l.publico.includes(c) && !NOT_CONTACT.includes(`${table}.${c}`)) wrong.push(`${table}.${c}: contact or a name of somebody, and nobody publishes it`);
    else if (text && !NEUTRAL.test(c) && !all.includes(c)) wrong.push(`${table}.${c}: text that is in no list`);
  }
  for (const c of all) if (!(c in columns)) wrong.push(`${table}.${c}: listed, and it is not there`);
  return wrong;
};
