import type { Command, Context } from "./command";
import { COMMANDS } from "./commands";
import { tellEverything } from "./deliver";
import { codeOf, refuse, type CoreCode } from "./errors";
import { authorize, demand, standing } from "./permissions";
import { UUID, validSession, type CoreSession, type Signed } from "./session";
import { fingerprint, Store, type Host, type Value } from "./store";
import { nameOf } from "./command";
import { dropHandovers } from "./handover";
import { dropCrew } from "./crewtalk";
import * as reminders from "./reminders";
import { dropMessages } from "./messages";
import { dropLead } from "./opportunity";
import type { ObjectTables } from "./transfer";
import { everything, receive, type Received } from "./transfer-store";

export type Call = { owner: string; session: CoreSession; command: string; id?: string; args?: Record<string, unknown> };
export type EditionNow = { edition: string; tier: string; active: boolean; seen: number; modules: { module: string; enabled: boolean; source: string; revision: number; updatedAt: number }[] };
export type Answer = { ok: true; value: unknown; repeated: boolean } | { ok: false; code: CoreCode; message: string };
const NO = { ok: false, code: "42501", message: "Forbidden" } as const;
/** Undoes a transaction whose answer is kept. */
const UNDONE = Symbol("undone");
const find = (name: unknown): Command | undefined => (typeof name === "string" && Object.hasOwn(COMMANDS, name) ? COMMANDS[name as keyof typeof COMMANDS] : undefined);

/** One business. There is no way in that skips `ask`: who asks is judged there, inside the object, before any command and before saying whether something was done already. */
export class Core {
  readonly store: Store;
  constructor(private readonly host: Host, private readonly mine: (owner: string) => boolean) { this.store = new Store(host); }

  async ask(call: Call): Promise<Answer> {
    const command = find(call?.command), { store, host } = this;
    store.read = store.written = 0;
    // The name of the command is the only one that is written down: neither who, nor which business, nor what.
    const done = (answer: Answer): Answer => { host.log({ core: command ? call.command : "unknown", code: answer.ok ? "ok" : answer.code, repeated: answer.ok && answer.repeated, read: store.read, written: store.written }); return answer; };
    if (!command) return done({ ok: false, code: "22023", message: "Unknown command" });
    if (!UUID.test(call.owner) || !this.mine(call.owner)) return done(NO);
    const args = call.args ?? {}, id = call.id ?? "";
    if (typeof args !== "object" || Array.isArray(args) || (command.write && !UUID.test(id))) return done({ ok: false, code: "22023", message: "Invalid action id" });
    // The only pause, before anything is read: from here on nothing else runs in this object until it ends.
    const hash = command.write ? await fingerprint([call.command, args]) : ""; let kept: Answer | null = null;
    try {
      return done(store.transaction(() => {
        const answer = this.perform(command, call, args, id, hash);
        // On its way back to the database a look leaves no trace (that it was opened, a number of a charge): what it wrote there would be one more difference (transfer-today.ts).
        if (!command.write && store.written && store.opened() && store.meta("held") !== null) { kept = answer; throw UNDONE; }
        return answer;
      }));
    } catch (error) {
      if (error === UNDONE) { store.written = 0; return done(kept!); }
      return done({ ok: false, ...codeOf(error) });
    }
  }

