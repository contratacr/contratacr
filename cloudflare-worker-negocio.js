import { DurableObject } from "cloudflare:workers";
import { Core } from "./src/lib/pro/core/core";
import { deliver, deliverClosed } from "./src/lib/pro/core/deliver";

// Business Worker (docs/infra/negocio-en-objetos.md): one Durable Object with SQLite per business of "Administrar mi negocio". Its own Worker, so main, Pro and
// aux never carry a Durable Object migration. No public URL: only the NEGOCIO binding reaches it, and today nobody has that binding. With DATOS_D1 it writes the index
// of where each person has something (deliver.ts); without it, what it has to tell waits in its `outbox`.
//
// `ask` is the only way in for a person: who asks, with which role and in which business is decided inside, in each request, over the tables of this object
// (src/lib/pro/core/core.ts). The other methods are of the site itself.
/** For how long an erased business remembers when: a request that was read before that (at most a minute old) opens nothing again. */
const CLOSED_MS = 3_600_000;
const CLOSED = "closed";
/** An erased business that the index outside does not know about yet: {owner, life}. */
const GONE = "gone", TRIES = "tries";
/** How long an answer waits for the index: with it, the next screen already finds what was done. What does not arrive in time arrives with the alarm. */
const TELL_MS = 1_500, AGAIN_MS = 30_000, MOST_MS = 3_600_000;

export class Negocio extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    const { sql } = ctx.storage;
    this.core = new Core({
      exec: (text, ...values) => sql.exec(text, ...values),
      transaction: (work) => ctx.storage.transactionSync(work),
      now: () => this.now(),
      log: (line) => console.log(JSON.stringify(line)),
    }, (owner) => env.NEGOCIO.idFromName(owner).equals(ctx.id) && !this.closed());
  }
  now() { return Date.now(); }
  closed() { return this.ctx.storage.kv.get(CLOSED) !== undefined; }

  /** {owner, session, command, id, args} -> {ok, value, repeated} or {ok: false, code, message}. It never throws for something the person did. */
  async ask(call) {
    const answer = await this.core.ask(call);
    if (this.core.store.written) await this.tellSoon();
    return answer;
  }

  /** What the index outside has to know goes there now, and with the alarm if it could not. Whoever changed something is never told that it failed because of this. */
  async tellSoon() {
    if (!this.env.DATOS_D1 || !(this.ctx.storage.kv.get(GONE) || this.core.outbox(1).length)) return;
    await this.ctx.storage.setAlarm(this.now() + AGAIN_MS);
    let timer; const late = new Promise((ready) => { timer = setTimeout(ready, TELL_MS); });
    await Promise.race([this.tell(), late]); clearTimeout(timer);
  }
  /** One at a time, in order, until there is nothing left. True when there is nothing left. */
  tell() { return (this.telling ??= this.tellAll().finally(() => { this.telling = null; })); }
  async tellAll() {
    const { DATOS_D1: db } = this.env, { kv } = this.ctx.storage;
    if (!db) return true;
    try {
      const gone = kv.get(GONE); if (gone) { await deliverClosed(db, gone.owner, gone.life, this.now()); if (kv.get(GONE)?.life === gone.life) kv.delete(GONE); }
      for (let all = this.core.outbox(); all.length; all = this.core.outbox()) {
        const of = this.core.name(); await deliver(db, of.owner, of.life, all, this.now());
        // While it was being written the business may have been erased: what is there now is of another one.
        if (this.core.name()?.life === of.life) this.core.outboxDone(all.at(-1).n);
      }
      if (kv.get(TRIES)) kv.delete(TRIES);
      await this.nextAlarm(); return true;
    } catch (error) {
      console.log(JSON.stringify({ core: "index", code: "failed", message: error instanceof Error ? error.message.slice(0, 120) : "" }));
      const tries = (kv.get(TRIES) ?? 0) + 1; kv.put(TRIES, tries);
      await this.ctx.storage.setAlarm(this.now() + Math.min(MOST_MS, AGAIN_MS * 2 ** Math.min(tries, 10))); return false;
    }
  }
  /** With nothing left to tell, only an erased business has something to wait for. */
  async nextAlarm() {
    const closed = this.ctx.storage.kv.get(CLOSED);
    if (closed === undefined) await this.ctx.storage.deleteAlarm(); else await this.ctx.storage.setAlarm(Math.max(this.now(), closed + CLOSED_MS));
  }

  /** The reminders of appointments (src/lib/pro/core/reminders-today.ts): what is due now and what was given and no longer is right; and what was done with each. */
  dueReminders({ owner, now }) { return this.core.dueReminders(owner, now); }
  reminderGiven({ owner, given }) { this.core.reminderGiven(owner, given); }
  reminderStale({ owner, stale }) { this.core.reminderStale(owner, stale); }

  hasFile({ owner, key }) { return this.core.hasFile(owner, key); }
  filesOf({ owner }) { return this.core.filesOf(owner); }
  /** An account was deleted. The one of the owner takes the whole business with it, now. */
  async accountDeleted({ owner, person }) {
    if (!this.env.NEGOCIO.idFromName(owner).equals(this.ctx.id)) throw new Error("Another business");
    if (person !== owner) { this.core.forgetPerson(person); return this.tellSoon(); }
    await this.empty(owner);
    this.ctx.storage.kv.put(CLOSED, this.now());
    await this.nextAlarm(); await this.tellSoon();
  }
  /** Nothing of it is left here; that it is gone is still to be told outside. */
  async empty(owner) {
    const { storage } = this.ctx, gone = storage.kv.get(GONE), life = this.core.name()?.life ?? gone?.life;
    this.core.store.forget();
    await storage.deleteAlarm(); await storage.deleteAll();
    this.core.store.forget();
    if (life !== undefined) storage.kv.put(GONE, { owner, life });
  }
  async alarm() {
    if (!(await this.tell())) return;
    const closed = this.ctx.storage.kv.get(CLOSED);
    if (closed !== undefined && this.now() >= closed + CLOSED_MS) await this.ctx.storage.deleteAll();
  }

  /** The transfer of a whole business (docs/infra/negocio-en-objetos.md, section 8). `erase`: what was brought to be tried goes, and it may be brought again. */
  async receive({ owner, tables, version }) { const got = this.core.receive(owner, tables, version); if (got.ok) await this.tellSoon(); return got; }
  /** All that the index has to know of this business, again: for when its tables were made later, or made again. */
  async retell({ owner }) { const there = this.core.retell(owner); if (there) await this.tellSoon(); return there && !this.core.outbox(1).length; }
  /** What the business is and its modules, when the database changes them (edition-today.ts). */
  edition({ owner, now }) { return this.core.edition(owner, now); }
  /** On its way back to the database: only read. `on` false: it stays. */
  hold({ owner, on }) { return this.core.hold(owner, on); }
  everything({ owner }) { return this.core.everything(owner); }
  async erase({ owner }) {
    if (!this.env.NEGOCIO.idFromName(owner).equals(this.ctx.id)) throw new Error("Another business");
    if (this.closed()) return;
    await this.empty(owner); await this.tellSoon();
  }

  /** What the index outside has to know, in order; `done` when it was written there. */
  outbox(limit) { return this.core.outbox(limit); }
  outboxDone(upTo) { this.core.outboxDone(upTo); }
}

const worker = {
  fetch() { return new Response(null, { status: 404 }); },
};
export default worker;
