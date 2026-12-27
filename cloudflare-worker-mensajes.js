import { DurableObject } from "cloudflare:workers";
import { BUZON_MAX, BUZON_TANDA, CAMBIOS, CAMBIO_MS, CIERRE_MS, GUARDA_MS, HILO_MAX, HILO_VALE_MS, HILO_VIDA_MS, RECIENTE_MS, hiloPara } from "./src/lib/direct-chat/objeto-reglas";

// Conversations Worker (docs/infra/mensajes-do.md): one Durable Object per conversation of direct messages, in SHADOW. The database is still the one
// that saves, orders and answers; the object numbers the same sends as they arrive, keeps the key of each one, and says where the two differ.
// Its own Worker, so main, Pro and aux never carry a Durable Object migration. No public URL: only the MENSAJES binding reaches it.
//
// In shadow it keeps no text: identifiers, hours and fingerprints, for a week. The two people are fixed when it is opened, from the row of the
// conversation, and every method says for whom it is asked. The rules are the ones of the database: the two write while it is open, whoever wrote a
// message edits or deletes it, and only whoever blocked takes the block away.
// To be read again (section 11, apart from the shadow and with its own tables) it keeps the last read of Supabase, for an hour at most. Only `leer` gives
// back what somebody wrote, to one of the two, without who hid what.
// A message may be saved here first (section 12), and an edit, a deletion, a reading or a block (section 13): it waits in `buzon`, in order, until Supabase has
// it, and then its text leaves. Until then only whoever wrote it can see it; what takes something away counts for the two.
// When an account of the two is deleted all of it goes at once, and for an hour it only remembers when: a call that began before that (`pedida`) and arrives
// after makes nothing again (section 14).
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** The clock of the database is another one: what was saved while the object was being opened is not counted as missing. */
const MARGEN_MS = 5_000;
const SIN = { diferencias: [], notas: [] };

export class Conversacion extends DurableObject {
  constructor(ctx, env) { super(ctx, env); this.frio = true; }
  ahora() { return Date.now(); }

  sql(texto, ...valores) { return this.ctx.storage.sql.exec(texto, ...valores); }
  uno(texto, ...valores) { return this.sql(texto, ...valores).toArray()[0]; }

  /** Only `abrir` makes the tables: asking an object that was never opened, or was erased, leaves nothing behind. */
  abierta() { return (this.lista ??= !!this.uno("select 1 x from sqlite_master where name = 'datos'")); }

  /** {datos} or {no}: whether this person may ask anything here. */
  quien({ ronda, persona }) {
    const datos = this.abierta() && this.uno("select * from datos");
    if (!datos || datos.ronda !== ronda) return { no: "falta" };
    return persona === datos.cliente || persona === datos.profesional ? { datos } : { no: "persona" };
  }

  /** The same round again changes nothing: neither who takes part nor whether it is blocked. A later round starts from zero. */
  async abrir({ conversacion, ronda, partes, estado, bloqueo, pedida }) {
    if (![conversacion, ...partes].every((x) => UUID.test(x)) || partes.length !== 2 || partes[0] === partes[1] || !Number.isSafeInteger(ronda)) throw new Error("Invalid conversation");
    if (!this.env.MENSAJES.idFromName(conversacion).equals(this.ctx.id)) throw new Error("Another conversation");
    if (this.atrasada(pedida)) return;
    if (this.abierta()) {
      if (this.uno("select ronda from datos").ronda >= ronda) return;
      this.sql("delete from mensajes");
    } else {
      this.sql("create table datos(uno integer primary key check(uno = 1), conversacion text not null, ronda integer not null, cliente text not null, profesional text not null, estado text not null, bloqueo text, desde integer not null, dudaba integer)");
      // `n` is the order. `llamadas`: how many are sending it right now with the same key. `libre`: it did not arrive by the usual way, so its order says nothing.
      this.sql("create table mensajes(n integer primary key autoincrement, persona text not null, llave text not null, pedido text not null, huella text not null, id text unique, creado text, empezo integer not null, termino integer, libre integer not null default 0, llamadas integer not null default 1, borrado integer not null default 0, ocultos text not null default '', cambio integer not null, unique(persona, llave))");
      this.lista = true;
    }
    this.sql("insert or replace into datos(uno, conversacion, ronda, cliente, profesional, estado, bloqueo, desde) values(1, ?, ?, ?, ?, ?, ?, ?)", conversacion, ronda, ...partes, estado, bloqueo, this.ahora());
    await this.despertar();
  }

