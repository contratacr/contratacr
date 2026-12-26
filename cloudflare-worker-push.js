import { DurableObject } from "cloudflare:workers";
import { CADUCA_MS, MAX_INTENTOS, esperaDelIntento } from "./src/lib/push/cola-reglas";

// Push queue Worker (docs/infra/push-do.md): one Durable Object per person with the pushes waiting for that person's phones.
// Its own Worker, so main, Pro and aux never carry a Durable Object migration (their versions can always be rolled back). No
// public URL: only the PUSH_COLA binding reaches it. It keeps identifiers and states, never a text or the token of a phone:
// the site reads those at the moment of sending, checks again that the push still makes sense, and answers how it went.
//
//   ofrecido -> pendiente -> enviando -> enviado | suprimido | fallido | dudoso        caducado, reemplazado: never sent
//
// `ofrecido` is not sent: the queue of the database still owns it. It becomes ours when the database closed its row
// (src/lib/push/cola.ts). `enviando` is on disk before the site is asked to send; if nobody says how it went, it is `dudoso`
// and it is not sent again. Only an answer that says "it was not sent" takes it back to `pendiente`, with one attempt less.
const GUARDA_MS = 24 * 3_600_000;
/** A confirmation that did not arrive: the object asks. */
const PREGUNTA_MS = 60_000;
/** The site did not get to look at it (another version, maintenance). */
const SIN_ATENDER_MS = 10 * 60_000;
const ESPERA_SITIO_MS = 50_000;
/** Ten slow sends still fit in the 15 minutes an alarm may last; the rest goes in the next one. */
const POR_ALARMA = 10;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export class ColaDePush extends DurableObject {
  ahora() { return Date.now(); }
  espera(intento) { return esperaDelIntento(intento); }

  sql(texto, ...valores) {
    const { sql } = this.ctx.storage;
    if (!this.lista) {
      sql.exec("create table if not exists cola(envio text primary key, aviso text not null, persona text not null, estado text not null, nacio integer not null, proximo integer not null, intento integer not null default 0, saltar text not null default '[]', llego integer not null default 0, cambio integer not null) without rowid");
      this.lista = true;
    }
    return sql.exec(texto, ...valores);
  }

  /** `envio`: the row of the database's queue, so the same push cannot enter twice. Nothing is sent until `confirmar`. */
  async ofrecer({ envio, aviso, persona, nacio }) {
    if (![envio, aviso, persona].every((x) => UUID.test(x)) || !Number.isSafeInteger(nacio)) throw new Error("Invalid push");
    if (!this.env.PUSH_COLA.idFromName(persona).equals(this.ctx.id)) throw new Error("Another person's queue");
    const ahora = this.ahora();
    this.sql("insert into cola(envio, aviso, persona, estado, nacio, proximo, cambio) values(?, ?, ?, 'ofrecido', ?, ?, ?) on conflict(envio) do update set proximo = excluded.proximo where estado = 'ofrecido'", envio, aviso, persona, nacio, ahora + PREGUNTA_MS, ahora);
    await this.programar();
  }

  /** The database closed its row: from here only this object sends it. Repeating it changes nothing. */
  async confirmar(envio) {
    this.tomar(envio);
    await this.programar();
  }

  tomar(envio) {
    const ahora = this.ahora();
    const [fila] = this.sql("update cola set estado = 'pendiente', proximo = ?, cambio = ? where envio = ? and estado = 'ofrecido' returning aviso, nacio", ahora, ahora, envio).toArray();
    // A chat has one notice and the push shows its latest text: an earlier one still waiting would ring twice with the same words.
    if (fila) this.sql("update cola set estado = 'reemplazado', cambio = ? where aviso = ? and envio <> ? and estado = 'pendiente' and nacio <= ?", ahora, fila.aviso, envio, fila.nacio);
  }

  /** The account was deleted. */
  async borrar() {
    this.lista = false;
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
  }

  /** The runtime runs one alarm of an object at a time and repeats it if it dies: whatever is still `enviando` at the start is of a run that did not finish. */
  async alarm() {
    const colgados = this.sql("update cola set estado = 'dudoso', cambio = ? where estado = 'enviando' returning envio", this.ahora()).toArray();
    for (const { envio } of colgados) await this.sitio({ accion: "anotar", envio, estado: "dudoso" });
    for (let i = 0; i < POR_ALARMA; i += 1) {
      const ahora = this.ahora();
      const tarde = this.sql("update cola set estado = 'caducado', cambio = ? where estado in ('ofrecido', 'pendiente') and nacio <= ? returning envio", ahora, ahora - CADUCA_MS).toArray();
      for (const { envio } of tarde) await this.sitio({ accion: "anotar", envio, estado: "caducado" });
      const [fila] = this.sql("select * from cola where estado in ('ofrecido', 'pendiente') and proximo <= ? order by nacio, envio limit 1", this.ahora()).toArray();
      if (!fila) break;
      if (fila.estado === "ofrecido") await this.preguntar(fila);
      else await this.enviar(fila);
    }
    this.sql("delete from cola where estado not in ('ofrecido', 'pendiente', 'enviando') and cambio <= ?", this.ahora() - GUARDA_MS);
    await this.programar();
  }

  /** Whose is it? Only the database knows whether it closed its row. */
  async preguntar(fila) {
    const { dueno } = (await this.sitio({ accion: "consultar", envio: fila.envio })) ?? {};
    if (dueno === true) this.tomar(fila.envio);
    // `proximo`: offered again in the meantime, the answer is about the time before.
    else if (dueno === false) this.sql("delete from cola where envio = ? and estado = 'ofrecido' and proximo = ?", fila.envio, fila.proximo);
    else this.sql("update cola set proximo = ? where envio = ? and estado = 'ofrecido'", this.ahora() + 5 * PREGUNTA_MS, fila.envio);
  }

  async enviar(fila) {
    const intento = fila.intento + 1, saltar = JSON.parse(fila.saltar);
    this.sql("update cola set estado = 'enviando', intento = ?, cambio = ? where envio = ? and estado = 'pendiente'", intento, this.ahora(), fila.envio);
    await this.ctx.storage.sync();
    const r = await this.sitio({ accion: "enviar", envio: fila.envio, aviso: fila.aviso, persona: fila.persona, saltar });
    const quedar = (estado, { proximo = fila.proximo, gastado = intento, llego = fila.llego } = {}) =>
      this.sql("update cola set estado = ?, proximo = ?, intento = ?, saltar = ?, llego = ?, cambio = ? where envio = ? and estado = 'enviando'", estado, proximo, gastado, JSON.stringify(saltar), llego, this.ahora(), fila.envio);
    const cerrar = async (estado) => { quedar(estado); await this.sitio({ accion: "anotar", envio: fila.envio, estado }); };
    // A newer message of the same chat arrived meanwhile: it carries the words.
    const hayOtro = () => this.sql("select 1 from cola where aviso = ? and envio <> ? and nacio >= ? and estado <> 'ofrecido' limit 1", fila.aviso, fila.envio, fila.nacio).toArray().length > 0;
    const otraVez = (llego) => (hayOtro() ? quedar("reemplazado", { llego }) : intento < MAX_INTENTOS ? quedar("pendiente", { proximo: this.ahora() + this.espera(intento), llego }) : llego ? quedar("enviado", { llego }) : cerrar("fallido"));
    if (!r) return cerrar("dudoso");
    if (r.sinAtender) return quedar("pendiente", { proximo: this.ahora() + SIN_ATENDER_MS, gastado: fila.intento });
    if (r.suprimido) return quedar(fila.llego ? "enviado" : "suprimido");
    if (r.antes) return otraVez(fila.llego);
    if (!Array.isArray(r.telefonos)) return cerrar("dudoso");
    // Per phone: only the ones that surely did not get it are tried again.
    const hubo = (como) => r.telefonos.some((t) => t.como === como), llego = fila.llego || hubo("llego") ? 1 : 0;
    for (const t of r.telefonos) if (t.como !== "reintentar") saltar.push(t.id);
    if (hubo("reintentar")) return otraVez(llego);
    if (llego) return quedar("enviado", { llego });
    return cerrar(hubo("duda") ? "dudoso" : "fallido");
  }

  /** null: nobody knows whether it was done. `sinAtender`: it certainly was not. */
  async sitio(objeto) {
    const { SITIO, SITIO_URL, PUSH_WORKER_SECRET } = this.env;
    if (!PUSH_WORKER_SECRET) return { sinAtender: true };
    let res, cuerpo;
    // Cleared at the end: a timer still waiting keeps the object awake, and awake time is what costs.
    const corte = new AbortController(), reloj = setTimeout(() => corte.abort(), ESPERA_SITIO_MS);
    try {
      res = await SITIO.fetch(new Request(`${SITIO_URL}/api/internal/push/drain`, {
        method: "POST", redirect: "manual", signal: corte.signal,
        headers: { authorization: `Bearer ${PUSH_WORKER_SECRET}`, "content-type": "application/json" }, body: JSON.stringify({ objeto }),
      }));
      cuerpo = await res.json().catch(() => null);
      if (cuerpo?.objeto) return cuerpo.objeto;
    } catch { return null; } finally { clearTimeout(reloj); }
    // Answered by something before the sender: an earlier version (200 without our part), the secret, a redirect, maintenance.
    return res.status < 500 || res.headers.has("x-ccr-mantenimiento") || cuerpo?.error === "push_worker_not_configured" ? { sinAtender: true } : null;
  }

  async programar() {
    const [{ activo, ultimo }] = this.sql("select min(case when estado in ('ofrecido', 'pendiente') then proximo end) activo, max(cambio) ultimo from cola").toArray();
    if (ultimo === null) return this.borrar();
    const cuando = activo ?? ultimo + GUARDA_MS, puesta = await this.ctx.storage.getAlarm();
    if (puesta === null || puesta > cuando) await this.ctx.storage.setAlarm(cuando);
  }
}

const worker = {
  fetch() { return new Response(null, { status: 404 }); },
};
export default worker;
