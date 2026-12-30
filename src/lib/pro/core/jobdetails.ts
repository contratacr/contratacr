import { projectColors, projectVatCodes, PROJECT_BUDGET_MAX_CENTS, PROJECT_CODE, PROJECT_TAG_LIMIT } from "../project-details";
import { commands, event, type Args, type Context } from "./command";
import { refuse } from "./errors";
import { btrim, isRevision, omit, only, size, uuid } from "./input";
import { iso } from "./store";
import { jobFor, statusOf } from "./work";

// What a business writes down about a job besides its hours and its money (pro_project_details_*): colour, type, code, addresses and tags, with the types and the tags of
// the business. The types of the start are rows from the first day: the database makes them up until one of them is used.

const MOST_TYPES = 50, MOST_TAGS = 200, SHOWN = 20;
type Row = { job_id: string; color: string | null; type_id: string | null; code: string | null; budget_cents: number | null; address: string | null; billing_address: string | null; shipping_address: string | null; vat_code: string | null; revision: number; updated_at: number };
type Type = { id: string; system_key: string | null; name: string | null; position: number; archived: number };
type Tag = { id: string; name: string };
const EMPTY: Omit<Row, "job_id" | "updated_at"> = { color: null, type_id: null, code: null, budget_cents: null, address: null, billing_address: null, shipping_address: null, vat_code: null, revision: 0 };

const rowOf = (ctx: Context, job: string) => ctx.store.one<Row>("select * from job_details where job_id = ?", job);
const typeOf = (ctx: Context, id: string) => ctx.store.one<Type>("select * from job_types where id = ?", id);
const tagOf = (ctx: Context, id: string) => ctx.store.one<Tag>("select id, name from job_tags where id = ?", id);
const tagsNow = (ctx: Context) => ctx.store.all<Tag>("select id, name from job_tags");
export const tagsOf = (ctx: Context, job: string) => ctx.store.all<Tag>("select g.id, g.name from job_tag_links l join job_tags g on g.id = l.tag_id where l.job_id = ? order by l.position", job);
function detailOf(ctx: Context, job: string) {
  const row = rowOf(ctx, job), d = row ?? EMPTY;
  return {
    workId: job, color: d.color, typeId: d.type_id, code: d.code, budgetCents: d.budget_cents, address: d.address, billingAddress: d.billing_address, shippingAddress: d.shipping_address,
    billingSameAsAddress: d.billing_address === null, shippingSameAsAddress: d.shipping_address === null, effectiveBillingAddress: d.billing_address ?? d.address, effectiveShippingAddress: d.shipping_address ?? d.address,
    defaultVatCode: d.vat_code, tags: tagsOf(ctx, job), revision: d.revision, updatedAt: row ? iso(row.updated_at) : null,
  };
}

// ---- The types and the tags of the business. They have one revision for all.
const catalogRevision = (ctx: Context) => Number(ctx.store.meta("job_catalog_revision") ?? 0);
const setRevision = (ctx: Context, n: number) => ctx.store.setMeta("job_catalog_revision", String(n));
export function catalogOf(ctx: Context) {
  const { store } = ctx, uses = (text: string) => new Map(store.all<{ id: string; n: number }>(text).map((r) => [r.id, r.n]));
  const typed = uses("select type_id id, count(*) n from job_details where type_id is not null group by type_id"), tagged = uses("select tag_id id, count(*) n from job_tag_links group by tag_id");
  const low = (t: Tag) => t.name.toLowerCase();
  return {
    revision: catalogRevision(ctx),
    types: store.all<Type>("select * from job_types order by position, id").map((t) => ({ id: t.id, systemKey: t.system_key, name: t.name, archived: t.archived === 1, projectCount: typed.get(t.id) ?? 0 })),
    tags: tagsNow(ctx).sort((a, b) => (low(a) < low(b) ? -1 : low(a) > low(b) ? 1 : a.id < b.id ? -1 : 1)).map((t) => ({ id: t.id, name: t.name, projectCount: tagged.get(t.id) ?? 0 })),
  };
}
/** pro_pnd_text: without spaces around, and null when nothing is left. */
function text(v: unknown, max: number, lines: boolean): string | null {
  if (v === null || v === undefined) return null;
  if (typeof v !== "string") return refuse("22023", "Invalid text");
  const t = v.replace(/^[ \t\r\n]+|[ \t\r\n]+$/g, "");
  return size(t) > max || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(t) || (!lines && /[\r\n\t]/.test(t)) ? refuse("22023", "Invalid text") : t || null;
}
const nameOf = (v: unknown, max: number): string => text(v, max, false) ?? refuse("22023", "Missing text");
const oneOf = (all: readonly string[], v: unknown, message: string): string | null => (v === null ? null : typeof v === "string" && all.includes(v) ? v : refuse("22023", message));
const same = (a: string | null, b: string) => a !== null && a.toLowerCase() === b.toLowerCase();

