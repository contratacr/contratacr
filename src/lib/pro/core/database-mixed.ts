import { ACCOUNT, businessDatabase } from "./database";
import { byId, lastFirst, pageOf } from "./database-crew";
import { input, no, yes, type Db, type Json, type Result } from "./database-tools";
import { homeOf, livesThere, onItsWay, type Account } from "./place-today";

// The client of a route with some businesses in the database and others in their objects (docs/infra/negocio-en-objetos.md, section 5). What is of the business in which
// somebody works goes where that business is. What a person asked of others, or was given by them, goes where the business that has it is: the row of the database says of
// which one it is, also when it stayed behind, and one that is not in the database is looked for with the index. Never in the two.

type Kind = "request" | "quote" | "file" | "message_file" | "photo" | "job_code" | "team_code" | "crew" | "crew_code" | "crew_notice" | "file_notice";
/** Whose each thing is, in the database. */
const ROWS: Record<Kind, [table: string, column: string]> = {
  request: ["pro_appointment_requests", "id"], quote: ["pro_private_estimate_publications", "id"], file: ["pro_work_files", "id"], message_file: ["pro_work_message_files", "id"], photo: ["pro_work_delivery_photos", "id"],
  job_code: ["pro_work_client_invitations", "token_hash"], team_code: ["pro_company_invites", "token_sha256"], crew: ["pro_team_grants", "id"], crew_code: ["pro_team_invites", "token_sha256"], crew_notice: ["pro_team_task_notices", "id"], file_notice: ["pro_work_file_mention_notices", "id"],
};
/** `sure`: also when the account has nothing in other businesses that anybody knows of. A change always is: what is remembered of an account may be some seconds old. */
type Whose = { owner: string; write?: boolean } | { kind: Kind; key: unknown; write?: boolean; sure?: boolean };
type Asks = (p: Json) => Whose | null;
const request = (key: string): Asks => (p) => ({ kind: "request", key: p[key] }), quote = (key: string): Asks => (p) => ({ kind: "quote", key: p[key] });
const changed = (kind: Kind, name: string): Asks => (p) => ({ kind, key: input(p.p_input)[name as "action"], write: true });
const team: Asks = (p) => ({ owner: p.p_owner as string }), ofTeam: Asks = (p) => ({ owner: p.p_owner as string, write: true });
/** Of the people of only one job (database-crew.ts): the grant says of which business it is. `sure`: it may have been given a moment ago. */
const grant: Asks = (p) => (p.p_grant ? { kind: "crew", key: p.p_grant, sure: true } : null), granted: Asks = (p) => ({ kind: "crew", key: (p.p_input as Json).grantId, write: true });
/** What may be of the business of somebody else. `null`, and whatever is not here: of the business in which whoever is signed in works. */
const WHOSE: Record<string, Asks> = {
  pro_appointment_reschedule_slots: request("p_request"), pro_appointment_reschedule_page: request("p_request"), pro_appointment_reschedule_mutate: changed("request", "requestId"),
  pro_appointment_mutate: (p) => (input(p.p_input).action === "create" ? null : changed("request", "id")(p)),
  pro_visit_preparation_record: (p) => (p.p_input ? changed("request", "requestId")(p) : { kind: "request", key: p.p_id }),
  pro_work_file_client_discussion_read: request("p_request"), pro_work_file_client_comments_mutate: changed("request", "requestId"),
  pro_work_file_download: (p) => ({ kind: "file", key: p.p_file }), pro_work_files_client_read: request("p_request"), pro_work_file_folders_client_read: request("p_request"), pro_work_file_folder_client_download: request("p_request"),
  pro_client_preview_actor: request("p_request"), pro_client_project_quotes_read: request("p_request"), pro_client_presentation_client: request("p_request"), pro_client_presentation_open: request("p_request"), pro_client_dashboard_client_read: request("p_request"), pro_invoice_delivery_client_read: request("p_request"), pro_client_finances_client_read: request("p_request"), pro_client_project_overview: request("p_request"), pro_client_journal_read: request("p_request"), pro_client_journal_photo: request("p_request"), pro_work_file_comparisons_client_read: request("p_request"), pro_work_file_comparison_client_download: request("p_request"),
  pro_cost_code_client_read: request("p_request"), pro_payment_plan_client_read: request("p_request"), pro_payment_plan_client_mutate: changed("request", "requestId"),
  pro_client_installment_reminders_run: ofTeam, pro_work_punchlist_client_read: request("p_request"), pro_work_punch_image: (p) => (p.p_request ? { kind: "request", key: p.p_request } : null),
  pro_work_messages_read: request("p_request"), pro_work_messages_mutate: changed("request", "requestId"), pro_work_message_files_read: request("p_request"), pro_work_message_file_path: request("p_request"), pro_work_message_attach: changed("request", "requestId"),
  pro_work_message_file_download: (p) => ({ kind: "message_file", key: p.p_file }),
  pro_work_delivery_read: (p) => (p.p_request ? { kind: "request", key: p.p_request } : null), pro_work_delivery_photo_path: (p) => ({ kind: "photo", key: p.p_id }),
  pro_work_delivery_mutate: (p) => (input(p.p_input).action === "acknowledge" ? changed("request", "requestId")(p) : null),
  pro_work_client_invitation_preview: (p) => ({ kind: "job_code", key: p.p_token_hash, sure: true }), pro_work_client_invitation_accept: changed("job_code", "tokenHash"),
  pro_work_client_link_consent_read: quote("p_publication"), pro_work_client_link_consent: changed("quote", "publicationId"),
  pro_private_estimate_publication_history: quote("p_publication"), pro_private_estimate_publication_read: quote("p_publication"),
  pro_private_estimate_publication_mutate: (p) => (["accept", "decline", "request_changes"].includes(input(p.p_input).action) ? changed("quote", "publicationId")(p) : null),
  pro_team_workspace_resolve: team, pro_team_route_authorize: team, pro_custom_roles_read: team, pro_custom_roles_mutate: ofTeam, pro_module_permissions_read: team, pro_module_permissions_mutate: ofTeam,
  pro_team_tasks_read: grant, pro_team_comments_read: grant, pro_team_task_discussion_read: grant, pro_team_task_mention_targets: grant, pro_team_task_mention_comment_proof: grant, pro_team_task_file_read: grant,
  pro_team_task_file_ready: (p) => ({ kind: "crew", key: p.p_grant, write: true }), pro_team_task_comment_with_mentions: granted, pro_team_task_file_manage: granted, pro_team_task_file_reserve: granted, pro_work_schedule_read: grant, pro_work_milestones_read: grant,
  pro_team_mutate: (p) => { const { action, codeHash } = p.p_input as Json; return action === "accept" ? { kind: "crew_code", key: codeHash, write: true } : ["comment", "complete", "reopen"].includes(action as string) ? granted(p) : null; },
  pro_team_task_notice_open: (p) => ({ kind: "crew_notice", key: p.p_notice, sure: true }), pro_team_task_notice_mark_read: changed("crew_notice", "noticeId"), pro_work_file_mention_notice_mark_read: changed("file_notice", "noticeId"),
  pro_company_team_mutate: (p) => { const { action, ownerId, codeHash } = p.p_input as Json; return action === "accept" ? { kind: "team_code", key: codeHash, write: true } : { owner: (action === "leave" ? ownerId : p.p_actor) as string, write: true }; },
};
const LOST = "It is not known where the business is", BUSY = "The business is on its way";
type Where = "today" | "object" | "lost" | "busy";
const refused = (w: "lost" | "busy") => no(w === "lost" ? LOST : BUSY);