  /** Before the database answers. The number is given here, one at a time. */
  recibir({ ronda, persona, llave, pedido, huella, empezo, libre }) {
    const frio = this.frio, { datos, no } = this.quien({ ronda, persona }); this.frio = false;
    if (no) return { no, frio };
    if (datos.estado !== "open") return { no: "cerrada", frio };
    const antes = this.uno("select n, pedido from mensajes where persona = ? and llave = ?", persona, llave);
    if (antes && antes.pedido !== pedido) return { no: "llave", frio };
    if (antes) { this.sql("update mensajes set llamadas = llamadas + 1 where n = ?", antes.n); return { n: antes.n, repetido: true, frio }; }
    return { n: this.anotar({ persona, llave, pedido, huella, empezo, libre: libre ? 1 : 0 }), frio };
  }

  anotar({ persona, llave, pedido = "", huella, empezo, libre, id = null, creado = null, termino = null, borrado = 0 }) {
    return this.uno("insert into mensajes(persona, llave, pedido, huella, empezo, libre, id, creado, termino, borrado, cambio) values(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) returning n", persona, llave, pedido, huella, empezo, libre, id, creado, termino, borrado, this.ahora()).n;
  }

  /** The database saved it: is it what arrived here, and in its place? */
  confirmar({ ronda, persona, llave, id, huella, creado, empezo, termino, cambiado }) {
    const { no } = this.quien({ ronda, persona });
    if (no) return { no, ...SIN };
    const ya = this.uno("select n from mensajes where id = ?", id);
    if (ya) return { n: ya.n, ...SIN };
    const fila = this.uno("select * from mensajes where persona = ? and llave = ?", persona, llave), nuevo = { persona, huella, empezo, id, creado, termino, libre: 1 };
    if (!fila) return { n: this.anotar({ ...nuevo, llave }), diferencias: [{ que: "perdido", id }], notas: [] };
    if (fila.id) return { n: this.anotar({ ...nuevo, llave: id }), diferencias: [{ que: "doble", id }], notas: [] };
    this.sql("update mensajes set id = ?, creado = ?, huella = ?, termino = ?, cambio = ? where n = ?", id, creado, huella, termino, this.ahora(), fila.n);
    const diferencias = !cambiado && huella !== fila.huella ? [{ que: "contenido", id }] : [], notas = [];
    if (!fila.libre) {
      // The other order in the database, among the last 200. Two sends that crossed have no order of their own, so either is right; one that began after the other ended does.
      const { cruzados, orden } = this.uno(`select coalesce(sum(junto), 0) cruzados, coalesce(sum(1 - junto), 0) orden from
        (select (empezo <= ?1 and termino >= ?2) junto from mensajes where n > ?3 - 200 and id is not null and libre = 0 and ((n < ?3 and creado > ?4) or (n > ?3 and creado < ?4)))`, termino, fila.empezo, fila.n, creado);
      if (orden) diferencias.push({ que: "orden", id });
      if (cruzados) notas.push("cruzado");
      if (this.uno("select 1 x from mensajes where n > ?2 - 200 and creado = ?1 and n <> ?2 limit 1", creado, fila.n)) notas.push("misma_hora");
    }
    return { n: fila.n, diferencias, notas };
  }

  /** The database said that it did not save it. In doubt nobody calls this: the retry, or the next comparison, says what happened. */
  rechazar({ ronda, persona, llave }) {
    if (this.quien({ ronda, persona }).no) return;
    this.sql("update mensajes set llamadas = llamadas - 1 where persona = ? and llave = ? and id is null", persona, llave);
    this.sql("delete from mensajes where persona = ? and llave = ? and id is null and llamadas < 1", persona, llave);
  }