const SEE = ["GET", "/api/pro/project-details"] as const, SAVE = ["POST", "/api/pro/project-details"] as const;
/** A change of the types or of the tags, over the ones that were seen. */
function catalogChange(ctx: Context, args: Args, keys: string[], action: string, work: () => { id: string; before: unknown; after: unknown }) {
  only(args, ["catalogRevision", ...keys], "Invalid details fields");
  if (!isRevision(args.catalogRevision)) refuse("22023", "Invalid number");
  const name = "name" in args ? nameOf(args.name, action === "tag_rename" ? 40 : 60) : null;
  if (name !== null) args = { ...args, name };
  if (catalogRevision(ctx) !== args.catalogRevision) refuse("40001", "Catalogue changed");
  const { id, before, after } = work();
  setRevision(ctx, catalogRevision(ctx) + 1);
  event(ctx, action, "job_catalog", id, before, after, ctx.id);
  return { catalog: catalogOf(ctx) };
}
function typeChange(ctx: Context, args: Args, action: string, keys: string[], patch: (t: Type) => Partial<Type>) {
  const id = uuid(args.typeId);
  return catalogChange(ctx, args, ["typeId", ...keys], action, () => {
    const t = typeOf(ctx, id) ?? refuse("P0002", "Unknown project type"), [[k, v]] = Object.entries(patch(t));
    ctx.store.run(`update job_types set ${k} = ? where id = ?`, v!, id);
    return { id, before: t, after: { ...t, [k]: v } };
  });
}
const shelf = (ctx: Context, args: Args, action: string, archived: 0 | 1) => typeChange(ctx, args, action, [], (t) => (t.archived === archived ? refuse("22023", "The type is that way already") : { archived }));