/** Where a business, or the one that has a thing, is. */
function finder(today: Db, owner: string, at: Account) {
  const by = async (whose: string, write = false): Promise<Where> => {
    const home = whose === owner ? at.home : await homeOf(whose); if (!home) return "lost";
    return write && onItsWay(home) ? "busy" : livesThere(home) ? "object" : "today";
  };
  /** Nothing outside of the database, as far as it is known: a question goes there, as always. */
  const plain = at.home === "base" && !at.others.size;
  const ownersOf = async (kind: Kind, ids: unknown[]): Promise<Map<string, string> | null> => {
    if (!ids.length) return new Map();
    const [table, column] = ROWS[kind], r = await today.from(table).select(`${column}, owner_id`).in(column, ids as string[]);
    return r.error ? null : new Map((r.data as unknown as Record<string, string>[]).map((x) => [x[column], x.owner_id]));
  };
  return {
    by, plain, ownersOf,
    async of(w: Whose): Promise<Where> {
      if ("owner" in w) return typeof w.owner === "string" ? by(w.owner.toLowerCase(), w.write) : "lost";
      if (plain && !w.write && !w.sure) return "today";
      if (typeof w.key !== "string") return "today";
      const found = await ownersOf(w.kind, [w.key]); if (!found) return "lost";
      // One that is not in the database was made in an object; if none has it, the index says so.
      const whose = found.get(w.key); if (whose) return by(whose, w.write);
      return plain && !w.sure && !w.kind.endsWith("_code") ? "today" : "object";
    },
    /** Of a list of the database, without what is of businesses that are not there any more. */
    async still(kind: Kind, items: Json[], id: string): Promise<Json[] | null> {
      const whose = await ownersOf(kind, items.map((i) => i[id])); if (!whose) return null;
      const homes = new Map(await Promise.all([...new Set(whose.values())].map(async (o) => [o, await by(o)] as const))); if ([...homes.values()].includes("lost")) return null;
      return items.filter((i) => homes.get(whose.get(i[id] as string) ?? "") !== "object");
    },
  };
}