  /** {fila} or {no}. A message from before the object was opened is not here: `falta`. */
  suyo({ ronda, persona, id }, autor) {
    const { no } = this.quien({ ronda, persona }), fila = no ? null : this.uno("select * from mensajes where id = ?", id);
    return no ? { no } : !fila ? { no: "falta" } : autor && fila.persona !== persona ? { no: "persona" } : { fila };
  }
  editar(cambio) {
    const { fila, no } = this.suyo(cambio, true);
    if (no) return { no };
    if (this.uno("select estado from datos").estado !== "open") return { no: "cerrada" };
    // Deleted always wins, whatever arrives later.
    this.sql("update mensajes set huella = ?, cambio = ? where n = ? and borrado = 0", cambio.huella, this.ahora(), fila.n);
    return {};
  }
  eliminar(cambio) {
    const { fila, no } = this.suyo(cambio, true);
    if (!no) this.sql("update mensajes set borrado = 1, huella = '', cambio = ? where n = ?", this.ahora(), fila.n);
    return no ? { no } : {};
  }
  ocultar(cambio) {
    const { fila, no } = this.suyo(cambio, false);
    if (!no) this.esconder(fila, cambio.persona, true);
    return no ? { no } : {};
  }
  esconder(fila, persona, si) {
    const ocultos = new Set(fila.ocultos.split(" ").filter(Boolean));
    if (si) ocultos.add(persona); else ocultos.delete(persona);
    this.sql("update mensajes set ocultos = ?, cambio = ? where n = ?", [...ocultos].join(" "), this.ahora(), fila.n);
  }

  bloquear(cambio) {
    const { datos, no } = this.quien(cambio);
    if (!no && datos.estado === "open") this.sql("update datos set estado = 'blocked', bloqueo = ?, dudaba = null", cambio.persona);
    return no ? { no } : {};
  }
  desbloquear(cambio) {
    const { datos, no } = this.quien(cambio);
    if (no) return { no };
    if (datos.estado === "blocked" && datos.bloqueo !== cambio.persona) return { no: "persona" };
    this.sql("update datos set estado = 'open', bloqueo = null, dudaba = null");
    return {};
  }
  puede(quien) {
    const { datos, no } = this.quien(quien);
    return no ? { no } : datos.estado === "open" ? {} : { no: "cerrada" };
  }

  /** What one of the two just read from the database. Each difference is said once: after that the object keeps what the database says. */
  comparar({ ronda, persona, estado, bloqueo, leido, mensajes }) {
    const { datos, no } = this.quien({ ronda, persona });
    if (no) return { no, ...SIN };
    const diferencias = [], notas = [], antes = leido - RECIENTE_MS, vistos = new Set(mensajes.map((m) => m.id));
    const decir = (que, id) => diferencias.push(id ? { que, id } : { que });
    if (estado === datos.estado) this.sql("update datos set dudaba = null where dudaba is not null");
    // A block has no hour in the database: it only counts if it is still different a minute later.
    else if (!datos.dudaba) this.sql("update datos set dudaba = ?", leido);
    else if (datos.dudaba < antes) { decir("estado"); this.sql("update datos set estado = ?, bloqueo = ?, dudaba = null", estado, bloqueo); }
    for (const m of mensajes) {
      const hora = Date.parse(m.creado);
      if (hora < datos.desde + MARGEN_MS || hora > antes || m.cambio > antes) continue;
      const fila = this.uno("select * from mensajes where id = ?", m.id);
      if (!fila) {
        // Its confirmation was lost: what arrived is still here, waiting.
        const espera = this.uno("select n from mensajes where id is null and persona = ? and huella = ? order by n limit 1", m.de, m.huella);
        if (espera) { this.sql("update mensajes set id = ?, creado = ?, termino = ?, libre = 1, cambio = ? where n = ?", m.id, m.creado, hora, this.ahora(), espera.n); notas.push("rescatado"); continue; }
        decir("falta", m.id);
        this.anotar({ persona: m.de, llave: m.id, huella: m.borrado ? "" : m.huella, empezo: hora, termino: hora, id: m.id, creado: m.creado, libre: 1, borrado: m.borrado ? 1 : 0 });
        continue;
      }
      if (fila.cambio > antes) continue;
      if (fila.ocultos.includes(persona)) { decir("oculto", m.id); this.esconder(fila, persona, false); }
      if (!!fila.borrado !== m.borrado) decir("borrado", m.id);
      else if (!m.borrado && fila.huella !== m.huella) decir("contenido", m.id);
      else continue;
      this.sql("update mensajes set huella = ?, borrado = ?, cambio = ? where n = ?", m.borrado ? "" : m.huella, m.borrado ? 1 : 0, this.ahora(), fila.n);
    }
    if (mensajes.length) for (const fila of this.sql("select * from mensajes where id is not null and creado >= ? and creado <= ? and cambio <= ?", mensajes[0].creado, mensajes.at(-1).creado, antes).toArray()) {
      if (!vistos.has(fila.id) && !fila.ocultos.includes(persona)) { decir("sobra", fila.id); this.esconder(fila, persona, true); }
    }
    return { diferencias, notas };
  }

