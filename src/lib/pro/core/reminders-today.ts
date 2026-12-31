import { avisar, idDeAviso } from "@/lib/notifications/avisar";
import type { createAdminClient } from "@/lib/supabase/admin";
import { businesses } from "./client";
import type { Due, Given, Stale } from "./reminders";

// Who sends the reminders of appointments, with the switch on (docs/infra/negocio-en-objetos.md, section 6): the appointments are asked to the object of each business that has
// them allowed; the permission, what each person chose and the state of the accounts are of the database. The rows of appointments of the database are old: they are not read.

type Db = ReturnType<typeof createAdminClient>;
type Business = { dueReminders(all: { owner: string; now: number }): Promise<{ due: Due[]; stale: Stale[] }>; reminderGiven(all: { owner: string; given: Given }): Promise<void>; reminderStale(all: { owner: string; stale: Stale; now: number }): Promise<void> };
const WAIT_MS = 8_000, PAGE = 500;

async function within<T>(work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try { return await Promise.race([work, new Promise<never>((_, no) => { timer = setTimeout(() => no(new Error("The business did not answer")), WAIT_MS); })]); } finally { clearTimeout(timer); }
}
const sure = <T extends { error: { message: string } | null }>(r: T): T => { if (r.error) throw new Error(r.error.message); return r; };
const linkOf = (provider: boolean, request: string) => `/dashboard/profesional?tab=${provider ? "pro_agenda" : "appointments"}&citaSolicitud=${request}`;

async function invalidate(db: Db, owner: string, there: Business, s: Stale, now: number) {
  const data = { version: 1, request_id: s.request, action: "reminder_24h", invalidated: true, link: linkOf(s.recipient === owner, s.request), push_suppressed: false };
  if (s.notice) sure(await db.from("notifications").update({ data }).eq("id", s.notice).eq("user_id", s.recipient));
  await within(there.reminderStale({ owner, stale: s, now }));
}
async function send(db: Db, owner: string, there: Business, since: number, d: Due, now: number): Promise<number> {
  if (since > d.sendAt) return 0;
  // What the database had already given before the business moved here, or while it was only there to be tried.
  const before = sure(await db.from("pro_appointment_reminder_receipts").select("recipient_id, scheduled_start").eq("request_id", d.request)).data ?? [];
  const [people, chosen, professional] = await Promise.all([
    db.from("profiles").select("id, is_disabled").in("id", [owner, ...d.to]),
    db.from("pro_appointment_reminder_preferences").select("user_id, enabled, enabled_since").in("user_id", d.to),
    db.from("professionals").select("is_banned").eq("id", d.professional).eq("profile_id", owner).maybeSingle(),
  ]);
  const open = new Set((sure(people).data ?? []).filter((p) => !p.is_disabled).map((p) => p.id as string));
  sure(chosen); if (sure(professional).data === null || professional.data?.is_banned || !open.has(owner)) return 0;
  let created = 0;
  for (const recipient of d.to) {
    const pref = (chosen.data ?? []).find((p) => p.user_id === recipient);
    if (!open.has(recipient) || !pref?.enabled || !pref.enabled_since || Date.parse(pref.enabled_since) > d.sendAt) continue;
    if (before.some((b) => b.recipient_id === recipient && Date.parse(b.scheduled_start) === d.starts)) continue;
    const data = { version: 1, request_id: d.request, action: "reminder_24h", invalidated: false, link: linkOf(recipient === owner, d.request), push_suppressed: false };
    const llave = `recordatorio-cita:${d.request}:${d.starts}`, provider = recipient === owner;
    // The notice first, with a key of its own: if what was given could not be written down, the next round gives the same notice, which sends nothing again.
    const { nuevos, error } = await avisar(db, { llave, user_id: recipient, type: provider ? "pro_appointment_reminder_provider" : "pro_appointment_reminder_client", title: "Recordatorio de cita", message: "Consulte la fecha y hora actuales de su cita.", read: false, data });
    if (error) throw new Error(error.message);
    await within(there.reminderGiven({ owner, given: { request: d.request, starts: d.starts, ends: d.ends, recipient, at: now, notice: await idDeAviso(`${llave}:${recipient}`) } }));
    created += nuevos.length;
  }
  return created;
}
/** `only`: the businesses that are in their objects, when not all of them are. One business that does not answer does not stop the others: it is counted, and the next round tries it again while there is time. */
export async function sendReminders(db: Db, now = Date.now(), only?: ReadonlySet<string>): Promise<{ created: number; invalidated: number; failed: number }> {
  const all = businesses(), done = { created: 0, invalidated: 0, failed: 0 };
  for (let from = 0; ; from += PAGE) {
    const owners = sure(await db.from("pro_appointment_reminder_rollout").select("owner_id, enabled_since").eq("enabled", true).order("owner_id").range(from, from + PAGE - 1)).data ?? [];
    if (owners.some((o) => !only || only.has(o.owner_id)) && !all) throw new Error("The businesses are not there");
    for (const { owner_id: owner, enabled_since } of owners) {
      if (only && !only.has(owner)) continue;
      try {
        const there = all!.get(all!.idFromName(owner)) as unknown as Business, found = await within(there.dueReminders({ owner, now }));
        for (const s of found.stale) { await invalidate(db, owner, there, s, now); done.invalidated++; }
        for (const d of found.due) done.created += await send(db, owner, there, Date.parse(enabled_since), d, now);
      } catch (error) { done.failed++; console.error("[negocio] reminders", error instanceof Error ? error.message.slice(0, 120) : "failed"); }
    }
    if (owners.length < PAGE) return done;
  }
}