  private perform(command: Command, call: Call, args: Record<string, unknown>, id: string, hash: string): Answer {
    const { store, host } = this, now = host.now(), { owner } = call;
    if (!validSession(call.session, owner, now)) refuse("42501", "Forbidden");
    // What a public profile shows, and what somebody has a link for, is asked without a person, and does not look for one.
    const open = command.route === "public" || command.route === "link";
    if (!call.session.person && !open) refuse("42501", "Forbidden");
    const session = call.session as Signed, person = session.person?.id ?? null;
    if (!store.opened()) {
      // Only its owner opens a business; for anybody else there is nothing here.
      if (person !== owner || !standing(store, session, now)) { if (command.route !== "question" && !open) refuse("42501", "Forbidden"); return { ok: true, value: command.run({ store, now, owner, session, who: null, id }, args), repeated: false }; }
    }
    if (person === owner || store.opened()) store.migrate();
    // On its way back to the database it is only read, whatever the site believes (transfer-today.ts).
    const held = store.opened() && store.meta("held") !== null; if (held && command.write) refuse("XX000", "The business is on its way");
    // `life`: which opening of this business it is. One that is opened again after it was erased has a later one (deliver.ts).
    if (store.meta("owner") === null) { store.setMeta("owner", owner); store.setMeta("life", String(now)); }
    const who = standing(store, session, now), ctx: Context = { store, now, owner, session, who, id };
    let note: (() => void) | null = null;
    if (!held && who && !who.owner && session.person.email) store.run("update members set account_email = ?1 where person = ?2 and account_email <> ?1", session.person.email.trim().toLowerCase(), person);
    // From the first change on, nothing that arrives from the database takes its place (transfer-store.ts).
    if (command.write && store.meta("used") === null) store.setMeta("used", "1");
    if (open) return { ok: true, value: command.run(ctx, args), repeated: false };
    if (command.route === "person" || command.route === "client") { if (session.person.disabled || (command.route === "client" && !session.owner)) refuse("42501", "Forbidden"); }
    else if (command.route !== "question") {
      const [method, path] = command.route, verdict = demand(authorize(store, session, who, method, path, now));
      if (command.roles && !command.roles.includes(verdict.role)) refuse("42501", "Forbidden");
      if (command.write && !who!.owner) note = () => store.insert("activity", { at: now, person: session.person.id, person_name: nameOf(ctx), role: verdict.role, capability: verdict.capability, method, path });
    }
    if (!command.write) return { ok: true, value: command.run(ctx, args), repeated: false };
    const before = store.one<{ hash: string; result: string }>("select hash, result from receipts where person = ? and id = ?", person, id);
    if (before) {
      if (before.hash !== hash) refuse("22023", "Action id reused");
      command.again?.(ctx, args);
      return { ok: true, value: { ...(JSON.parse(before.result) as object), replayed: true }, repeated: true };
    }
    const value = command.run(ctx, args);
    note?.();
    store.insert("receipts", { person: session.person.id, id, command: call.command, hash, args: JSON.stringify(args), result: JSON.stringify(value), at: now });
    return { ok: true, value, repeated: false };
  }

  /** The reminders of appointments, for the site: not of any person, so not a command (reminders-today.ts). */
  dueReminders(owner: string, now: number): { due: reminders.Due[]; stale: reminders.Stale[] } {
    if (!UUID.test(owner) || !this.mine(owner) || !this.store.opened()) return { due: [], stale: [] };
    return this.store.transaction(() => { this.store.migrate(); if (this.store.meta("held") !== null) return { due: [], stale: [] }; return { due: reminders.due(this.store, owner, now), stale: reminders.stale(this.store) }; });
  }
  reminderGiven(owner: string, given: reminders.Given): void { this.changing(owner, () => reminders.given(this.store, given)); }
  reminderStale(owner: string, stale: reminders.Stale): void { this.changing(owner, () => reminders.invalidated(this.store, stale, this.host.now())); }
  private changing(owner: string, work: () => void): void {
    if (UUID.test(owner) && this.mine(owner) && this.store.opened()) this.store.transaction(() => { this.store.migrate(); this.store.setMeta("used", "1"); work(); });
  }