  /**
   * There is nothing left to keep; or, with `cuenta`, an account of the two was deleted: then it stays closed until `reabrir`, or for a minute, and what began
   * before never enters. Nothing is attended between erasing and closing.
   */
  async borrar({ cuenta = false } = {}) {
    await this.ctx.blockConcurrencyWhile(async () => {
      this.lista = this.leible = this.conBuzon = this.conCierre = false;
      await this.ctx.storage.deleteAlarm();
      await this.ctx.storage.deleteAll();
      if (!cuenta) return;
      const ahora = this.ahora();
      // Only hours: neither whose it was nor what it said.
      this.sql("create table cierre(uno integer primary key check(uno = 1), desde integer not null, cambio integer not null default 0, hasta integer not null)");
      this.sql("insert into cierre(uno, desde, hasta) values(1, ?, ?)", ahora + CAMBIO_MS, ahora + CIERRE_MS);
      this.conCierre = true;
      await this.ctx.storage.setAlarm(ahora + CIERRE_MS);
    });
  }
  /** What D1 noted of it is erased too: whatever begins from now on is noted again, so the next deletion finds it. */
  reabrir() { if (this.tieneCierre()) this.sql("update cierre set desde = ?", this.ahora()); }
  tieneCierre() { return (this.conCierre ??= !!this.uno("select 1 x from sqlite_master where name = 'cierre'")); }
  /** It began before the deletion, or does not say when it began. */
  atrasada(pedida) { return this.tieneCierre() && !(pedida > this.uno("select desde from cierre").desde); }
  revisarCierre() {
    if (!this.tieneCierre()) return null;
    const { hasta } = this.uno("select hasta from cierre");
    if (hasta > this.ahora()) return hasta;
    this.sql("drop table cierre"); this.conCierre = false;
    return null;
  }

  /** What is kept to be read again. `sello` is another one after each change: what was read before a change does not enter after it. */
  hilo(conversacion) {
    if (!UUID.test(conversacion) || !this.env.MENSAJES.idFromName(conversacion).equals(this.ctx.id)) throw new Error("Another conversation");
    if (!this.tieneHilo()) {
      this.sql("create table hilo(uno integer primary key check(uno = 1), sello text not null, vuelta text not null default '', leido integer not null default 0, datos text)");
      this.sql("create table hilo_texto(parte integer primary key, texto text not null)");
      this.sql("create table hilo_cambios(llave text primary key, hasta integer not null) without rowid");
      this.sql("insert into hilo(uno, sello) values(1, ?)", crypto.randomUUID());
      this.leible = true;
    }
    return this.uno("select * from hilo");
  }
  tieneHilo() { return (this.leible ??= !!this.uno("select 1 x from sqlite_master where name = 'hilo'")); }
  /** Also while a message waits here: Supabase does not have it, so what is read there is not the conversation. */
  cambiando() { return !!this.uno("select 1 x from hilo_cambios where hasta > ? limit 1", this.ahora()) || (this.tieneBuzon() && !!this.uno("select 1 x from buzon where estado = 'espera' limit 1")); }
  soltar() {
    this.sql("delete from hilo_texto");
    this.sql("update hilo set sello = ?, datos = null, leido = 0", crypto.randomUUID());
  }

