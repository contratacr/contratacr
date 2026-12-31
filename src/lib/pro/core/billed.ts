import type { Context } from "./command";
import { refuse } from "./errors";

// Which charge asks for what of a job (pro_invoice_billing_items): a line of its quote, a part of what was agreed, hours, expenses, or an installment of its plan (plan_charges).
// It counts while its charge is not put away. Apart from billing.ts, because the hours and the expenses ask it too and may not change once they were charged.

export type Billed = "estimate_line" | "agreement" | "time" | "expense";
type Item = { type: Billed; source_key: string; percent_bps: number | null; job_id: string };
const STANDS = "charge_items i join charges c on c.id = i.charge_id and c.archived = 0";
/** The charge that asks for it now. */
export const billedIn = (ctx: Context, type: Billed, key: string): string | null => ctx.store.one<{ id: string }>(`select i.charge_id id from ${STANDS} where i.type = ? and i.source_key = ? limit 1`, type, key)?.id ?? null;
/** How much of it was already asked for, in hundredths of one percent. */
export const billedBps = (ctx: Context, type: Billed, key: string): number => ctx.store.one<{ n: number }>(`select coalesce(sum(i.percent_bps), 0) n from ${STANDS} where i.type = ? and i.source_key = ?`, type, key)!.n;
export const billedCents = (ctx: Context, job: string): number => ctx.store.one<{ n: number }>(`select coalesce(sum(i.amount_cents), 0) n from ${STANDS} where i.job_id = ? and i.type in ('estimate_line', 'agreement')`, job)!.n;
const byType = (ctx: Context, job: string, type: Billed) => !!ctx.store.one(`select 1 x from ${STANDS} where i.job_id = ? and i.type = ?`, job, type);
/** What was agreed for a job is charged in one way: by its lines, by its progress or by its installments. */
export const byParts = (ctx: Context, job: string) => byType(ctx, job, "estimate_line") || byType(ctx, job, "agreement");
const byInstallments = (ctx: Context, job: string) => !!ctx.store.one("select 1 x from plan_charges p join charges c on c.id = p.charge_id and c.archived = 0 where p.job_id = ?", job);
/** Whether one more may stand with the ones that do (pro_invoice_billing_cap, pro_invoice_billing_once). */
export function mayBill(ctx: Context, it: Item): void {
  if (it.type === "time" || it.type === "expense") { if (billedIn(ctx, it.type, it.source_key)) refuse("23505", "Already billed"); return; }
  if (billedBps(ctx, it.type, it.source_key) + it.percent_bps! > 10_000) refuse("23505", "Already billed above 100 percent");
  if (byType(ctx, it.job_id, it.type === "agreement" ? "estimate_line" : "agreement") || byInstallments(ctx, it.job_id)) refuse("23505", "Job already billed by another method");
}
/** A charge that was put away comes back only if nobody charged the same meanwhile. */
export function mayStandAgain(ctx: Context, charge: string): void { for (const it of ctx.store.all<Item>("select type, source_key, percent_bps, job_id from charge_items where charge_id = ? order by n", charge)) mayBill(ctx, it); }

const charged = (what: string) => refuse("22023", `Invoiced ${what}`);
/** Hours are looked for by any of the lines of the costs that they had. */
export function lineNotBilled(ctx: Context, line: string): void {
  if (ctx.store.one(`with recursive walk(id) as (select ?1 union select c.replaces_id from job_costs c join walk on c.id = walk.id where c.replaces_id is not null) select 1 x from walk join time_entries e on e.line_id = walk.id join charge_items i on i.type = 'time' and i.source_key = e.id join charges c on c.id = i.charge_id and c.archived = 0`, line)) charged("time entry");
}
export const expenseNotBilled = (ctx: Context, expense: string): void => { if (billedIn(ctx, "expense", expense)) charged("expense"); };
