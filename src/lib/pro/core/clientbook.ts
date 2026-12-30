import { put, seen, workspaceRevision, type Client, type ClientRow } from "./clients";
import { commands, event, type Args, type Context } from "./command";
import { internal } from "./costs";
import { refuse } from "./errors";
import { btrim, isObject, isPlain, isRevision, only, size, uuid } from "./input";
import { iso } from "./store";

// What a business keeps of its clients besides who they are: their tags, the fields that it made up for them and their other phones and e-mails; a list that is brought from a
// file, and two that are the same person (pro_contacts_*, pro_contact_fields_*, pro_contact_extras_* and pro_contact_channel_promote).

const LISTED = 5000, FIELDS = 30, CHANNELS = 10, CONTROL = /[\u0000-\u001f\u007f-\u009f]/, EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
type Channel = { client_id: string; id: string; kind: "phone" | "email"; value: string; value_key: string; label: string; position: number };
type Field = { id: string; label: string; kind: string; options: string; position: number; archived: number };
type Added = { kind: "phone" | "email"; value: string; key: string; label: string };
type Extras = { values: Record<string, string>; channels: Added[] };
type Row = { index: number; status: string; issues: string[]; row: ReturnType<typeof rowOf>["row"]; match: { id: string; name: string; by: string } | null };
type Person = Pick<Client, "id" | "name" | "email" | "phone" | "archived">;

/** How two phones or two e-mails are known to be the same: without its country, in small letters. */
const emailKey = (v: string): string | null => btrim(v).toLowerCase() || null;
const phoneKey = (v: string): string | null => { const d = v.replace(/[^0-9]/g, ""); return d.length === 11 && d.startsWith("506") ? d.slice(3) : d.length >= 8 && d.length <= 15 ? d : null; };
const channelKey = (kind: string, v: string): string | null => (kind === "email" ? (EMAIL.test(btrim(v)) && size(btrim(v)) <= 254 ? emailKey(v) : null) : size(btrim(v)) <= 30 ? phoneKey(v) : null);
const clientOf = (ctx: Context, id: unknown): Client => (isPlain(id, 160) ? ctx.store.one<Client>("select * from clients where id = ?", id) : undefined) ?? refuse("P0002", "Customer unavailable");
const missing = (v: string | null | undefined) => v || undefined;
/** As the screen of the clients writes them. */
const rowOfClient = (c: Client): ClientRow => ({ id: c.id, name: c.name, email: c.email, phone: c.phone, notes: c.notes, archived: c.archived === 1, identification: missing(c.identification), tradeName: missing(c.trade_name), group: missing(c.grouping), address: missing(c.address) });

// ---- Tags
const tagsOf = (ctx: Context, id: string) => ctx.store.all<{ tag: string }>("select tag from client_tags where client_id = ? order by key", id).map((t) => t.tag);
/** Ten at most, once each; null when one is not a tag. */
function tagList(v: unknown): string[] | null {
  if (v === undefined || v === null) return []; if (!Array.isArray(v) || v.length > 10) return null; const all = new Map<string, string>();
  for (const one of v) { if (typeof one !== "string") return null; const t = btrim(one); if (!t || size(t) > 40 || CONTROL.test(t) || /[;,]/.test(t)) return null; if (!all.has(t.toLowerCase())) all.set(t.toLowerCase(), t); }
  return [...all.values()];
}
const tag = (ctx: Context, id: string, t: string) => ctx.store.run("insert into client_tags(client_id, key, tag) values(?, ?, ?) on conflict(client_id, key) do nothing", id, t.toLowerCase(), t);
const tagged = (ctx: Context, key: string) => ctx.store.one<{ n: number }>("select count(*) n from client_tags where key = ?", key)!.n;