  /** While a change is on its way nobody is given anything, not even what is needed to fill it. */
  async leer({ conversacion, persona, vuelta, pedida }) {
    this.esta(conversacion);
    if (this.atrasada(pedida) || (this.tieneCierre() && this.uno("select cambio from cierre").cambio > this.ahora())) return {};
    const hilo = this.hilo(conversacion), ahora = this.ahora();
    await this.antesDe(ahora + HILO_VIDA_MS);
    if (this.cambiando()) return {};
    const { sello } = hilo, guardado = this.guardado(hilo, vuelta);
    const suyo = guardado && hiloPara(guardado, this.textos(), persona);
    if (!suyo) return { sello };
    if (Math.max(hilo.leido, guardado.copiado ?? 0) > ahora - HILO_VALE_MS) return suyo;
    return guardado.huella ? { sello, renovable: { marcas: guardado.marcas ?? null } } : { sello };
  }
  /** What is kept, while it may still be given: never more than an hour after Supabase gave it. */
  guardado({ datos, leido, vuelta }, de) { return datos && vuelta === de && leido > this.ahora() - HILO_VIDA_MS ? JSON.parse(datos) : null; }
  textos() { return JSON.parse(this.sql("select texto from hilo_texto order by parte").toArray().map((t) => t.texto).join("")); }
  /** The copy in D1 said the same (`huella`) at `copiado`: good from then, if nothing changed since `leer` gave this `sello` (section 23). */
  renovar({ conversacion, persona, sello, vuelta, huella, copiado, confirma, marcas }) {
    if (!this.tieneHilo() || this.cambiando()) return {};
    const hilo = this.hilo(conversacion), guardado = hilo.sello === sello ? this.guardado(hilo, vuelta) : null;
    if (!guardado?.huella || guardado.huella !== huella) return {};
    const datos = { ...guardado, copiado: Math.min(copiado, this.ahora()), marcas, confirma: confirma ?? guardado.confirma }, suyo = hiloPara(datos, this.textos(), persona);
    if (!suyo) return {};
    this.sql("update hilo set datos = ?", JSON.stringify(datos));
    return suyo;
  }
  /** What Supabase gave: only if nothing changed since `leer` gave this `sello`. */
  async llenar({ conversacion, sello, vuelta, leido, mensajes, partes, estado, borrada, sinLeer, confirma, huella, marcas }) {
    if (!this.tieneHilo() || this.hilo(conversacion).sello !== sello || mensajes.length > HILO_MAX) return false;
    this.sql("delete from hilo_texto");
    // A value of the storage holds 2 MB.
    for (let i = 0; i * 500_000 < mensajes.length; i++) this.sql("insert into hilo_texto(parte, texto) values(?, ?)", i, mensajes.slice(i * 500_000, (i + 1) * 500_000));
    this.sql("update hilo set vuelta = ?, leido = ?, datos = ?", vuelta, leido, JSON.stringify({ partes, estado, borrada, sinLeer, confirma, huella, marcas }));
    await this.antesDe(this.ahora() + HILO_VIDA_MS);
    return true;
  }
  /** Before anything of the conversation is written, and after. */
  async cambiar({ conversacion, llave, pedida }) {
    this.esta(conversacion);
    // One that began before the deletion may still be being written: nothing is read here for as long as it would count, and nothing is made for it.
    if (this.atrasada(pedida)) { this.sql("update cierre set cambio = ?", this.ahora() + CAMBIO_MS); return; }
    this.hilo(conversacion); this.soltar();
    this.sql("delete from hilo_cambios where hasta <= ?", this.ahora());
    this.sql("insert or replace into hilo_cambios(llave, hasta) values(?, ?)", llave, this.ahora() + CAMBIO_MS);
    await this.antesDe(this.ahora() + HILO_VIDA_MS);
  }
  cambiado({ conversacion, llave }) {
    if (!this.tieneHilo()) return;
    this.hilo(conversacion); this.soltar();
    this.sql("delete from hilo_cambios where llave = ?", llave);
  }
  tieneBuzon() {
    if (this.conBuzon === undefined) {
      const tabla = this.uno("select sql from sqlite_master where name = 'buzon'");
      // One from when only text was saved here.
      if (tabla && !/\btipo\b/.test(tabla.sql)) for (const columna of ["tipo text not null default 'mensaje'", "datos text"]) this.sql(`alter table buzon add column ${columna}`);
      this.conBuzon = !!tabla;
    }
    return this.conBuzon;
  }
  esta(conversacion) { if (!UUID.test(conversacion) || !this.env.MENSAJES.idFromName(conversacion).equals(this.ctx.id)) throw new Error("Another conversation"); }
  /**
   * Saves the message, gives it its place and its hour, and only then answers. The same key again is the same message; one that Supabase refused may be tried
   * again, and goes to the end. `partes` comes from the row of the conversation, and never changes after the first time.
   * `tipo`: a change instead of a message; `datos`: its files, or what is changed. While a block waits nobody writes nor edits, whatever Supabase still says.
   */
  async escribir({ conversacion, partes, persona, llave, pedido, texto, responde, ultimo, limite, tipo = "mensaje", datos = null, pedida }) {
    this.esta(conversacion);
    if (![persona, llave, ...partes].every((x) => UUID.test(x)) || partes.length !== 2 || partes[0] === partes[1] || (responde !== null && !UUID.test(responde)) || typeof texto !== "string" || (!texto && tipo === "mensaje" && !datos) || texto.length > 4_000 || (tipo !== "mensaje" && !CAMBIOS.includes(tipo)) || (datos !== null && (typeof datos !== "string" || datos.length > 8_000))) throw new Error("Invalid message");
    if (this.ahora() > limite || this.atrasada(pedida)) return { no: "tarde" };
    if (!partes.includes(persona)) return { no: "persona" };
    if (!this.tieneBuzon()) {
      this.sql("create table buzon_de(uno integer primary key check(uno = 1), cliente text not null, profesional text not null, hora integer not null)");
      this.sql("create table buzon(n integer primary key autoincrement, id text not null unique, persona text not null, llave text not null, pedido text not null, texto text not null, responde text, creado integer not null, estado text not null default 'espera', rechazo text, cambio integer not null, tipo text not null default 'mensaje', datos text, unique(persona, llave))");
      this.sql("insert into buzon_de(uno, cliente, profesional, hora) values(1, ?, ?, 0)", ...partes);
      this.conBuzon = true;
    }
    const de = this.uno("select * from buzon_de");
    if (de.cliente !== partes[0] || de.profesional !== partes[1]) throw new Error("Another two people");
    const antes = this.uno("select * from buzon where persona = ? and llave = ?", persona, llave);
    if (antes && antes.pedido !== pedido) return { no: "llave" };
    const cola = () => this.pendientes({ conversacion });
    if (antes && ((antes.estado === "espera" && !antes.rechazo) || antes.estado === "guardado")) return { id: antes.id, creado: new Date(antes.creado).toISOString(), cola: cola(), ...(antes.datos ? { datos: antes.datos } : {}) };
    if ((tipo === "mensaje" || tipo === "editar") && this.uno("select 1 x from buzon where estado = 'espera' and tipo = 'bloquear' limit 1")) return { no: "cerrada", ...(antes?.datos ? { datos: antes.datos } : {}) };
    // What was waiting when somebody blocks is not delivered. A message still goes to Supabase, only to know whether it was already there: its answer may have
    // been lost, and until then nobody touches its files.
    if (tipo === "bloquear") {
      this.sql("update buzon set rechazo = 'cerrada', cambio = ? where estado = 'espera' and tipo = 'mensaje' and rechazo is not 'quitado'", this.ahora());
      this.sql("update buzon set estado = 'dicho', texto = '', datos = null, rechazo = 'cerrada', cambio = ? where estado = 'espera' and tipo = 'editar'", this.ahora());
    }
    // Reading again says the same and more: one of each person is enough.
    if (tipo === "leido") this.sql("delete from buzon where estado = 'espera' and tipo = 'leido' and persona = ?", persona);
    if (tipo !== "bloquear" && this.cuantos("espera") >= BUZON_MAX) return { no: "lleno" };
    if (antes) this.sql("delete from buzon where n = ?", antes.n);
    const id = crypto.randomUUID(), creado = Math.max(this.ahora(), de.hora + 1, ultimo + 1);
    this.sql("insert into buzon(id, persona, llave, pedido, texto, responde, creado, cambio, tipo, datos) values(?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", id, persona, llave, pedido, texto, responde, creado, this.ahora(), tipo, datos);
    this.sql("update buzon_de set hora = ?", creado);
    if (this.tieneHilo()) this.soltar();
    await this.antesDe(this.ahora() + GUARDA_MS);
    return { id, creado: new Date(creado).toISOString(), cola: cola() };
  }
  /** All of them, for an account that is deleted: no row of Supabase says where the audio of one that never arrived is. `fotos`: the photos and files instead. */
  audios({ conversacion, fotos = false }) {
    this.esta(conversacion);
    return this.tieneBuzon() ? this.sql("select datos from buzon where tipo = 'mensaje' and datos is not null").toArray().map((f) => JSON.parse(f.datos)).flatMap((d) => (fotos ? (d.archivos ?? []).map((a) => a.path) : [d.voz?.key])).filter(Boolean) : [];
  }
  enEspera(donde, ...valores) {
    return this.sql(`select id, persona, llave, pedido, texto, responde, creado, rechazo, tipo, datos from buzon where ${donde}`, ...valores).toArray().map((m) => ({ ...m, creado: new Date(m.creado).toISOString() }));
  }
  cuantos(estado) { return this.uno("select count(*) n from buzon where estado = ?", estado).n; }
  /** For whoever takes them to Supabase: always from the first one. */
  pendientes({ conversacion }) {
    this.esta(conversacion);
    if (!this.tieneBuzon()) return null;
    const { cliente, profesional } = this.uno("select * from buzon_de");
    return { partes: [cliente, profesional], mensajes: this.enEspera("estado = 'espera' order by n limit ?", BUZON_TANDA), rechazados: this.cuantos("rechazado") };
  }
  /** What Supabase did with them. That it has one always wins: a refusal of an earlier answer that arrives late says nothing. */
  entregado({ conversacion, resultados }) {
    this.esta(conversacion);
    if (!this.tieneBuzon()) return { quedan: 0, rechazados: 0 };
    for (const { id, rechazo, dicho } of resultados) {
      // Only a message is told later to whoever wrote it: a change that was refused leaves things as they were.
      const fila = rechazo ? this.uno("select tipo, rechazo from buzon where id = ?", id) : null;
      if (dicho || (rechazo && (fila?.tipo !== "mensaje" || fila.rechazo === "quitado"))) this.sql("update buzon set estado = 'dicho', texto = '', datos = null, rechazo = ?, cambio = ? where id = ? and estado in ('espera', 'rechazado')", rechazo, this.ahora(), id);
      else if (rechazo) this.sql("update buzon set estado = 'rechazado', rechazo = ?, cambio = ? where id = ? and estado = 'espera'", rechazo, this.ahora(), id);
      else this.sql("update buzon set estado = 'guardado', texto = '', datos = null, rechazo = null, cambio = ? where id = ? and estado <> 'guardado'", this.ahora(), id);
    }
    if (this.tieneHilo()) this.soltar();
    return { quedan: this.cuantos("espera"), rechazados: this.cuantos("rechazado") };
  }
  /** Only the ones that this person wrote: the other one sees a message when Supabase has it. */
  mios({ conversacion, persona }) {
    this.esta(conversacion);
    return this.tieneBuzon() ? this.enEspera("tipo = 'mensaje' and persona = ? and estado in ('espera', 'rechazado') and rechazo is not 'quitado' order by n", persona) : [];
  }
  /**
   * Whoever wrote a message that was refused does not want to see it any more. Nobody else, and never one that may still be delivered. One that waits only to know
   * whether Supabase had it goes on waiting, for its files; what Supabase says of it is not told.
   */
  quitar({ conversacion, persona, id }) {
    this.esta(conversacion);
    const fila = this.tieneBuzon() && this.uno("select estado, rechazo from buzon where id = ? and persona = ? and tipo = 'mensaje'", id, persona);
    if (!fila || !fila.rechazo) return { no: "falta" };
    if (fila.estado === "espera") this.sql("update buzon set rechazo = 'quitado', cambio = ? where id = ?", this.ahora(), id);
    else this.sql("update buzon set estado = 'dicho', texto = '', datos = null, cambio = ? where id = ?", this.ahora(), id);
    return { quedan: this.cuantos("espera"), rechazados: this.cuantos("rechazado") };
  }
  /**
   * For the list and the unread number of this person (section 22): the last message of theirs that waits, and the changes that they have to see as done, in order.
   * Of the other one only what takes something away, without a text.
   */
  paraLista({ conversacion, persona }) {
    this.esta(conversacion);
    if (!this.tieneBuzon()) return null;
    const { cliente, profesional } = this.uno("select * from buzon_de");
    if (persona !== cliente && persona !== profesional) return null;
    const mio = this.uno("select texto, creado from buzon where estado = 'espera' and tipo = 'mensaje' and rechazo is null and persona = ? order by n desc limit 1", persona);
    const cambios = this.enEspera("estado = 'espera' and (persona = ?1 and tipo in ('editar', 'eliminar', 'leido', 'marcar', 'borrar', 'bloquear') or tipo in ('eliminar', 'bloquear')) order by n", persona).map(({ tipo, persona: quien, texto, creado, datos }) => {
      const { id = null, de, vista, leida, hasta, leido } = datos ? JSON.parse(datos) : {};
      return { tipo, persona: quien, texto: tipo === "eliminar" ? vista ?? "" : texto, creado, mensaje: id, de, leida, hasta, leido };
    });
    return { mio: mio ? { texto: mio.texto, creado: new Date(mio.creado).toISOString() } : null, cambios };
  }
  /** The changes that wait and that this person has to see as done: their own, and of the other one only what takes something away. */
  cambios({ conversacion, persona }) {
    this.esta(conversacion);
    if (!this.tieneBuzon()) return [];
    const { cliente, profesional } = this.uno("select * from buzon_de");
    if (persona !== cliente && persona !== profesional) return [];
    return this.enEspera("estado = 'espera' and (persona = ?1 and tipo in ('editar', 'eliminar', 'ocultar', 'borrar', 'bloquear') or tipo in ('eliminar', 'bloquear')) order by n", persona)
      .map(({ tipo, persona: de, texto, creado, datos }) => ({ tipo, persona: de, texto, creado, mensaje: datos ? JSON.parse(datos).id ?? null : null }));
  }
  /** One that waits never leaves by itself. */
  revisarBuzon() {
    if (!this.tieneBuzon()) return null;
    this.sql("delete from buzon where estado <> 'espera' and cambio <= ?", this.ahora() - GUARDA_MS);
    const { primero } = this.uno("select min(cambio) primero from buzon");
    if (primero !== null) return Math.max(primero + GUARDA_MS, this.ahora() + 3_600_000);
    this.sql("drop table buzon"); this.sql("drop table buzon_de"); this.conBuzon = false;
    return null;
  }

