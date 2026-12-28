import type { createAdminClient } from "@/lib/supabase/admin";
import type { CoreResult } from "./client";
import type { Needs } from "./session";

// How what a function of the database is asked is said to the object, and how its answer is given back (database.ts and database-sales.ts).

export type Db = ReturnType<typeof createAdminClient>;
export type Json = Record<string, unknown>;
export type Result = { data: unknown; error: { code: string; message: string; hint?: string } | null };
export type Ask = (command: string, args?: Json, more?: { id?: string; needs?: Needs; owner?: string }) => Promise<CoreResult>;
export type Work = { owner: string; ask: Ask; today: Db };

export const no = (message = "Not in the business yet"): Result => ({ data: null, error: { code: "XX000", message } });
export const yes = (data: unknown): Result => ({ data, error: null });
export const HOURS: Needs = { hours: true };
const HINT: Record<string, string> = { "Storage quota exceeded": "pro_file_quota", "Over what is left of the charge": "pro_invoice_balance", "Recipient has an account": "account" };
/** The object says that an answer is a repeated one; most of the functions do not, and their screens do not expect it. */
const quiet = (value: unknown) => { if (!value || typeof value !== "object" || Array.isArray(value)) return value; const { replayed: _, ...rest } = value as Json; return rest; };
export function told(r: CoreResult, shape: (v: Json) => unknown = quiet): Result {
  if (r.ok) return yes(shape(r.value as Json));
  if (r.code === "signed_out") return { data: null, error: { code: "42501", message: r.message } };
  return r.code === "unavailable" ? no(r.message) : { data: null, error: { code: r.code, message: r.message, ...(HINT[r.message] ? { hint: HINT[r.message] } : {}) } };
}
/** Where the function answers nothing, and the route says that it is not there. */
export const orNull = (r: CoreResult, shape?: (v: Json) => unknown): Result => (!r.ok && r.code === "P0002" ? yes(null) : told(r, shape));
/** What was not said is not sent. */
export const given = (args: Json) => Object.fromEntries(Object.entries(args).filter(([, v]) => v !== null && v !== undefined));
export const input = (v: unknown) => (v ?? {}) as Json & { action: string; actionId: string };

/** A change whose name is in `action` and whose key is in `actionId`. */
export const change = (names: Record<string, string>, needs?: Needs, shape?: (v: Json) => unknown) => async ({ ask }: Work, p: Json): Promise<Result> => {
  const { action, actionId, ...args } = input(p.p_input);
  return Object.hasOwn(names, action) ? told(await ask(names[action], args, { id: actionId, needs }), shape) : no();
};
export const prefixed = (prefix: string, ...actions: string[]) => Object.fromEntries(actions.map((a) => [a, `${prefix}.${a}`]));

/**
 * What is of a request, by its number. A business finds its own; for whoever asked it, nothing outside says yet of which business it is (docs/infra/negocio-en-objetos.md,
 * section 6): then it is not known, and it is never said that it is not there.
 */
export const ofRequest = (r: CoreResult): Result => (!r.ok && (r.code === "P0002" || r.code === "42501") ? no("It is not known of which business it is") : told(r));
/** For whom answers a value alone. */
export const REVISION = (v: Json) => v.revision;
export type Rpc = (work: Work, p: Json) => Promise<Result>;
export type Asked = { columns: string; where: Json; order: boolean; row?: Json };
export type Table = (work: Work, asked: Asked) => Promise<Result>;
/**
 * What a change answered, for a screen that lost the answer (`*_action_read`): what was asked, in the words of that screen, and what was said. The key of another kind
 * of change is as if it were not there. `names`: the action of each command.
 */
export const receipt = (names: Record<string, string>, shape: (input: Json, result: Json) => Json = (input, result) => ({ input, result })): Rpc => async ({ ask }, p) => {
  const actionId = p.p_action as string, r = await ask("receipts.read", { id: actionId });
  if (!r.ok) return r.code === "P0002" ? yes({ receipt: null }) : told(r);
  const { command, args, result } = r.value as { command: string; args: Json; result: Json }, action = Object.keys(names).find((name) => names[name] === command);
  return yes({ receipt: action === undefined ? null : shape({ action, actionId, ...args }, result) });
};