const PAGE = 20;
/** Before the first one of the database, after the last one of the objects: their places are far above (deliver.ts). */
const FIRST = 999_999_999_999_999;
type Page<C> = { items: Json[]; nextCursor: C | null };
const newest = (a: Json, b: Json) => Date.parse(b.createdAt as string) - Date.parse(a.createdAt as string);

/** `at`: where the business of the account is, and those of others where it has something, as this request found it. */
export function mixedDatabase(today: Db, owner: string, at: Account): Db {
  const there = livesThere(at.home), objects = businessDatabase(today, owner, there), find = finder(today, owner, at);
  const rpc = async (db: Db, fn: string, p: Json) => (await db.rpc(fn, p as never)) as Result;
  /** What a person asked for or was given, in the two sides: one page with everything if it fits; if not, first what is in the objects. */
  async function both<C>(fn: string, p: Json, kind: Kind, id: string, first: boolean, inBase: boolean, last: (items: Json[]) => C): Promise<Result> {
    const base = async (after: unknown) => { const r = await rpc(today, fn, { ...p, p_after: after }); if (r.error) return r; const { items, nextCursor } = r.data as Page<C>, left = await find.still(kind, items, id); return left ? yes({ items: left, nextCursor }) : refused("lost"); };
    if (inBase) return base(p.p_after === FIRST ? null : p.p_after);
    const [theirs, before] = await Promise.all([rpc(objects, fn, p), base(null)]); if (theirs.error || before.error) return theirs.error ? theirs : before;
    const a = theirs.data as Page<C>, b = before.data as Page<C>, more = b.items.length > 0 || b.nextCursor !== null;
    if (first && a.nextCursor === null && b.nextCursor === null && a.items.length + b.items.length <= PAGE) return yes({ items: [...a.items, ...b.items].sort(newest), nextCursor: null });
    return a.items.length ? yes({ items: a.items, nextCursor: a.nextCursor ?? (more ? last(a.items) : null) }) : before;
  }
  /** What a change left, by its key: in the side that has it. */
  async function either(fn: string, p: Json): Promise<Result> { const [first, then] = there ? [objects, today] : [today, objects], a = await rpc(first, fn, p); return a.error || a.data ? a : rpc(then, fn, p); }
  /** A list, whole, of each side. */
  async function twoSides(fn: string, p: Json, kind: Kind): Promise<{ items: Json[]; first: Json } | Result> {
    const all = async (db: Db): Promise<{ items: Json[]; first: Json } | Result> => {
      const items: Json[] = []; let first: Json | null = null, after: unknown = null;
      for (let n = 0; n < 10; n++) { const r = await rpc(db, fn, { ...p, p_after: after }); if (r.error) return r; const v = r.data as Json & Page<string>; first ??= v; items.push(...v.items); if ((after = v.nextCursor) === null) break; }
      return { items, first: first! };
    };
    const [a, b] = await Promise.all([all(objects), all(today)]); if ("error" in a) return a; if ("error" in b) return b;
    const left = await find.still(kind, b.items, "id"); return left ? { items: [...a.items, ...left], first: b.first } : refused("lost");
  }
  async function noticesOf(fn: string, p: Json, kind: Kind): Promise<Result> {
    const all = await twoSides(fn, { ...p, p_status: "all" }, kind); if ("error" in all) return all; const unread = all.items.filter((i) => i.readAt === null);
    return pageOf((p.p_status === "unread" ? unread : all.items).sort(lastFirst), p.p_after, { unreadCount: unread.length }, "Invalid notice cursor");
  }
  const LISTS: Record<string, (p: Json) => Promise<Result> | null> = {
    pro_appointment_page: (p) => { const after = p.p_after as number | null; return p.p_side === "client" ? both("pro_appointment_page", p, "request", "id", after === null, after !== null && after <= FIRST, () => FIRST) : null; },
    /** Its client is told that it is there: the screen does not offer what is not connected yet (use-has-route.ts). */
    pro_appointment_detail: async (p) => { const where = await find.of({ kind: "request", key: p.p_id }); if (where === "lost" || where === "busy") return refused(where); const r = await rpc(where === "object" ? objects : today, "pro_appointment_detail", p); return where === "object" && r.data ? yes({ ...(r.data as Json), apart: true }) : r; },
    pro_private_estimate_publication_list: (p) => (p.p_side !== "client" ? null : (async () => {
      const after = p.p_after as string | null, where = after === null ? "object" : await find.of({ kind: "quote", key: after }); if (where === "lost" || where === "busy") return refused(where);
      return both("pro_private_estimate_publication_list", p, "quote", "publicationId", after === null, where === "today", (items) => items.at(-1)!.publicationId as string);
    })()),
    pro_work_client_links_client: async (p) => {
      const [a, b] = await Promise.all([rpc(objects, "pro_work_client_links_client", p), rpc(today, "pro_work_client_links_client", p)]); if (a.error || b.error) return a.error ? a : b;
      const left = await find.still("request", (b.data as { items: Json[] }).items, "requestId"); if (!left) return refused("lost");
      const when = (i: Json) => Date.parse(i.linkedAt as string); return yes({ items: [...(a.data as { items: Json[] }).items, ...left].sort((x, y) => when(y) - when(x) || (String(x.requestId) < String(y.requestId) ? -1 : 1)).slice(0, 50) });
    },
    /** The team of one business, and the other businesses where whoever is signed in works, wherever each one is. */
    pro_company_team_read: async (p) => {
      const where = await find.by(p.p_actor as string); if (where === "lost" || where === "busy") return refused(where);
      if (p.p_actor !== owner) return rpc(where === "object" ? objects : today, "pro_company_team_read", p);
      const [a, b] = await Promise.all([rpc(objects, "pro_company_team_read", p), rpc(today, "pro_company_team_read", p)]); if (a.error || b.error) return a.error ? a : b;
      const theirs = (b.data as { memberships: { ownerId: string }[] }).memberships, homes = await Promise.all(theirs.map((m) => find.by(m.ownerId))); if (homes.includes("lost")) return refused("lost");
      return yes({ ...((where === "object" ? a : b).data as Json), memberships: [...theirs.filter((_, n) => homes[n] !== "object"), ...(a.data as { memberships: Json[] }).memberships] });
    },
    /** The jobs of others where an account is, and what it was mentioned in: of the two sides, without what stayed behind. */
    pro_team_shared_read: async (p) => { const all = await twoSides("pro_team_shared_read", p, "crew"); return "error" in all ? all : pageOf(all.items.sort(byId), p.p_after, { canManage: all.first.canManage }, "Invalid shared-work cursor"); },
    pro_team_task_notice_inbox: (p) => noticesOf("pro_team_task_notice_inbox", p, "crew_notice"), pro_work_file_mention_inbox: (p) => noticesOf("pro_work_file_mention_inbox", p, "file_notice"),
    pro_team_assignment_action_read: (p) => either("pro_team_assignment_action_read", p), pro_team_task_notice_action_read: (p) => either("pro_team_task_notice_action_read", p),
    // What each one chose is of the account; whether there is something to be reminded of is looked for in the two sides.
    pro_appointment_reminder_preferences_record: (p) => rpc(objects, "pro_appointment_reminder_preferences_record", p),
    /** What an answer said, by its key, which does not say of which business it is. */
    pro_private_estimate_publication_action_read: async (p) => {
      const [first, then] = there ? [objects, today] : [today, objects], a = await rpc(first, "pro_private_estimate_publication_action_read", p); if (a.error || (a.data as { receipt: unknown }).receipt) return a;
      const b = await rpc(then, "pro_private_estimate_publication_action_read", p); return b.error?.code === "42501" ? a : b;
    },
  };
  async function call(fn: string, p: Json): Promise<Result> {
    if (fn === "pro_appointment_mutate" && input(p.p_input).action === "create") {
      const who = await today.from("professionals").select("profile_id").eq("id", (p.p_input as Json).professionalId as string).maybeSingle(); if (who.error) return no();
      const where = who.data ? await find.by(who.data.profile_id as string, true) : "today"; return where === "lost" || where === "busy" ? refused(where) : rpc(where === "object" ? objects : today, fn, p);
    }
    const whose = Object.hasOwn(WHOSE, fn) ? WHOSE[fn](p) : null;
    if (whose) { const where = await find.of(whose); return where === "lost" || where === "busy" ? refused(where) : rpc(where === "object" ? objects : today, fn, p); }
    const list = Object.hasOwn(LISTS, fn) && !find.plain ? LISTS[fn](p) : null; if (list) return list;
    return rpc(there ? objects : today, fn, p);
  }
  /** A table is asked by what is looked for in it, which is known when it is asked and not before. */
  const TABLES: Record<string, (where: Json) => Promise<Where>> = {
    pro_private_estimate_publications: (w) => (w.id ? find.of({ kind: "quote", key: w.id }) : mine()), pro_estimate_links: (w) => (w.publication_id ? find.of({ kind: "quote", key: w.publication_id }) : mine()),
    quote_answers: (w) => (Array.isArray(w.publication_id) && w.publication_id.length ? find.of({ kind: "quote", key: w.publication_id[0] }) : mine()),
    pro_work_message_files: async (w) => { const whose = /^[0-9a-f-]{36}(?=\/)/.exec(String(w.object_path))?.[0]; return whose ? find.by(whose) : mine(); },
  };
  const mine = async (): Promise<Where> => (there ? "object" : "today");
  const from = (table: string) => (ACCOUNT.has(table) || (find.plain && table !== "pro_work_message_files") ? today.from(table) : Object.hasOwn(TABLES, table) ? later(table, TABLES[table]) : (there ? objects : today).from(table));
  function later(table: string, choose: (where: Json) => Promise<Where>) {
    const asked: [string, unknown[]][] = [], where: Json = {};
    const go = async () => { const w = await choose(where); if (w === "lost" || w === "busy") return refused(w); let q = (w === "object" ? objects : today).from(table) as unknown as Record<string, (...a: unknown[]) => unknown>; for (const [name, args] of asked) q = q[name](...args) as typeof q; return (await q) as unknown as Result; };
    const b: Json = new Proxy({}, { get: (_, name) => (name === "then" ? (ready: (r: Result) => unknown, failed: (e: unknown) => unknown) => go().then(ready, failed) : (...args: unknown[]) => { asked.push([String(name), args]); if (name === "eq" || name === "in") where[args[0] as string] = args[1]; return b; }) });
    return b;
  }
  return with_(today, { rpc: (fn, p) => call(fn, p ?? {}), from });
}
function with_(today: Db, { rpc, from }: { rpc: (fn: string, p?: Json) => Promise<Result>; from?: (table: string) => unknown }): Db {
  return new Proxy(today, { get(target, name) {
    if (name === "rpc") return rpc; if (name === "from" && from) return from;
    const value = Reflect.get(target, name, target) as unknown; return typeof value === "function" ? value.bind(target) : value;
  } });
}

/** For the routes that are only of the database (routes.ts, `waits`): the business of the account is there, and what it asks about has to be of one that is there too. */
export function keptDatabase(today: Db, owner: string, at: Account, writing: boolean): Db {
  const find = finder(today, owner, at);
  return with_(today, { async rpc(fn, p = {}) {
    const said = { ...(p.p_input && typeof p.p_input === "object" ? (p.p_input as Json) : {}), ...p }, checks: Whose[] = [];
    for (const [name, kind] of [["p_request", "request"], ["requestId", "request"], ["p_publication", "quote"], ["publicationId", "quote"]] as const) if (typeof said[name] === "string") checks.push({ kind, key: said[name], write: writing });
    for (const name of ["p_owner", "ownerId"]) if (typeof said[name] === "string" && said[name] !== owner) checks.push({ owner: said[name] as string, write: writing });
    for (const c of checks) { const where = await find.of(c); if (where !== "today") return where === "object" ? no("It is in the object of another business") : refused(where); }
    return (await today.rpc(fn, p as never)) as Result;
  } });
}
