import { commands, type Context } from "./command";
import { refuse } from "./errors";
import { isObject, isPlain, isRevision, only } from "./input";
import { receiverOf } from "./ledger";

// What a business writes of a client for its charges and receipts, apart from who the client is: pro_client_fiscal_read and pro_client_fiscal_save.

const FIELDS = { name: "name", identification: "identification", email: "email", phone: "phone", address: "address", identificationType: "identification_type", activity: "activity", province: "province", canton: "canton", district: "district", neighborhood: "neighborhood" } as const;
type Saved = Record<keyof typeof FIELDS, string> & { revision: number };
const savedOf = (ctx: Context, client: string) => ctx.store.one<Saved>(`select ${Object.entries(FIELDS).map(([as, column]) => `${column} "${as}"`).join(", ")}, revision from client_fiscal where client_id = ?`, client);
/** What was written for the documents of this client; without it, nothing. */
export function fiscalOf(ctx: Context, client: string): Record<keyof typeof FIELDS, string> | null {
  const saved = savedOf(ctx, client); if (!saved) return null;
  const { revision: _, ...receiver } = saved; return receiver;
}
function read(ctx: Context, client: string) {
  if (!ctx.store.one("select 1 x from clients where id = ?", client)) return refuse("P0002", "Customer unavailable");
  return { revision: savedOf(ctx, client)?.revision ?? 0, receiver: fiscalOf(ctx, client) ?? { ...receiverOf(ctx, client), identificationType: "", activity: "", province: "", canton: "", district: "", neighborhood: "" } };
}

export const clientFiscal = commands({
  "client_fiscal.read": { write: false, route: ["GET", "/api/pro/client-fiscal"], run(ctx, args) {
    only(args, ["clientId"], "Invalid client");
    return isPlain(args.clientId, 160) ? read(ctx, args.clientId) : refuse("22023", "Invalid client");
  } },
  "client_fiscal.save": { write: true, route: ["POST", "/api/pro/client-fiscal"], run(ctx, args) {
    only(args, ["clientId", "revision", "receiver"], "Invalid fiscal receiver");
    const { clientId, revision, receiver } = args;
    if (!isPlain(clientId, 160) || !ctx.store.one("select 1 x from clients where id = ? and archived = 0", clientId)) return refuse("22023", "Choose an active owned client");
    if (!isRevision(revision) || (savedOf(ctx, clientId)?.revision ?? 0) !== revision) return refuse("40001", "Client fiscal settings changed");
    if (!isObject(receiver) || Object.keys(FIELDS).some((k) => !isPlain(receiver[k], 2000))) return refuse("22023", "Invalid fiscal receiver");
    const columns = Object.values(FIELDS), values = Object.keys(FIELDS).map((k) => receiver[k] as string);
    ctx.store.run(`insert into client_fiscal(client_id, ${columns.join(", ")}, updated_at) values(?, ${columns.map(() => "?").join(", ")}, ?) on conflict(client_id) do update set ${columns.map((c) => `${c} = excluded.${c}`).join(", ")}, revision = revision + 1, updated_at = excluded.updated_at`, clientId, ...values, ctx.now);
    return read(ctx, clientId);
  } },
});
