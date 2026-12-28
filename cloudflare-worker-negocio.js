import { DurableObject } from "cloudflare:workers";
import { Core } from "./src/lib/pro/core/core";

// Business Worker (docs/infra/negocio-en-objetos.md): one Durable Object with SQLite per business of "Administrar mi negocio". Its own Worker, so main, Pro and
// aux never carry a Durable Object migration. No public URL: only the NEGOCIO binding reaches it, and today nobody has that binding.
//
// `ask` is the only way in for a person: who asks, with which role and in which business is decided inside, in each request, over the tables of this object
// (src/lib/pro/core/core.ts). The other methods are of the site itself.
/** For how long an erased business remembers when: a request that was read before that (at most a minute old) opens nothing again. */
const CLOSED_MS = 3_600_000;
const CLOSED = "closed";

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
  ask(call) { return this.core.ask(call); }

  /** An account was deleted. The one of the owner takes the whole business with it, now. */
  async accountDeleted({ owner, person }) {
    if (!this.env.NEGOCIO.idFromName(owner).equals(this.ctx.id)) throw new Error("Another business");
    if (person !== owner) return this.core.forgetPerson(person);
    this.core.store.forget();
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
    this.core.store.forget();
    this.ctx.storage.kv.put(CLOSED, this.now());
    await this.ctx.storage.setAlarm(this.now() + CLOSED_MS);
  }
  async alarm() { if (this.closed()) await this.ctx.storage.deleteAll(); }

  /** The transfer of a whole business (docs/infra/negocio-en-objetos.md, section 8). `erase`: what was brought to be tried goes, and it may be brought again. */
  receive({ owner, tables, version }) { return this.core.receive(owner, tables, version); }
  everything({ owner }) { return this.core.everything(owner); }
  async erase({ owner }) {
    if (!this.env.NEGOCIO.idFromName(owner).equals(this.ctx.id)) throw new Error("Another business");
    if (this.closed()) return;
    this.core.store.forget();
    await this.ctx.storage.deleteAll();
    this.core.store.forget();
  }

  /** What the index outside has to know, in order; `done` when it was written there. */
  outbox(limit) { return this.core.outbox(limit); }
  outboxDone(upTo) { this.core.outboxDone(upTo); }
}

const worker = {
  fetch() { return new Response(null, { status: 404 }); },
};
export default worker;