  /** Only to be read, or to be used again. False: there is no business here. */
  hold(owner: string, on: boolean): boolean {
    if (!UUID.test(owner) || !this.mine(owner) || !this.store.opened()) return false;
    this.store.transaction(() => { this.store.migrate(); if (on) this.store.setMeta("held", "1"); else this.store.run("delete from meta where key = 'held'"); }); return true;
  }
  /** What the business is and which modules it has, as the database says now: it is decided there. An answer that arrives late does not take the place of a newer one. */
  edition(owner: string, now: EditionNow): boolean {
    if (!UUID.test(owner) || !this.mine(owner) || !this.store.opened()) return false; const { store } = this;
    return store.transaction(() => {
      store.migrate(); if (Number(store.meta("edition_seen") ?? 0) > now.seen) return true;
      for (const [key, value] of [["edition", now.edition], ["tier", now.tier], ["edition_active", now.active ? "1" : "0"], ["edition_seen", String(now.seen)]]) store.setMeta(key, value);
      store.run("delete from modules"); for (const m of now.modules) store.insert("modules", { module: m.module, enabled: m.enabled ? 1 : 0, source: m.source, revision: m.revision, updated_at: m.updatedAt }); return true;
    });
  }
  /** Whether a file that somebody took away was put there again. */
  hasFile(owner: string, key: string): boolean { return UUID.test(owner) && this.mine(owner) && this.store.opened() && !!this.store.one("select 1 x from files where object_key = ?", key); }
  /** Where the bytes of all of its files are, and those that were still to go: for when the business goes. `entity` says in which store, by what they are of or by its name. */
  filesOf(owner: string): { entity: string; key: string }[] {
    if (!UUID.test(owner) || !this.mine(owner) || !this.store.opened()) return []; this.store.transaction(() => this.store.migrate());
    return this.store.all("select entity, object_key key from files where object_key <> '' union select coalesce(json_extract(value, '$'), 'lead'), key from outbox where topic = 'file' union select 'expense', object_key from expense_receipts");
  }
  /** What the outside has not heard yet, in order. */
  outbox(limit = 100): { n: number; topic: string; key: string; value: string; at: number }[] { return this.store.opened() ? this.store.all("select n, topic, key, value, at from outbox order by n limit ?", limit) : []; }
  outboxDone(upTo: number): void { if (this.store.opened()) this.store.run("delete from outbox where n <= ?", upTo); }
  /** Whose it is and which opening of it, for whoever delivers. `null`: it is not open. */
  name(): { owner: string; life: number } | null { return this.store.opened() && this.store.meta("owner") !== null ? { owner: this.store.meta("owner")!, life: Number(this.store.meta("life") ?? 1) } : null; }

  /** The whole business, from the tables of before; and all that it has, to compare it with them (transfer-store.ts). */
  receive(owner: string, tables: ObjectTables, version: number): Received { return UUID.test(owner) && this.mine(owner) ? receive(this.store, owner, tables, version, this.host.now()) : { ok: false, why: "used", message: "Another business" }; }
  retell(owner: string): boolean { if (!UUID.test(owner) || !this.mine(owner) || !this.store.opened()) return false; this.store.transaction(() => { this.store.migrate(); tellEverything(this.store, this.host.now()); }); return true; }
  everything(owner: string) { return UUID.test(owner) && this.mine(owner) ? everything(this.store) : null; }

  /** The account of somebody who worked here was deleted: what is only theirs goes; what they did in the business of another stays in its history, as in the database. */
  forgetPerson(person: string): void {
    if (!this.store.opened()) return;
    this.store.transaction(() => {
      this.store.migrate(); this.store.setMeta("used", "1");
      const tell = (topic: string, key: string) => this.store.insert("outbox", { topic, key, value: "null", at: this.host.now() });
      if (this.store.one("select 1 x from members where person = ?", person)) tell("member", person);
      for (const { id } of this.store.all<{ id: string }>("select id from requests where client = ?", person)) tell("request", id);
      for (const { id } of this.store.all<{ id: string }>("select id from quote_versions where recipient = ?", person)) tell("quote", id);
      for (const { file_id } of this.store.all<{ file_id: string }>("select file_id from job_files where client = ?", person)) tell("given", file_id);
      for (const table of ["members", "receipts", "notices", "notice_settings", "notice_channels", "notice_extras", "folder_access"]) this.store.run(`delete from ${table} where person = ?`, person as Value);
      // What they asked this business goes with them; a job that was agreed stays, with the name that the business has in its clients.
      for (const { id } of this.store.all<{ id: string }>("select id from requests where client = ?", person)) { dropLead(this.store, this.host.now(), "request", id); dropMessages(this.store, this.host.now(), id); }
      dropHandovers(this.store, this.host.now(), person); dropCrew({ store: this.store, now: this.host.now() }, person);
      this.store.run("delete from requests where client = ?", person);
      this.store.run("delete from job_invites where accepted_by = ?", person);
      this.store.run("delete from link_consents where client = ?", person);
      this.store.run("delete from job_opens where client = ?", person);
      // What they accepted of a plan of payments, and what they were told of it.
      for (const table of ["plan_acceptances", "plan_client_notices"]) this.store.run(`delete from ${table} where client = ?`, person as Value);
      this.store.run("update job_files set client = null, client_name = null where client = ?", person);
      this.store.run("delete from timers where person = ? and status in ('running', 'stopped')", person);
      this.store.run("update lead_assignments set person = null where person = ?", person);
    });
  }
}