export const jobdetails = commands({
  "jobdetails.read": { write: false, route: SEE, run(ctx, args) {
    only(args, ["workId"], "Invalid details query");
    const j = jobFor(ctx, args.workId, "P0002"), { store } = ctx;
    const visit = store.one<{ t: string }>("select location_text t from requests where job_id = ? and location_kind = 'customer' order by updated_at desc, id desc limit 1", j.id), home = store.one<{ t: string | null }>("select address t from clients where id = ?", j.client_id);
    // Only a suggestion: where the visit is, or else where the client lives. It is not saved by itself.
    const suggested = btrim(visit?.t ?? "") || btrim(home?.t ?? "") || null;
    const history = store.all<{ action: string; at: number; before: string | null; after: string }>("select action, at, before, after from events where entity = 'job_details' and entity_id = ? order by n desc limit ?", j.id, SHOWN).map((e) => {
      const after = JSON.parse(e.after) as { actionId: string };
      return { actionId: after.actionId, action: e.action, at: iso(e.at), before: e.before === null ? null : (JSON.parse(e.before) as unknown), after: omit(after, "actionId") };
    });
    return { details: detailOf(ctx, j.id), history, catalog: catalogOf(ctx), project: { workId: j.id, name: j.service, client: j.client_name, status: statusOf(j), suggestedAddress: suggested && [...suggested].slice(0, 300).join("") } };
  } },
  "jobdetails.catalog": { write: false, route: SEE, run(ctx, args) { only(args, [], "Invalid details query"); return { catalog: catalogOf(ctx) }; } },
  "jobdetails.save": { write: true, route: SAVE, run(ctx, args) {
    only(args, ["address", "billingAddress", "budgetCents", "code", "color", "defaultVatCode", "revision", "shippingAddress", "tags", "typeId", "workId"], "Invalid details fields");
    const { store } = ctx, address = text(args.address, 300, true), code = text(args.code, 24, false), budget = args.budgetCents as number | null, typeId = args.typeId === null ? null : uuid(args.typeId), tags = args.tags;
    const other = (v: unknown) => { const t = text(v, 300, true); return t === address ? null : t; };
    const row = { color: oneOf(projectColors, args.color, "Invalid colour"), type_id: typeId, code, budget_cents: budget, address, billing_address: other(args.billingAddress), shipping_address: other(args.shippingAddress), vat_code: oneOf(projectVatCodes, args.defaultVatCode, "Invalid IVA code") };
    if (!isRevision(args.revision) || (code !== null && !PROJECT_CODE.test(code)) || (budget !== null && (!Number.isSafeInteger(budget) || budget < 0 || budget > PROJECT_BUDGET_MAX_CENTS)) || !Array.isArray(tags) || tags.length > PROJECT_TAG_LIMIT) return refuse("22023", "Invalid details");
    const names = tags.map((t) => nameOf(t, 40));
    if (new Set(names.map((n) => n.toLowerCase())).size !== names.length) refuse("22023", "Duplicated tag");
    const job = jobFor(ctx, args.workId).id, was = rowOf(ctx, job), before = was ? detailOf(ctx, job) : null;
    if ((was?.revision ?? 0) !== args.revision) refuse("40001", "Project details changed");
    if (typeId !== null) {
      const t = typeOf(ctx, typeId);
      if (!t || (t.archived && was?.type_id !== typeId)) refuse("22023", "Unknown project type");
      if (!catalogRevision(ctx)) setRevision(ctx, 1);
    }
    if (code !== null && store.one("select 1 x from job_details where job_id <> ? and upper(code) = upper(?)", job, code)) refuse("23505", "Project code already used");
    const all = tagsNow(ctx), made: Tag[] = [];
    const ids = names.map((name) => {
      const there = all.find((t) => same(t.name, name)); if (there) return there.id;
      if (all.length >= MOST_TAGS) refuse("54000", "Tag limit");
      const tag = { id: crypto.randomUUID(), name };
      store.insert("job_tags", tag); all.push(tag); made.push(tag);
      return tag.id;
    });
    if (was && (Object.keys(row) as (keyof typeof row)[]).every((k) => was[k] === row[k]) && before!.tags.map((t) => t.id).join() === ids.join()) refuse("22023", "No details changes");
    if (was) store.run(`update job_details set ${Object.keys(row).map((k) => `${k} = ?`).join(", ")}, revision = revision + 1, updated_at = ? where job_id = ?`, ...Object.values(row), ctx.now, job);
    else store.insert("job_details", { job_id: job, ...row, revision: 1, updated_at: ctx.now });
    link(ctx, job, ids);
    if (made.length) { setRevision(ctx, Math.max(catalogRevision(ctx), 1) + 1); event(ctx, "tags_created", "job_catalog", job, null, made); }
    const details = detailOf(ctx, job);
    event(ctx, "save", "job_details", job, before, { ...details, actionId: ctx.id }, ctx.id);
    return { details, catalog: catalogOf(ctx) };
  } },
  "jobtypes.create": { write: true, route: SAVE, run(ctx, args) {
    const id = uuid(args.id);
    return catalogChange(ctx, args, ["id", "name"], "type_create", () => {
      const { store } = ctx, name = nameOf(args.name, 60), all = store.all<Type>("select * from job_types");
      if (all.some((t) => t.id === id)) refuse("23505", "Type id already used");
      if (all.length >= MOST_TYPES) refuse("54000", "Type limit");
      if (all.some((t) => same(t.name, name))) refuse("22023", "Duplicated type");
      const type = { id, system_key: null, name, position: Math.max(0, ...all.map((t) => t.position)) + 1, archived: 0 };
      store.insert("job_types", type);
      return { id, before: null, after: type };
    });
  } },
  "jobtypes.rename": { write: true, route: SAVE, run: (ctx, args) => typeChange(ctx, args, "type_rename", ["name"], (t) => {
    const name = nameOf(args.name, 60);
    if (t.name === name) refuse("22023", "No catalogue changes");
    if (ctx.store.all<Type>("select * from job_types where id <> ?", t.id).some((x) => same(x.name, name))) refuse("22023", "Duplicated type");
    return { name };
  }) },
  "jobtypes.archive": { write: true, route: SAVE, run: (ctx, args) => shelf(ctx, args, "type_archive", 1) },
  "jobtypes.restore": { write: true, route: SAVE, run: (ctx, args) => shelf(ctx, args, "type_restore", 0) },
  "jobtags.rename": { write: true, route: SAVE, run(ctx, args) {
    const id = uuid(args.tagId);
    return catalogChange(ctx, args, ["name", "tagId"], "tag_rename", () => {
      const t = tagOf(ctx, id) ?? refuse("P0002", "Unknown tag"), name = nameOf(args.name, 40);
      if (t.name === name) refuse("22023", "No catalogue changes");
      if (tagsNow(ctx).some((x) => x.id !== id && same(x.name, name))) refuse("22023", "Duplicated tag");
      ctx.store.run("update job_tags set name = ? where id = ?", name, id);
      return { id, before: t, after: { id, name } };
    });
  } },
  /** It goes away from every job, and each one says so. */
  "jobtags.delete": { write: true, route: SAVE, run(ctx, args) {
    const id = uuid(args.tagId), { store } = ctx;
    return catalogChange(ctx, args, ["tagId"], "tag_delete", () => {
      const t = tagOf(ctx, id) ?? refuse("P0002", "Unknown tag");
      for (const { job_id: job } of store.all<{ job_id: string }>("select job_id from job_tag_links where tag_id = ? order by job_id", id)) {
        const before = detailOf(ctx, job);
        link(ctx, job, before.tags.map((x) => x.id).filter((x) => x !== id));
        store.run("update job_details set revision = revision + 1, updated_at = ? where job_id = ?", ctx.now, job);
        event(ctx, "tag_removed", "job_details", job, before, { ...detailOf(ctx, job), actionId: ctx.id });
      }
      store.run("delete from job_tags where id = ?", id);
      return { id, before: t, after: null };
    });
  } },
});
function link(ctx: Context, job: string, ids: string[]) {
  ctx.store.run("delete from job_tag_links where job_id = ?", job);
  ids.forEach((tag, n) => ctx.store.insert("job_tag_links", { job_id: job, tag_id: tag, position: n + 1 }));
}