// ---- The fields that the business made up
const fieldsRevision = (ctx: Context) => Number(ctx.store.meta("client_fields_revision") ?? 0);
const fieldOf = (ctx: Context, id: string) => ctx.store.one<Field>("select * from client_fields where id = ?", id);
const fieldsOf = (ctx: Context) => ctx.store.all<Field & { usage: number }>("select f.*, (select count(*) from client_field_values v where v.field_id = f.id) usage from client_fields f order by archived, position, id").map((f) => ({ id: f.id, label: f.label, kind: f.kind, options: JSON.parse(f.options) as string[], position: f.position, archived: f.archived === 1, usage: f.usage }));
const allFields = (ctx: Context) => ({ revision: fieldsRevision(ctx), capacity: FIELDS, fields: fieldsOf(ctx) });
/** As it is kept; "" takes it away, and null is not a value of that kind. */
function canon(f: Field, said: string | null): string | null {
  const v = btrim(said ?? ""); if (!v) return "";
  if (f.kind === "text") return size(v) > 500 || CONTROL.test(v) ? null : v;
  if (f.kind === "number") { const m = /^(-?)([0-9]{1,12})(?:[.,]([0-9]{1,4}))?$/.exec(v); return m ? `${/[1-9]/.test(v) ? m[1] : ""}${m[2].replace(/^0+(?=\d)/, "")}${m[3] ? `.${m[3]}` : ""}` : null; }
  if (f.kind === "date") { const at = /^\d{4}-\d{2}-\d{2}$/.test(v) && v >= "1900-01-01" && v <= "2100-12-31" ? new Date(`${v}T00:00:00Z`) : null; return at && !Number.isNaN(at.getTime()) && at.toISOString().slice(0, 10) === v ? v : null; }
  return (JSON.parse(f.options) as string[]).includes(v) ? v : null;
}
/** A change of the fields: what they were, what they are now, and the number that the next one brings back. */
const fieldChange = (action: string, keys: string[], run: (ctx: Context, args: Args) => void) => ({ write: true, route: ["POST", FIELDS_PATH] as const, roles: ["admin", "manager"] as const, run(ctx: Context, args: Args) {
  only(args, [...keys, "revision"], "Unexpected field action"); if (!isRevision(args.revision)) refuse("22023", "Invalid revision"); if (fieldsRevision(ctx) !== args.revision) refuse("40001", "Fields changed");
  const before = fieldsOf(ctx); run(ctx, args); ctx.store.setMeta("client_fields_revision", String(fieldsRevision(ctx) + 1)); const after = allFields(ctx); event(ctx, action, "client_fields", "fields", before, after.fields, ctx.id); return { action, ...after };
} });
const room = (ctx: Context) => { if (ctx.store.one<{ n: number }>("select count(*) n from client_fields where archived = 0")!.n >= FIELDS) refuse("22023", "Field capacity reached"); };
const alone = (ctx: Context, label: string, id: string) => { if (ctx.store.all<Field>("select * from client_fields where archived = 0 and id <> ?", id).some((f) => f.label.toLowerCase() === label.toLowerCase())) refuse("23505", "Repeated field"); };
const touch = (ctx: Context, id: string, archived: boolean) => ctx.store.run("update client_fields set archived = ?, updated_at = ? where id = ?", archived ? 1 : 0, ctx.now, id);

// ---- What is kept of one client
function extrasOf(ctx: Context, id: string) {
  return { revision: ctx.store.one<{ revision: number }>("select revision from client_extras where client_id = ?", id)?.revision ?? 0, values: ctx.store.all<{ fieldId: string; value: string }>("select v.field_id fieldId, v.value from client_field_values v join client_fields f on f.id = v.field_id where v.client_id = ? order by f.position, f.id", id),
    channels: ctx.store.all<Channel>("select * from client_channels where client_id = ? order by position", id).map((c) => ({ id: c.id, kind: c.kind, value: c.value, label: c.label })) };
}
const moved = (ctx: Context, id: string) => ctx.store.run("insert into client_extras(client_id, revision, updated_at) values(?, 1, ?) on conflict(client_id) do update set revision = revision + 1, updated_at = excluded.updated_at", id, ctx.now);
const addChannel = (ctx: Context, client: string, c: Added, position: number) => ctx.store.insert("client_channels", { client_id: client, id: crypto.randomUUID(), kind: c.kind, value: c.value, value_key: c.key, label: c.label, position });
/** Only the fields that are named change; the others, and those put away, stay. */
function writeExtras(ctx: Context, id: string, { values, channels }: Extras): void {
  for (const [field, value] of Object.entries(values)) { ctx.store.run("delete from client_field_values where client_id = ? and field_id = ?", id, field); if (value) ctx.store.insert("client_field_values", { client_id: id, field_id: field, value }); }
  ctx.store.run("delete from client_channels where client_id = ?", id); channels.forEach((c, n) => addChannel(ctx, id, c, n)); moved(ctx, id);
}
/** What arrives of one client, checked against their own phone and e-mail. */
function extras(ctx: Context, c: Client, said: unknown, list: unknown): Extras {
  if (!isObject(said) || !Array.isArray(list) || list.length > CHANNELS) return refuse("22023", "Invalid customer extras"); const values: Record<string, string> = {}, channels: Added[] = [], seenKeys = new Set([`email:${emailKey(c.email)}`, `phone:${phoneKey(c.phone)}`]);
  for (const [k, v] of Object.entries(said)) { const f = fieldOf(ctx, uuid(k, "Invalid field")); if (!f || f.archived) return refuse("40001", "Field unavailable"); if (v !== null && typeof v !== "string") return refuse("22023", "Invalid field value"); values[k] = canon(f, v) ?? refuse("22023", `Invalid field value ${f.id}`); }
  for (const one of list) {
    if (!isObject(one) || Object.keys(one).sort().join() !== "kind,label,value" || (one.kind !== "phone" && one.kind !== "email") || typeof one.value !== "string" || typeof one.label !== "string") return refuse("22023", "Invalid channel");
    const key = channelKey(one.kind, one.value), label = btrim(one.label); if (key === null || size(label) > 30 || CONTROL.test(label)) return refuse("22023", "Check the channel"); if (seenKeys.has(`${one.kind}:${key}`)) refuse("22023", "Repeated channel"); seenKeys.add(`${one.kind}:${key}`); channels.push({ kind: one.kind, value: btrim(one.value), key, label });
  }
  return { values, channels };
}

