import { commands, type Args, type Context } from "./command";
import { refuse } from "./errors";
import { btrim, isObject, isPlain, isRevision, only } from "./input";
import { UUID } from "./session";

// The clients of a business: pro_client_write_record, pro_mutate_catalog and pro_catalog_page, only for clients.

export type Client = { id: string; name: string; email: string; phone: string; notes: string; archived: number; identification: string | null; trade_name: string | null; grouping: string | null; address: string | null };
export type ClientRow = { id: string; name: string; email: string; phone: string; notes: string; archived: boolean; identification?: string; tradeName?: string; group?: string; address?: string };
const PAGE = 20, MOST = 10_000, ROWS = 500;
export const MOST_NAMES = 1000;
const COLUMNS = "id, name, email, phone, notes, archived, identification, trade_name, grouping, address";
const NEEDED = { id: 160, name: 160, email: 16_000, phone: 30, notes: 2000 }, OPTIONAL = { identification: 12, tradeName: 160, group: 80, address: 500 };

/** What was never written is not there, as the screens read it today. */
const out = (c: Client) => ({ id: c.id, name: c.name, email: c.email, phone: c.phone, notes: c.notes, archived: c.archived === 1, ...(c.identification === null ? {} : { identification: c.identification }), ...(c.trade_name === null ? {} : { tradeName: c.trade_name }), ...(c.grouping === null ? {} : { group: c.grouping }), ...(c.address === null ? {} : { address: c.address }) });
/** pro_catalog_search. */
export const plain = (v: string) => v.toLowerCase().replace(/[áéíóúüñ]/g, (l) => "aeiouun"["áéíóúüñ".indexOf(l)]);
const clientOf = (ctx: Context, id: string) => ctx.store.one<Client>(`select ${COLUMNS} from clients where id = ?`, id);

function input(row: unknown): ClientRow {
  if (!isObject(row) || typeof row.archived !== "boolean" || Object.keys(row).some((k) => k !== "archived" && !(k in NEEDED) && !(k in OPTIONAL))) return refuse("22023", "Invalid customer row");
  for (const [k, max] of Object.entries(NEEDED)) if (!isPlain(row[k], max)) refuse("22023", "Invalid customer field");
  for (const [k, max] of Object.entries(OPTIONAL)) if (k in row && !isPlain(row[k], max)) refuse("22023", "Invalid customer field");
  const r = row as ClientRow;
  for (const v of [r.id, r.name]) if (!v || btrim(v) !== v) refuse("22023", "Invalid customer identity");
  return r.identification === undefined || /^\d*$/.test(r.identification) ? r : refuse("22023", "Invalid customer identity");
}

/** The number that a screen brings back to say "I saw this": one for clients, catalogue and jobs together, as pro_workspace_core has it. */
export const workspaceRevision = (ctx: Context) => Number(ctx.store.meta("revision") ?? 0);
export function advance(ctx: Context): number {
  const next = workspaceRevision(ctx) + 1;
  if (next > 2147483647) refuse("40001", "Workspace revision exhausted");
  ctx.store.setMeta("revision", String(next));
  return next;
}
export const seen = (ctx: Context, v: unknown) => { if (v !== workspaceRevision(ctx)) refuse("40001", "revision conflict"); };
const mayAdvance = (v: unknown): v is number => isRevision(v) && v < 2147483647;

/** They are written, and the number of the clients moves on. */
export function put(ctx: Context, rows: ClientRow[]): number {
  const { store, now } = ctx, { n, last } = store.one<{ n: number; last: number }>("select count(*) n, coalesce(max(position), 0) last from clients")!;
  let position = last;
  const there = new Set(rows.filter((r) => store.one("select 1 x from clients where id = ?", r.id)).map((r) => r.id));
  if (n + rows.length - there.size > MOST) refuse("22023", "Catalog limit");
  for (const r of rows) {
    const values = [r.name, r.email, r.phone, r.notes, r.identification ?? null, r.tradeName ?? null, r.group ?? null, r.address ?? null, r.archived ? 1 : 0, plain([r.name, r.email, r.phone, r.identification, r.tradeName, r.group].filter((v) => v !== undefined).join(" ")), now];
    if (there.has(r.id)) store.run("update clients set name = ?, email = ?, phone = ?, notes = ?, identification = ?, trade_name = ?, grouping = ?, address = ?, archived = ?, search = ?, updated_at = ? where id = ?", ...values, r.id);
    else store.run("insert into clients(name, email, phone, notes, identification, trade_name, grouping, address, archived, search, updated_at, id, position, created_at) values(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", ...values, r.id, ++position, now);
  }
  return advance(ctx);
}
const READ = ["GET", "/api/pro/catalog"] as const, WRITE = ["PATCH", "/api/pro/catalog"] as const;

