import "server-only";
import { getTranslations } from "next-intl/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { queryArea } from "@/lib/data-d1";
import { firstHere, INVALID_TEXT, isVisitor, saidNo, visitorActor, waitingOf, type Waiting, type Wrong } from "@/lib/contact/first";
import { auditUserAction } from "@/lib/audit/user-action";
import { escaparHtml } from "@/lib/email/escape";
import { brandedEmailDocument, sendBrevoEmail } from "@/lib/email/send";
import { notifyUserTicketCreated } from "@/lib/support-notify";
import { supportTicketRef } from "@/lib/support-ticket";
import type { AdjuntoDeSoporte } from "./adjuntos";
import { guestOf, replyDigest, type openCaseOnce, type OpenedCase, type SavedReply } from "./envio";

// A support case that somebody opens, with or without an account, and what an account writes in its own, saved first in the encrypted base (docs/infra/soporte-primero-d1.md). Only loaded where
// SUPPORT_D1_WRITE was ever set. A case that is opened here has the key of its send as its id (961), so it is the same one before and after it arrives; its number and its e-mail are of when
// Supabase has it. Whose a case is comes from its state in D1 (925), and Supabase asks again.
type Row = Record<string, unknown>;
type Open = Parameters<typeof openCaseOnce>[1];
type Opened = Awaited<ReturnType<typeof openCaseOnce>>;
type Files = AdjuntoDeSoporte[];
type Reply = { key: string; ticketId: string; body: string; attachments: Files; name: string | null };
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** `files`: they only travel in the e-mail to the team, which leaves with the route: with them, as always. */
export async function openCaseFirst(input: Open, more: { locale: "es" | "en"; files: boolean }, usual: () => Promise<Opened>): Promise<Opened | { waits: true }> {
  const guest = input.userId ? null : guestOf(input), key = input.key.toLowerCase();
  const r = await firstHere<Opened>({
    part: "support", actor: input.userId ?? visitorActor(guest!), act: key, item: key, call: "support_open_once", usual,
    input: { key, content: input.content, case: input.case, reply: input.reply, ...(guest ? { guest } : {}) },
    ok: (a) => (!a ? null : !a.error ? true : saidNo(a.error.code) ? false : null),
    // The id of a case comes from the device: when the copy says that there is one with it, Supabase decides.
    judge: async () => (more.files || (await queryArea("estados", "case id", [{ sql: "select 1 x from case_states where id=?1", args: [key] }]))?.[0]?.length ? null : { answer: null, name: null, more: { locale: more.locale, at: new Date().toISOString() } }),
  });
  if ("usual" in r) return r.usual;
  if ("error" in r) return { data: null, error: r.error.code === "22023" && r.error.hint !== INVALID_TEXT ? { ...r.error, hint: "send_key_reused" } : r.error };
  return r.waits ? { waits: true } : { data: r.data as { replayed: boolean; case: OpenedCase }, error: null };
}

const stateOf = async (actor: string, id: string) => (await queryArea("estados", "own case", [{ sql: "select status from case_states where id=?1 and user_id=?2", args: [id, actor.toLowerCase()] }]))?.[0]?.[0]?.status as string | undefined;
const opening = async (actor: string, id: string) => (await waitingOf(actor, "support", id)).some((w) => w.call === "support_open_once");
/** Whether a case that the database did not give is of this account: it has just opened it, or, when nobody could be asked (`down`), its state says so. */
export const ownsCase = async (actor: string, id: string, down: boolean) => UUID.test(id) && (await opening(actor, id) || (down && !!await stateOf(actor, id.toLowerCase()).catch(() => null)));