// ---- A list from a file
const TEXTS = ["name", "email", "phone", "identification", "tradeName", "group", "address", "notes"] as const;
function rowOf(r: unknown) {
  if (!isObject(r) || Object.keys(r).some((k) => k !== "tags" && !(TEXTS as readonly string[]).includes(k)) || TEXTS.some((k) => k in r && typeof r[k] !== "string")) return refuse("22023", "Invalid contact row");
  const text = (k: (typeof TEXTS)[number]) => btrim((r[k] as string | undefined) ?? ""), row = { name: text("name"), email: text("email"), phone: text("phone"), identification: text("identification").replace(/[^0-9]/g, ""), tradeName: text("tradeName"), group: text("group"), address: text("address"), notes: text("notes"), tags: [] as string[] }, issues: string[] = [];
  if (!row.name) issues.push("name_required"); else if (size(row.name) > 160 || CONTROL.test(row.name)) issues.push("name_invalid");
  if (row.email && (size(row.email) > 254 || !EMAIL.test(row.email))) issues.push("email_invalid"); if (size(row.phone) > 30) issues.push("phone_invalid"); if (row.identification.length > 12) issues.push("identification_invalid");
  if (size(row.tradeName) > 160 || size(row.group) > 80 || size(row.address) > 500 || size(row.notes) > 2000) issues.push("too_long"); const tags = tagList(r.tags); if (tags === null) issues.push("tags_invalid"); else row.tags = tags; return { row, issues };
}
const counted = (rows: Row[]) => { const n = (s: string) => rows.filter((r) => r.status === s).length; return { total: rows.length, new: n("new"), duplicate: n("duplicate"), duplicateInFile: n("duplicate_in_file"), invalid: n("invalid") }; };
/** Each row of a file: whether it is somebody new, one that is there, one that is twice in the file, or one that cannot be. */
function preview(ctx: Context, list: unknown): Row[] {
  if (!Array.isArray(list) || !list.length || list.length > 500) return refuse("22023", "Invalid contact rows"); const byEmail = new Map<string, Person & { n: number }>(), byPhone = new Map<string, Person & { n: number }>(), mails = new Set<string>(), phones = new Set<string>();
  ctx.store.all<Person>("select id, name, email, phone, archived from clients order by archived, position").forEach((c, n) => { const e = emailKey(c.email), p = phoneKey(c.phone); if (e !== null && !byEmail.has(e)) byEmail.set(e, { ...c, n }); if (p !== null && !byPhone.has(p)) byPhone.set(p, { ...c, n }); });
  return list.map((one, index): Row => {
    const { row, issues } = rowOf(one), e = emailKey(row.email), p = phoneKey(row.phone); if (issues.length) return { index, status: "invalid", issues, row, match: null };
    const [found] = [e === null ? undefined : byEmail.get(e), p === null ? undefined : byPhone.get(p)].filter((c) => c !== undefined).sort((a, b) => a.n - b.n);
    if (found) return { index, status: "duplicate", issues, row, match: { id: found.id, name: found.name, by: e !== null && emailKey(found.email) === e ? "email" : "phone" } };
    if ((e !== null && mails.has(e)) || (p !== null && phones.has(p))) return { index, status: "duplicate_in_file", issues, row, match: null };
    if (e !== null) mails.add(e); if (p !== null) phones.add(p); return { index, status: "new", issues, row, match: null };
  });
}
/** The other phones and e-mails and the fields that come with each row. */
function rowExtras(ctx: Context, rows: unknown, list: unknown): (Extras & { issues: string[] })[] {
  if (!Array.isArray(rows) || !Array.isArray(list) || rows.length !== list.length) return refuse("22023", "Invalid import extras"); const bad = () => refuse("22023", "Invalid import extras"), all = new Map(ctx.store.all<Field>("select * from client_fields where archived = 0").map((f) => [f.id, f]));
  return list.map((e, n) => {
    if (!isObject(e) || Object.keys(e).sort().join() !== "emails,fields,phones" || !isObject(e.fields) || !Array.isArray(e.phones) || !Array.isArray(e.emails) || e.phones.length > 3 || e.emails.length > 3) return bad(); const issues: string[] = [], values: Record<string, string> = {}, channels: Added[] = [], known = new Set<string>(), own = rows[n] as { email?: string; phone?: string };
    for (const [k, v] of Object.entries(e.fields)) { const f = all.get(uuid(k, "Invalid field")) ?? refuse("40001", "Fields changed"); if (typeof v !== "string") return bad(); const value = canon(f, v); if (value === null) issues.push(`custom_invalid:${f.label}`); else if (value) values[k] = value; }
    for (const kind of ["phone", "email"] as const) for (const said of (kind === "phone" ? e.phones : e.emails) as unknown[]) {
      if (typeof said !== "string") return bad(); const value = btrim(said); if (!value) continue; const key = channelKey(kind, value); if (key === null) { issues.push(`${kind}_extra_invalid`); continue; }
      // As the database does it: another one is only kept beside a first one of the same kind.
      const first = kind === "email" ? emailKey(own.email ?? "") : phoneKey(own.phone ?? ""); if (first !== null && !known.has(kind + key) && key !== first) { known.add(kind + key); channels.push({ kind, value, key, label: "" }); }
    }
    return { issues, values, channels };
  });
}
/** Besides, whoever has that phone or that e-mail as another of theirs is there already. */
function previewWith(ctx: Context, rows: Row[], more: (Extras & { issues: string[] })[]): Row[] {
  const others = new Map<string, { id: string; name: string }>(); for (const c of ctx.store.all<Channel & { name: string }>("select h.kind, h.value_key, h.client_id, c.name from client_channels h join clients c on c.id = h.client_id order by c.archived, c.position")) if (!others.has(c.kind + c.value_key)) others.set(c.kind + c.value_key, { id: c.client_id, name: c.name });
  return rows.map((r, n) => {
    let { status, match } = r; const { issues } = more[n];
    if (status === "new") for (const [kind, key] of [["email", emailKey(r.row.email)], ["phone", phoneKey(r.row.phone)]] as const) { const c = key === null ? undefined : others.get(kind + key); if (c && status === "new") { status = "duplicate"; match = { ...c, by: kind }; } }
    if (status !== "invalid" && issues.length) { status = "invalid"; match = null; } return { ...r, status, match, issues: [...r.issues, ...issues] };
  });
}
type File = { revision: unknown; fileName: unknown; format: unknown };
/** The new ones go in; the rest is only counted. */
function bring(ctx: Context, { revision, fileName, format }: File, rows: Row[]) {
  if (!isRevision(revision)) return refuse("22023", "Invalid revision"); if (!isPlain(fileName, 16_000) || !btrim(fileName) || size(btrim(fileName)) > 160 || (format !== "csv" && format !== "vcard")) return refuse("22023", "Invalid import file");
  const news = rows.filter((r) => r.status === "new").map((r) => ({ id: crypto.randomUUID() as string, r })), counts = counted(rows); seen(ctx, revision);
  const now = news.length ? put(ctx, news.map(({ id, r: { row } }) => ({ id, name: row.name, email: row.email, phone: row.phone, notes: row.notes, archived: false, identification: missing(row.identification), tradeName: missing(row.tradeName), group: missing(row.group), address: missing(row.address) }))) : revision;
  for (const { id, r } of news) { for (const t of r.row.tags) tag(ctx, id, t); event(ctx, "import", "client", id, null, r.row, ctx.id); }
  const ids = news.map((n) => n.id); ctx.store.insert("client_imports", { id: ctx.id, file_name: btrim(fileName), format, total: counts.total, created: ids.length, skipped: counts.total - ids.length, created_ids: JSON.stringify(ids), at: ctx.now });
  return { answer: { action: "import", revision: now, created: ids.length, createdIds: ids, counts }, news };
}