export const clients = commands({
  /** Whether a client of this business already has that identification. */
  "clients.by_identification": { write: false, route: ["POST", "/api/pro/identity-lookup"], run(ctx, args) {
    only(args, ["identification"], "Invalid customer");
    if (!isPlain(args.identification, 12) || !args.identification) return refuse("22023", "Invalid customer");
    return { id: ctx.store.one<{ id: string }>("select id from clients where identification = ? limit 1", args.identification)?.id ?? null };
  } },
  "clients.read": { write: false, route: READ, run(ctx, args) {
    only(args, ["id"], "Invalid customer");
    const c = isPlain(args.id, 160) ? clientOf(ctx, args.id) : refuse("22023", "Invalid customer");
    return c ? { client: out(c), revision: workspaceRevision(ctx) } : refuse("P0002", "Customer unavailable");
  } },
  "clients.page": { write: false, route: READ, run(ctx, args) {
    const { q = "", filter = "all", after = "" } = args;
    if (Object.keys(args).some((k) => !["q", "filter", "after"].includes(k)) || !isPlain(q, 160) || !isPlain(after, 160) || (filter !== "all" && filter !== "archived")) return refuse("22023", "Invalid page");
    const rows = ctx.store.all<Client>(`select ${COLUMNS} from clients where archived = ? and id > ?${q ? " and instr(search, ?) > 0" : ""} order by id limit ${PAGE + 1}`, filter === "archived" ? 1 : 0, after, ...(q ? [plain(q)] : []));
    return { items: rows.slice(0, PAGE).map(out), nextCursor: rows.length > PAGE ? rows[PAGE - 1].id : null, revision: workspaceRevision(ctx) };
  } },
  /** All of them by name, the last first: to know of whom the assistant is told. */
  "clients.names": { write: false, route: READ, run(ctx, args) {
    only(args, [], "Invalid customer");
    return { items: ctx.store.all<Client>("select id, name, phone, archived from clients order by position desc limit ?", MOST_NAMES).map((c) => ({ id: c.id, name: c.name, phone: c.phone, archived: c.archived === 1 })), revision: workspaceRevision(ctx) };
  } },
  /** One client: `create` or `edit`, so that neither does the work of the other. */
  "clients.save": { write: true, route: WRITE, run(ctx, args) {
    only(args, ["mode", "revision", "row"], "Invalid customer write");
    if ((args.mode !== "create" && args.mode !== "edit") || !mayAdvance(args.revision)) refuse("22023", "Invalid customer write");
    const row = input(args.row);
    if (args.mode === "create" && (!UUID.test(row.id) || row.archived)) refuse("22023", "Invalid customer identity");
    if ((args.mode === "edit") !== !!clientOf(ctx, row.id)) refuse("40001", "Customer changed");
    seen(ctx, args.revision);
    return { id: row.id, revision: put(ctx, [row]) };
  } },
  /** Several at once. Bringing them from a file (`importing`) never writes over one that is there. */
  "clients.save_many": { write: true, route: WRITE, run(ctx, args: Args) {
    only(args, ["importing", "revision", "rows"], "Invalid catalog mutation");
    if (typeof args.importing !== "boolean" || !mayAdvance(args.revision) || !Array.isArray(args.rows)) return refuse("22023", "Invalid catalog mutation");
    seen(ctx, args.revision);
    if (args.rows.length < 1 || args.rows.length > ROWS) refuse("22023", "Invalid catalog mutation");
    const rows = args.rows.map(input);
    if (new Set(rows.map((r) => r.id)).size !== rows.length) refuse("22023", "Duplicate IDs");
    if (args.importing && rows.some((r) => clientOf(ctx, r.id))) refuse("23505", "Import cannot overwrite existing rows");
    return { revision: put(ctx, rows) };
  } },
});