const message = (w: Pick<Waiting, "actor" | "act" | "input">, at: string): Row & { attachments: Files } => {
  const i = w.input as unknown as Reply;
  return { id: w.act, ticket_id: i.ticketId, sender_role: "user", sender_id: w.actor, sender_name: i.name, body: i.body, attachments: i.attachments, created_at: at };
};
const audited = (w: Pick<Waiting, "actor" | "input" | "more">, status: string, waited: boolean) => (db: Admin, req: Request) => {
  const i = w.input as unknown as Reply;
  return auditUserAction(db, req, {
    actorUserId: w.actor, actorRole: "user", action: "support.reply", entityTable: "support_tickets", entityId: i.ticketId, entityOwnerUserId: w.actor, beforeData: { status: w.more?.before },
    afterData: { status, last_reply_role: "user" }, metadata: { message_length: i.body.length, attachments: i.attachments.length, ...(waited ? { waited } : {}) },
  });
};
/** `audit`: what its route records after answering; one that waits is recorded when it arrives. */
export type Replied = { response: Response } | { message: Row & { attachments?: Files | null }; status: string; audit?: (db: Admin, req: Request) => Promise<void> } | { error: Wrong };
/** What the account writes in its case, with its files. */
export async function replyFirst(who: string, reply: Reply, usual: () => Promise<Response>): Promise<Replied> {
  const actor = who.toLowerCase(), key = reply.key.toLowerCase(), input = { ...reply, key, content: replyDigest(reply.body, reply.attachments, false) } as unknown as Row;
  const at = new Date().toISOString();
  let before: string | undefined;
  const r = await firstHere<Response>({
    part: "support", actor, act: key, item: reply.ticketId, call: "support_reply_once", input, usual, behind: true,
    ok: (a) => (a.status >= 500 || a.status === 429 ? null : a.ok),
    judge: async () => {
      // One that this account has just opened and waits too: this goes behind it.
      before = await stateOf(actor, reply.ticketId) ?? (await opening(actor, reply.ticketId) ? "open" : undefined);
      if (!before || !["open", "in_progress", "resolved"].includes(before)) return null;
      return { answer: { at, status: before === "resolved" ? "in_progress" : before }, name: null, more: { before } };
    },
  });
  if ("usual" in r) return { response: r.usual };
  if ("error" in r) return r;
  if (r.waits) { const said = r.data as { at: string; status: string }; return { message: message({ actor, act: key, input }, said.at), status: said.status }; }
  const saved = r.data as SavedReply;
  return { message: saved.message, status: saved.status, ...(saved.replayed ? {} : { audit: audited({ actor, input, more: { before } }, saved.status, false) }) };
}

/** What this account wrote and Supabase does not have yet. One whose answer was lost is already in the database: `support_sends` says which. */
export async function supportWaiting(db: SupabaseClient, actor: string) {
  const all = await waitingOf(actor, "support");
  if (!all.length) return null;
  const { data } = await db.from("support_sends").select("send_key").eq("side", "account").eq("sender", actor).in("send_key", all.map((w) => w.act));
  const there = new Set((data ?? []).map((s) => String(s.send_key))), waits = all.filter((w) => !there.has(w.act));
  const replies = waits.filter((w) => w.call === "support_reply_once").map((w) => ({ id: w.item, status: (w.answer as { status: string }).status, held: w.parked, message: message(w, (w.answer as { at: string }).at) }));
  const written = (id: string) => replies.filter((r) => r.id === id.toLowerCase()).map((r) => r.message);
  /** The cases, as they are with what waits in them. */
  const now = <T extends Row>(cases: T[]): T[] => cases.map((c) => {
    const mine = replies.filter((r) => r.id === c.id), last = mine.at(-1);
    return last ? { ...c, status: last.status, user_confirmed: false, last_reply_at: last.message.created_at, last_reply_role: "user", ...(mine.some((r) => r.held) ? { held: true } : {}) } : c;
  });
  const opened = waits.filter((w) => w.call === "support_open_once").map((w) => {
    const c = w.input.case as Row, at = String(w.more?.at);
    const ticket: Row = { id: w.act, user_id: w.actor, name: c.name ?? null, email: c.email, subject: c.subject, message: c.message, topic: c.topic ?? null, status: "open", case_number: null, user_confirmed: false, created_at: at, last_reply_at: at, last_reply_role: "user", ...(w.parked ? { held: true } : {}) };
    const first = [{ id: `${w.act}-1`, ticket_id: w.act, sender_role: "user", sender_id: w.actor, sender_name: c.name ?? null, body: c.message, attachments: [], created_at: at },
      { id: `${w.act}-2`, ticket_id: w.act, sender_role: "admin", sender_id: null, sender_name: "Soporte ContrataCR", body: w.input.reply, attachments: [], created_at: at }];
    return { ticket: now([ticket])[0]!, messages: [...first, ...written(w.act)] as (Row & { attachments: Files })[] };
  });
  /** The whole list, the last one that moved first, as the database orders it. */
  const byLast = (a: Row, b: Row) => Date.parse(String(b.last_reply_at ?? 0)) - Date.parse(String(a.last_reply_at ?? 0));
  return { opened, now, written, all: (cases: Row[]): Row[] => [...opened.map((o) => o.ticket).filter((t) => !cases.some((c) => c.id === t.id)), ...now(cases)].sort(byLast) };
}