  async antesDe(hora) { const hay = await this.ctx.storage.getAlarm(); if (hay === null || hay > hora) await this.ctx.storage.setAlarm(hora); }
  /** When it has to be looked at again, or null: nothing of it is left. */
  revisarHilo() {
    if (!this.tieneHilo()) return null;
    const ahora = this.ahora(), { leido, datos } = this.uno("select leido, datos from hilo"), vive = datos && leido + HILO_VIDA_MS > ahora;
    if (vive || this.cambiando()) return Math.max(vive ? leido + HILO_VIDA_MS : 0, ahora + CAMBIO_MS);
    for (const tabla of ["hilo", "hilo_texto", "hilo_cambios"]) this.sql(`drop table ${tabla}`);
    this.leible = false;
    return null;
  }

  async despertar() { await this.antesDe(this.ahora() + GUARDA_MS); }
  async alarm() {
    const buzon = this.revisarBuzon(), hilo = this.revisarHilo(), resto = Math.min(hilo ?? Infinity, buzon ?? Infinity, this.revisarCierre() ?? Infinity), limite = this.ahora() - GUARDA_MS;
    let primero = null;
    if (this.abierta()) {
      this.sql("delete from mensajes where cambio <= ?", limite);
      primero = this.uno("select min(cambio) cambio from mensajes").cambio;
      if (primero !== null) this.sql("update datos set desde = max(desde, ?)", limite);
      // Nothing of the shadow is left; what is kept to be read may be.
      else if (resto !== Infinity) { this.sql("drop table mensajes"); this.sql("drop table datos"); this.lista = false; }
    }
    if (primero === null && resto === Infinity) return this.borrar();
    // For the shadow, at most once a day, however many messages there are.
    await this.ctx.storage.setAlarm(Math.min(primero === null ? Infinity : Math.max(primero + GUARDA_MS, this.ahora() + 86_400_000), resto));
  }
}

const worker = {
  fetch() { return new Response(null, { status: 404 }); },
};
export default worker;