// ---- Two that are the same person
/** What is written of a client in each place, with the name that the screens know: what cannot go to another client. */
const OF: [string, string][] = [["pro_client_activity", "select count(*) n from contacts where client_id = ?"], ["pro_client_entries", "select count(*) n from entries where client_id = ? and job_id is not null"], ["pro_invoice_drafts", "select count(*) n from charges where client_id = ?"], ["pro_invoice_payments", "select count(*) n from entries where client_id = ? and job_id is null"], ["pro_private_estimates", "select count(*) n from quotes where client_id = ?"]];
const many = (ctx: Context, text: string, id: string) => ctx.store.one<{ n: number }>(text, id)!.n;
/** Of how many things of the business somebody is: their jobs one by one, and each other kind of thing once. */
const records = (ctx: Context, id: string) => { const jobs = many(ctx, "select count(*) n from jobs where client_id = ?", id); return jobs + [jobs, ...OF.map(([, text]) => many(ctx, text, id)), ...["leads", "client_channels", "client_field_values", "client_extras"].map((t) => many(ctx, `select count(*) n from ${t} where client_id = ?`, id))].filter((n) => n > 0).length; };
type Blocker = { kind: string; table?: string; count?: number; id?: string; name?: string; reason?: string };
/** What does not let a client be joined to another: money, charges and quotes stay with whom they were agreed. */
function blockers(ctx: Context, id: string): Blocker[] {
  const { store } = ctx, all: Blocker[] = OF.flatMap(([name, text]) => { const count = many(ctx, text, id); return count ? [{ kind: "table", table: name, count }] : []; });
  for (const j of store.all<{ id: string; client_name: string; agreed: number; entries: number; costs: number }>("select id, client_name, exists(select 1 from requests where job_id = j.id) or exists(select 1 from lead_jobs where job_id = j.id) or exists(select 1 from quote_jobs where job_id = j.id) agreed, exists(select 1 from entries where job_id = j.id) entries, exists(select 1 from job_costs where job_id = j.id) costs from jobs j where client_id = ? order by position", id))
    if (j.agreed || j.entries || j.costs) all.push({ kind: "work", id: j.id, name: j.client_name, reason: !j.agreed && j.entries ? "entries" : "locked" });
  const leads = store.all<{ id: string }>("select l.id from leads l join lead_jobs j on j.lead_id = l.id where l.client_id = ?", id); for (const l of leads) all.push({ kind: "lead", id: l.id }); return leads.length ? [...all, { kind: "lead_other", count: leads.length }] : all;
}
function duplicates(ctx: Context) {
  const by = { email: new Map<string, Person[]>(), phone: new Map<string, Person[]>() }; for (const c of ctx.store.all<Person>("select id, name, email, phone, archived from clients where archived = 0 order by position")) for (const [kind, key] of [["email", emailKey(c.email)], ["phone", phoneKey(c.phone)]] as const) if (key !== null) by[kind].set(key, [...(by[kind].get(key) ?? []), c]);
  return (["email", "phone"] as const).flatMap((kind) => [...by[kind]].filter(([, all]) => all.length > 1).sort(([a], [b]) => (a < b ? -1 : 1)).map(([key, all]) => ({ by: kind, key, all }))).slice(0, 50).map(({ by: kind, key, all }) => ({ by: kind, key, clients: all.map((c) => ({ id: c.id, name: c.name, email: c.email, phone: c.phone, records: records(ctx, c.id) })) }));
}

