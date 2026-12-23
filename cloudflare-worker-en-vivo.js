import { DurableObject } from "cloudflare:workers";
import { ContadorDeVisitas } from "./src/lib/en-vivo/contador";

// Live counter Worker (docs/infra/prod-worker-split.md, "Contador en vivo"): one Durable Object that adds up the visits of every data center.
// It is its own Worker so that the main Worker never carries a Durable Object migration (its versions can always be rolled
// back) and so that publishing the site does not restart the count. No public URL: only the EN_VIVO binding reaches it.
const LATIDO_MS = 45_000;
const VACIO = "vacio";

export class ContadorEnVivo extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.latido = null;
    // The only thing ever written to disk is this flag: "it went to sleep with nobody in the window", so the next start
    // knows that its zero is a real zero. After any other restart the count says since when it is counting.
    ctx.blockConcurrencyWhile(async () => {
      const vacio = (await ctx.storage.get(VACIO)) === true;
      const ahora = Date.now();
      this.contador = new ContadorDeVisitas(vacio ? 0 : ahora, ahora);
      if (!vacio) await this.despertar();
    });
  }

  // An idle object leaves memory in seconds, and the count lives only there: while somebody is in the window a timer keeps
  // it from hibernating and an alarm keeps it from being evicted.
  async despertar() {
    if (this.latido) return;
    await this.ctx.storage.delete(VACIO);
    await this.ctx.storage.setAlarm(Date.now() + LATIDO_MS);
    this.latido = setInterval(() => {}, LATIDO_MS);
  }

  async alarm() {
    if (!this.contador.puedeDormir(Date.now())) {
      await this.ctx.storage.setAlarm(Date.now() + LATIDO_MS);
      return;
    }
    await this.ctx.storage.put(VACIO, true);
    clearInterval(this.latido);
    this.latido = null;
  }

  async anotar(visitas) {
    await this.despertar();
    await this.contador.registrar(visitas, Date.now());
  }

  async resumen() {
    return this.contador.resumen(Date.now());
  }
}

const worker = {
  fetch() { return new Response(null, { status: 404 }); },
};
export default worker;