type Admin = Pick<SupabaseClient, "rpc" | "from">;
/** The one that the route saved with it. */
const localeOf = (w: Waiting) => w.more?.locale as "es" | "en";
const site = () => (process.env.NEXT_PUBLIC_APP_URL || "https://contratacr.com").replace(/\/$/, "");
/** What its route does after answering, for one that arrived later: the record of who did it, and the acknowledgement of a new case. The key of the e-mail is the case: it is one. */
export async function caseArrived(admin: Admin, w: Waiting, data: unknown): Promise<boolean> {
  if (w.call === "support_reply_once") { await audited(w, (data as SavedReply).status, true)(admin, new Request(`${site()}/api/support`, { method: "POST" })); return true; }
  const c = w.input.case as Row & { email: string }, opened = (data as { case: OpenedCase }).case, locale = localeOf(w), account = isVisitor(w.actor) ? null : w.actor;
  // Without the database, the route only had the address that was typed: for an account it is that of its profile.
  const { data: profile, error } = account ? await admin.from("profiles").select("email").eq("id", account).maybeSingle() : { data: null, error: null };
  if (error) return false;
  const email = (profile?.email as string | null) || c.email;
  await notifyUserTicketCreated({ toEmail: email, locale, ticketRef: supportTicketRef(opened.id, opened.created_at, opened.case_number) });
  await auditUserAction(admin, new Request(`${site()}/api/contact`, { method: "POST" }), {
    actorUserId: account, actorRole: account ? "user" : "guest", action: "support.ticket_create", entityTable: "support_tickets", entityId: opened.id, entityOwnerUserId: account,
    afterData: { subject: c.subject, topic: c.topic ?? null, email, has_account: !!account }, metadata: { message_length: String(c.message).length, locale, waited: true },
  });
  return true;
}
/** A case without an account that was refused later, or is detained: there is no bell, so it is told where they asked to be answered. */
export async function tellGuest(w: Waiting, held?: true): Promise<void> {
  const c = w.input.case as Row & { email: string }, locale = localeOf(w), subject = String(c.subject);
  try {
    const t = await getTranslations({ locale, namespace: held ? "supportTickets.heldEmail" : "supportTickets.notSavedEmail" });
    await sendBrevoEmail({
      to: c.email, purpose: "support", eventKey: `${held ? "support-held" : "support-not-saved"}:${w.act}`, subject: t("subject"),
      html: brandedEmailDocument({ title: t("title"), bodyHtml: `<p>${escaparHtml(t("body", { subject }))}</p><p><a href="${site()}/${locale}/soporte">${escaparHtml(t("open"))}</a></p>` }),
    });
  } catch { /* the e-mail is the only way to tell them: there is nothing else to try */ }
}