const PATH = "/api/pro/client-contacts", FIELDS_PATH = `${PATH}/fields`, READ = ["GET", PATH] as const, WRITE = ["POST", PATH] as const, READ_FIELDS = ["GET", FIELDS_PATH] as const, WRITE_FIELDS = ["POST", FIELDS_PATH] as const;
/** The whole list at once is for whoever may see what things cost. */
const whole = (ctx: Context) => { if (!internal(ctx)) refuse("42501", "Forbidden"); };
export const clientbook = commands({
  "clientbook.read": { write: false, route: READ, run(ctx, args) {
    only(args, [], "Invalid query"); const { store } = ctx, tags: Record<string, string[]> = {}; for (const t of store.all<{ client_id: string; tag: string }>("select client_id, tag from client_tags order by client_id, key")) (tags[t.client_id] ??= []).push(t.tag);
    return { revision: workspaceRevision(ctx), tags, tagCounts: store.all("select min(t.tag) tag, count(*) count from client_tags t join clients c on c.id = t.client_id where c.archived = 0 group by t.key order by t.key"),
      merges: store.all<{ merged_id: string; kept_id: string; merged_name: string; at: number }>("select * from client_merges order by at desc limit 100").map((m) => ({ mergedId: m.merged_id, keptId: m.kept_id, mergedName: m.merged_name, at: iso(m.at) })),
      imports: store.all<{ id: string; file_name: string; format: string; total: number; created: number; skipped: number; at: number }>("select * from client_imports order by at desc limit 10").map((i) => ({ id: i.id, fileName: i.file_name, format: i.format, total: i.total, created: i.created, skipped: i.skipped, at: iso(i.at) })), duplicates: duplicates(ctx) };
  } },
  "clientbook.export": { write: false, route: READ, run(ctx, args) {
    only(args, ["archived", "group", "tag"], "Invalid export filter"); whole(ctx); const { archived } = args, wanted = btrim((args.tag as string | null) ?? "").toLowerCase(), group = btrim((args.group as string | null) ?? "").toLowerCase(); if (size(wanted) > 40 || size(group) > 80 || typeof archived !== "boolean") return refuse("22023", "Invalid export filter");
    const tags = new Map<string, string[]>(), into = new Map(ctx.store.all<{ merged_id: string; kept_id: string }>("select merged_id, kept_id from client_merges").map((m) => [m.merged_id, m.kept_id])); for (const t of ctx.store.all<{ client_id: string; tag: string }>("select client_id, tag from client_tags order by key")) tags.set(t.client_id, [...(tags.get(t.client_id) ?? []), t.tag]);
    return ctx.store.all<Client>("select * from clients where archived <= ? order by position", archived ? 1 : 0).filter((c) => (!wanted || tags.get(c.id)?.some((t) => t.toLowerCase() === wanted)) && (!group || btrim(c.grouping ?? "").toLowerCase() === group)).slice(0, LISTED)
      .map((c) => ({ id: c.id, name: c.name, email: c.email, phone: c.phone, identification: c.identification ?? "", tradeName: c.trade_name ?? "", group: c.grouping ?? "", address: c.address ?? "", notes: c.notes, archived: c.archived === 1, tags: tags.get(c.id) ?? [], mergedInto: into.get(c.id) ?? null }));
  } },
  "clientbook.preview": { write: false, route: WRITE, run(ctx, args) { only(args, ["rows"], "Invalid contact rows"); const rows = preview(ctx, args.rows); return { rows, counts: counted(rows) }; } },
  "clientbook.import": { write: true, route: WRITE, run(ctx, args) { only(args, ["fileName", "format", "revision", "rows"], "Unexpected contact fields"); return bring(ctx, args as File, preview(ctx, args.rows)).answer; } },
  "clientbook.tags": { write: true, route: WRITE, run(ctx, args) {
    only(args, ["clientId", "tags"], "Unexpected contact fields"); const { id } = clientOf(ctx, args.clientId), next = tagList(args.tags) ?? refuse("22023", "Invalid tags"), before = tagsOf(ctx, id); ctx.store.run("delete from client_tags where client_id = ?", id); for (const t of next) tag(ctx, id, t);
    const tags = tagsOf(ctx, id); event(ctx, "tags", "client", id, before, tags, ctx.id); return { action: "tags", clientId: id, tags };
  } },
  /** Of all the clients at once. */
  "clientbook.rename_tag": { write: true, route: WRITE, run(ctx, args) {
    only(args, ["name", "tag"], "Invalid tag"); const [old] = tagList([args.tag]) ?? refuse("22023", "Invalid tag"), [name] = tagList([args.name]) ?? refuse("22023", "Invalid tag"), from = old.toLowerCase(), to = name.toLowerCase(), { store } = ctx;
    if (from !== to) store.run("delete from client_tags where key = ?1 and client_id in (select client_id from client_tags where key = ?2)", from, to); const affected = tagged(ctx, from); store.run("update client_tags set tag = ?, key = ? where key = ?", name, to, from); return { ok: true, affected };
  } },
  "clientbook.delete_tag": { write: true, route: WRITE, run(ctx, args) { only(args, ["tag"], "Invalid tag"); const [old] = tagList([args.tag]) ?? refuse("22023", "Invalid tag"); const affected = tagged(ctx, old.toLowerCase()); ctx.store.run("delete from client_tags where key = ?", old.toLowerCase()); return { ok: true, affected }; } },
  "clientbook.blockers": { write: false, route: WRITE, run(ctx, args) { only(args, ["id"], "Invalid customer"); return { blockers: blockers(ctx, clientOf(ctx, args.id).id) }; } },
  /** The second is put away, and what may go to the first goes. */
  "clientbook.merge": { write: true, route: WRITE, run(ctx, args) {
    only(args, ["keepId", "mergeId", "revision"], "Unexpected contact fields"); const { keepId, mergeId, revision } = args, { store, now } = ctx; if (!isRevision(revision)) return refuse("22023", "Invalid revision"); if (typeof keepId !== "string" || typeof mergeId !== "string" || keepId === mergeId) return refuse("22023", "Choose two customers");
    const keep = clientOf(ctx, keepId), dup = clientOf(ctx, mergeId); if (keep.archived || dup.archived || store.one("select 1 x from client_merges where merged_id in (?, ?)", keep.id, dup.id)) refuse("40001", "Customers changed"); if (blockers(ctx, dup.id).length) refuse("22023", "Customer to archive has records"); seen(ctx, revision);
    store.run("update jobs set client_id = ?, client_name = ?, updated_at = ? where client_id = ?", keep.id, keep.name, now, dup.id); store.run("update leads set client_id = ? where client_id = ?", keep.id, dup.id);
    const mine = rowOfClient(keep), theirs = rowOfClient(dup), a = btrim(keep.notes), b = btrim(dup.notes), kept: ClientRow = { ...mine, email: btrim(keep.email) ? keep.email : dup.email, phone: btrim(keep.phone) ? keep.phone : dup.phone, identification: mine.identification ?? theirs.identification, tradeName: mine.tradeName ?? theirs.tradeName, group: mine.group ?? theirs.group, address: mine.address ?? theirs.address, notes: [...(!b || keep.notes.includes(b) ? keep.notes : a ? `${keep.notes}\n${dup.notes}` : dup.notes)].slice(0, 2000).join("") }, before = tagsOf(ctx, keep.id);
    const next = put(ctx, [kept, { ...theirs, archived: true }]); if (before.length < 10) for (const t of tagsOf(ctx, dup.id)) tag(ctx, keep.id, t);
    // Their fields that this one does not have, and their phones and e-mails while there is room.
    let more = false; for (const v of store.all<{ field_id: string; value: string }>("select field_id, value from client_field_values where client_id = ?", dup.id)) if (!store.one("select 1 x from client_field_values where client_id = ? and field_id = ?", keep.id, v.field_id)) { store.insert("client_field_values", { client_id: keep.id, field_id: v.field_id, value: v.value }); more = true; }
    const there = store.all<Channel>("select * from client_channels where client_id = ?", keep.id), known = new Set([`email${channelKey("email", kept.email)}`, `phone${channelKey("phone", kept.phone)}`, ...there.map((c) => c.kind + c.value_key)]); let n = there.length;
    for (const c of [...(["email", "phone"] as const).map((kind) => ({ kind, value: dup[kind], key: channelKey(kind, dup[kind]), label: "" })), ...store.all<Channel>("select * from client_channels where client_id = ? order by position", dup.id).map((h) => ({ kind: h.kind, value: h.value, key: h.value_key as string | null, label: h.label }))]) if (c.key !== null && n < CHANNELS && !known.has(c.kind + c.key)) { addChannel(ctx, keep.id, { ...c, value: btrim(c.value), key: c.key }, n++); known.add(c.kind + c.key); more = true; }
    if (more) moved(ctx, keep.id); store.insert("client_merges", { merged_id: dup.id, kept_id: keep.id, id: ctx.id, merged_name: dup.name, at: now });
    event(ctx, "merge_keep", "client", keep.id, { ...mine, tags: before }, { ...kept, tags: tagsOf(ctx, keep.id), mergedFrom: dup.id }, ctx.id); event(ctx, "merge_archive", "client", dup.id, theirs, { ...theirs, archived: true, mergedInto: keep.id }, ctx.id); return { action: "merge", revision: next, keepId: keep.id, mergeId: dup.id };
  } },

  "clientfields.read": { write: false, route: READ_FIELDS, run(ctx, args) { only(args, [], "Invalid query"); return allFields(ctx); } },
  "clientfields.save": fieldChange("field_save", ["id", "kind", "label", "options"], (ctx, args) => {
    const id = uuid(args.id, "Invalid field id"), { kind } = args; if (typeof args.label !== "string" || !Array.isArray(args.options) || typeof kind !== "string" || !["text", "number", "date", "select"].includes(kind)) return refuse("22023", "Invalid field"); const label = btrim(args.label), options: string[] = []; if (!label || size(label) > 60 || CONTROL.test(label)) refuse("22023", "Invalid field label");
    for (const said of args.options as unknown[]) { const o = typeof said === "string" ? btrim(said) : ""; if (!o || size(o) > 60 || CONTROL.test(o) || options.some((x) => x.toLowerCase() === o.toLowerCase())) refuse("22023", "Invalid option"); options.push(o); } if ((kind === "select") !== options.length > 0 || options.length > 20) refuse("22023", "Invalid options");
    alone(ctx, label, id); const f = fieldOf(ctx, id), { store, now } = ctx; if (!f) { room(ctx); return store.insert("client_fields", { id, label, kind, options: JSON.stringify(options), position: (store.one<{ last: number | null }>("select max(position) last from client_fields")!.last ?? -1) + 1, created_at: now, updated_at: now }); }
    if (f.archived) refuse("40001", "Archived field"); const used = store.all<{ value: string }>("select distinct value from client_field_values where field_id = ?", id); if (f.kind !== kind && used.length) refuse("22023", "Field kind in use"); if (kind === "select" && used.some((v) => !options.includes(v.value))) refuse("22023", "Option in use");
    store.run("update client_fields set label = ?, kind = ?, options = ?, updated_at = ? where id = ?", label, kind, JSON.stringify(options), now, id);
  }),
  "clientfields.archive": fieldChange("field_archive", ["id"], (ctx, args) => { const f = fieldOf(ctx, uuid(args.id, "Invalid field id")) ?? refuse("P0002", "Field unavailable"); if (f.archived) refuse("40001", "Field changed"); touch(ctx, f.id, true); }),
  "clientfields.restore": fieldChange("field_restore", ["id"], (ctx, args) => { const f = fieldOf(ctx, uuid(args.id, "Invalid field id")) ?? refuse("P0002", "Field unavailable"); if (!f.archived) refuse("40001", "Field changed"); room(ctx); alone(ctx, f.label, f.id); touch(ctx, f.id, false); }),
  "clientfields.reorder": fieldChange("field_reorder", ["ids"], (ctx, args) => {
    if (!Array.isArray(args.ids)) return refuse("22023", "Invalid order"); const ids = args.ids.map((id) => uuid(id, "Invalid order")), all = ctx.store.all<Field>("select * from client_fields order by position, id"), live = all.filter((f) => !f.archived); if (new Set(ids).size !== ids.length || !ids.length || ids.length !== live.length || live.some((f) => !ids.includes(f.id))) refuse("40001", "Fields changed");
    [...ids, ...all.filter((f) => f.archived).map((f) => f.id)].forEach((id, n) => ctx.store.run("update client_fields set position = ?, updated_at = ? where id = ?", n < ids.length ? n : n + 1, ctx.now, id));
  }),

  "clientextras.read": { write: false, route: READ_FIELDS, run(ctx, args) { only(args, ["id"], "Invalid query"); const { id } = clientOf(ctx, args.id); return { clientId: id, ...extrasOf(ctx, id), history: ctx.store.all<{ id: string; at: number; person_name: string; action: string; before: string | null; after: string }>("select id, at, person_name, action, before, after from events where entity = 'client_fields' and entity_id = ? order by n desc limit 20", id).map((e) => ({ actionId: e.id, action: e.action, actorName: e.after.includes('"main":') ? "" : e.person_name, at: iso(e.at), before: e.before === null ? null : (JSON.parse(e.before) as unknown), after: JSON.parse(e.after) as unknown })) }; } },
  "clientextras.export": { write: false, route: READ_FIELDS, run(ctx, args) {
    only(args, [], "Invalid query"); whole(ctx); return { fields: fieldsOf(ctx).filter((f) => !f.archived).map(({ id, label, kind }) => ({ id, label, kind })), items: Object.fromEntries(ctx.store.all<{ id: string }>(`select client_id id from client_field_values union select client_id from client_channels limit ${LISTED}`).map(({ id }) => [id, extrasOf(ctx, id)])) };
  } },
  "clientextras.save": { write: true, route: WRITE_FIELDS, run(ctx, args) {
    only(args, ["channels", "clientId", "revision", "values"], "Unexpected field action"); if (!isRevision(args.revision)) refuse("22023", "Invalid revision"); const c = clientOf(ctx, args.clientId), before = extrasOf(ctx, c.id); if (before.revision !== args.revision) refuse("40001", "Customer details changed");
    writeExtras(ctx, c.id, extras(ctx, c, args.values, args.channels)); const after = extrasOf(ctx, c.id); event(ctx, "extras_save", "client_fields", c.id, before, after, ctx.id); return { action: "extras_save", clientId: c.id, ...after };
  } },
  "clientextras.preview": { write: false, route: WRITE_FIELDS, run(ctx, args) { only(args, ["extras", "rows"], "Invalid import extras"); const rows = previewWith(ctx, preview(ctx, args.rows), rowExtras(ctx, args.rows, args.extras)); return { rows, counts: counted(rows) }; } },
  "clientextras.import": { write: true, route: WRITE_FIELDS, run(ctx, args) {
    only(args, ["extras", "fileName", "format", "revision", "rows"], "Unexpected import fields"); const first = preview(ctx, args.rows), more = rowExtras(ctx, args.rows, args.extras), rows = previewWith(ctx, first, more), list = args.rows as unknown[], going = rows.filter((r, n) => r.status === first[n].status); let written = 0;
    if (!going.length) { if (workspaceRevision(ctx) !== args.revision) refuse("40001", "Customers changed"); return { action: "import", revision: args.revision, created: 0, createdIds: [], withExtras: 0, counts: counted(rows) }; }
    const { answer, news } = bring(ctx, args as File, preview(ctx, going.map((r) => list[r.index])));
    for (const { id, r } of news) { const e = more[going[r.index].index]; if (!Object.keys(e.values).length && !e.channels.length) continue; writeExtras(ctx, id, e); event(ctx, "import", "client_fields", id, null, extrasOf(ctx, id), ctx.id); written++; }
    return { ...answer, withExtras: written, counts: counted(rows) };
  } },
  /** One of their other phones or e-mails is the first now, and the first is one of the others. */
  "clientextras.promote": { write: true, route: ["POST", `${PATH}/promote-channel`], run(ctx, args) {
    only(args, ["channelId", "clientId"], "Unexpected channel fields"); const c = clientOf(ctx, args.clientId), h = ctx.store.one<Channel>("select * from client_channels where client_id = ? and id = ?", c.id, uuid(args.channelId)) ?? refuse("P0002", "Channel unavailable"); if (c.archived) refuse("40001", "Customer changed");
    const old = c[h.kind], key = channelKey(h.kind, old), revision = put(ctx, [{ ...rowOfClient(c), [h.kind]: h.value }]); ctx.store.run("delete from client_channels where client_id = ? and id = ?", c.id, h.id); if (key !== null) addChannel(ctx, c.id, { kind: h.kind, value: btrim(old), key, label: h.label }, h.position);
    moved(ctx, c.id); event(ctx, "extras_save", "client_fields", c.id, { kind: h.kind, main: old }, { kind: h.kind, main: h.value }, ctx.id); return { action: "channel_promote", clientId: c.id, kind: h.kind, revision };
  } },
});
