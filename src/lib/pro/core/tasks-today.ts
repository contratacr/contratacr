import { fileBucket } from "@/lib/files";
import { avisar } from "@/lib/notifications/avisar";
import type { createAdminClient } from "@/lib/supabase/admin";
import { paymentPlanClientData } from "../payment-plan-client-notification";
import { appointmentNotificationCopy, appointmentNotificationData } from "../appointment-notification";
import { businesses } from "./client";
import { datos } from "./where-today";

// What the businesses left for the site to do (docs/infra/negocio-en-objetos.md, section 9): `pro_tasks`, once each. The words of a notice are of the site: from the business
// comes only whom, about what and which. The minute of cloudflare-worker.js asks for it, only when there is something.

type Db = ReturnType<typeof createAdminClient>;
type Task = { owner: string; life: number; n: number; topic: "notice" | "file"; key: string; value: string; at: number };
type Business = { hasFile(all: { owner: string; key: string }): Promise<boolean> };
const DAY = 86_400_000, MOST = 40;

/** As pro_client_installment_reminders_run: inside the site, without a push. It was already decided, once, in the business. */
async function installment(db: Db, t: Task, v: { action?: string; request?: string; due?: string }): Promise<void> {
  const data = paymentPlanClientData({ version: 1, request_id: v.request, action: v.action, due_date: v.due });
  if (!data || t.at < Date.now() - 2 * DAY) return;
  const person = await db.from("profiles").select("is_disabled").eq("id", t.key).maybeSingle();
  if (person.error) throw new Error("It is not known whom to tell");
  if (!person.data || person.data.is_disabled) return;
  const late = data.action === "installment_overdue";
  const { error } = await avisar(db, { llave: `negocio:${t.owner}:${t.life}:${t.n}`, user_id: t.key, type: "pro_payment_plan_client", read: false,
    title: late ? "Cuota vencida" : "Cuota próxima a vencer", message: late ? "Una cuota de su plan de pagos está vencida. Revísela en su proyecto." : "Una cuota de su plan de pagos vence pronto. Revísela en su proyecto.",
    data: { version: 1, ...data, link: `/dashboard/profesional?tab=appointments&citaSolicitud=${data.request_id}`, push_suppressed: true } });
  if (error) throw new Error(error.message);
}
/** As pro_insert_appointment_notice: only where the notices of appointments are on for that business, and to an account that is open. */
async function tell(db: Db, t: Task): Promise<void> {
  const v = JSON.parse(t.value) as { kind?: string; action?: string; request?: string; due?: string };
  if (v.kind === "installment") return installment(db, t, v);
  const data = appointmentNotificationData({ version: 1, request_id: v.request, action: v.action });
  // Who sends or answers a quote already writes to the other side from its route (private-estimate-publications). One that is late says nothing of use any more.
  if (v.kind !== "appointment" || !data || t.at < Date.now() - 2 * DAY) return;
  const [on, person] = await Promise.all([db.from("pro_appointment_notice_rollout").select("enabled").eq("owner_id", t.owner).maybeSingle(), db.from("profiles").select("is_disabled").eq("id", t.key).maybeSingle()]);
  if (on.error || person.error) throw new Error("It is not known whom to tell");
  if (!on.data?.enabled || !person.data || person.data.is_disabled) return;
  const provider = t.key === t.owner, { title, message } = appointmentNotificationCopy({ version: 1, ...data }, "es");
  const { error } = await avisar(db, { llave: `negocio:${t.owner}:${t.life}:${t.n}`, user_id: t.key, type: provider ? "pro_appointment_provider" : "pro_appointment_client", title, message, read: false,
    data: { version: 1, ...data, link: `/dashboard/profesional?tab=${provider ? "pro_agenda" : "appointments"}&citaSolicitud=${data.request_id}`, push_suppressed: true } });
  if (error) throw new Error(error.message);
}
/** Where the files of an opportunity are; those of something else say theirs. */
const STORES = ["pro-lead-files", "pro-work-message-files"];
/** The file of something that went away; one that was put there again with the same name stays. */
async function remove(db: Db, { owner, key, value }: Task): Promise<void> {
  const all = businesses() as unknown as { idFromName(name: string): unknown; get(id: unknown): Business } | undefined; if (!all || !key.startsWith(`${owner}/`)) throw new Error("It is not known whether it is in use");
  if (await all.get(all.idFromName(owner)).hasFile({ owner, key })) return;
  const store = (JSON.parse(value) as string | null) ?? STORES[0]; if (!STORES.includes(store)) throw new Error("Another store");
  const { error } = await fileBucket(db, store).remove([key]); if (error) throw new Error(error.message);
}
/** How many were done. One that fails waits longer each time, up to an hour, and does not stop the others. */
export async function doTasks(db: Db, now = Date.now()): Promise<number> {
  const index = datos(); if (!index) return 0; let done = 0;
  const { results } = await index.prepare("select owner, life, n, topic, key, value, at from pro_tasks where done = 0 and next <= ?1 order by next, owner, life, n limit ?2").bind(now, MOST).all<Task>();
  for (const t of results) {
    // Taken by one at a time.
    const mine = await index.prepare("update pro_tasks set tries = tries + 1, next = ?4 + min(3600000, 60000 * (1 << min(tries, 6))) where owner = ?1 and life = ?2 and n = ?3 and done = 0 and next <= ?4 returning n").bind(t.owner, t.life, t.n, now).all();
    if (!mine.results.length) continue;
    try { await (t.topic === "file" ? remove : tell)(db, t); await index.prepare("update pro_tasks set done = 1 where owner = ?1 and life = ?2 and n = ?3").bind(t.owner, t.life, t.n).all(); done++; } catch (error) { console.error("[negocio] task", t.topic, error instanceof Error ? error.message : "failed"); }
  }
  return done;
}
