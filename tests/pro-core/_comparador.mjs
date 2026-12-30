// The comparator (docs/infra/negocio-en-objetos.md): the same commands, in the same order, to the functions of the database (the shipped migrations on an in-memory
// Postgres) and to the object (the real Worker in workerd). After each one: the same answer, the same error and the same rows. Not a test. Nothing leaves this machine.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { build } from "esbuild";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { roundTrip, transfer } from "./_pase.mjs";
import { postgres } from "./_postgres.mjs";

let last = 0;
export const uid = () => `00000000-0000-4000-8000-${String(++last).padStart(12, "0")}`;
const ID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, HOUR = /\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})/g;
/** The text of the database that the site no longer writes that way (AGENTS.md, straight quotes; "Pro" is not shown): the only wording that is allowed to differ. */
export const wording = (text) => text.replace(/[«»]/g, '"').replace(/›/g, ">").replace("Unirse a una empresa", "Unirse a un negocio").replace(/\bopen Pro > /g, "open My business > ").replace(/\bPro > /g, "Mi negocio > ").replace(/ContrataCR Pro\b/g, "ContrataCR");

/** The Worker, with `changes`: [part of the file name, from, to], to see whether the comparator notices. */
export async function worker(changes = [], { index = false } = {}) {
  const used = new Set();
  const out = await build({
    stdin: { resolveDir: process.cwd(), loader: "js", contents: `import worker, { Negocio as Base } from "./cloudflare-worker-negocio.js";
      const lines = []; console.log = (line) => { lines.push(line); };
      export class Negocio extends Base {
        now() { return Date.now() + (this.ahead ?? 0); }
        reopen() { this.core.store.forget(); }
        lines() { return lines.splice(0); }
        clock(ms) { this.ahead = ms; }
        async sqlOf(text, ...values) { return this.rowsOf(text, ...values); }
        /** What it says when it refuses, or null: miniflare does not bring an exception back well. */
        async refused(method, ...args) { try { await this[method](...args); return null; } catch (e) { return e.message; } }
        async ring() { await this.alarm(); }
        rowsOf(text, ...values) { return this.ctx.storage.sql.exec(text, ...values).toArray(); }
        /** name -> rows, in one trip; without tables, no rows. */
        tables(queries) { const there = this.core.store.opened(); return Object.fromEntries(Object.entries(queries).map(([k, [text, ...values]]) => [k, there ? this.rowsOf(text, ...values) : []])); }
        async many(calls) { const all = []; for (const c of calls) all.push(await this.ask(c)); return all; }
        async left() { return { tables: this.rowsOf("select name from sqlite_master where type = 'table' and name not like '\\\\_cf%' escape '\\\\' and name not like 'sqlite%'").map((r) => r.name), alarm: await this.ctx.storage.getAlarm() }; }
      }
      export default worker;` },
    bundle: true, write: false, format: "esm", target: "es2022", external: ["cloudflare:workers"],
    plugins: [{ name: "changes", setup(b) {
      b.onLoad({ filter: /src\/lib\/pro\/core\/.*\.ts$/ }, async ({ path }) => {
        let contents = await readFile(path, "utf8");
        for (const [file, from, to] of changes) if (path.endsWith(`/${file}`)) { assert.ok(contents.includes(from), `${file}: "${from}" is not there`); contents = contents.replace(from, to); used.add(file + from); }
        return { contents, loader: "ts" };
      });
    } }],
  });
  assert.equal(used.size, changes.length);
  const mf = new Miniflare(convertV4MiniflareOptions({ workers: [{ name: "negocio", modules: true, script: out.outputFiles[0].text, compatibilityDate: "2026-07-29", durableObjects: { NEGOCIO: { className: "Negocio", useSQLite: true } }, ...(index ? { d1Databases: { DATOS_D1: "datos" } } : {}) }] }));
  const all = await mf.getDurableObjectNamespace("NEGOCIO");
  return { of: (owner) => all.get(all.idFromName(owner)), stop: () => mf.dispose(), datos: index ? await mf.getD1Database("DATOS_D1") : null };
}

/** A date or an id that is not one has several codes in the database; the routes answer 400 to all of them. */
const CODES = { PT409: "40001", "22P02": "22023", "22007": "22023", "22008": "22023" };
/**
 * `functions`: command -> (call) => [sql, values], what the site asks the database today for the same thing; the first column of the first row is the answer.
 * `states`: { postgres(q, owner), object(tables, owner) }, the rows of each side in one shape.
 */
export async function comparator({ functions, states, changes = [], db, index = false }) {
  db ??= await postgres();
  const w = await worker(changes, { index }), people = new Map(), q = async (text, values = []) => (await db.query(text, values)).rows;
  /** The accounts of the site: both sides hear the same of them. */
  async function account(patch = {}) {
    const id = patch.id ?? uid(), a = { role: "client", disabled: false, provider: false, banned: false, grant: null, name: "", businessName: "", email: null, hours: null, ...people.get(id), ...patch, id };
    people.set(id, a);
    await q("insert into profiles(id,full_name,role,is_disabled,is_provider,email) values($1,$2,$3,$4,$5,$6) on conflict(id) do update set full_name=excluded.full_name,role=excluded.role,is_disabled=excluded.is_disabled,is_provider=excluded.is_provider,email=excluded.email", [id, a.name, a.role, a.disabled, a.provider, a.email]);
    if (a.businessName) await q("insert into professionals(id,profile_id,business_name,slug,is_banned) values($1,$1,$2,$4,$3) on conflict(id) do update set business_name=excluded.business_name,is_banned=excluded.is_banned", [id, a.businessName, a.banned, `negocio-${id}`]);
    if (patch.hours) await q("insert into pro_appointment_schedules(owner_id,revision,duration_minutes,weekly,closed_dates,special_hours) values($1,1,$2,$3::jsonb,$4::jsonb,$5::jsonb) on conflict(owner_id) do update set duration_minutes=excluded.duration_minutes,weekly=excluded.weekly,closed_dates=excluded.closed_dates,special_hours=excluded.special_hours", [id, a.hours.durationMinutes, JSON.stringify(a.hours.weekly), JSON.stringify(a.hours.closedDates), JSON.stringify(a.hours.specialHours)]);
    if (a.grant) await q("insert into pro_memberships(user_id,status,expires_at) values($1,$2,$3) on conflict(user_id) do update set status=excluded.status,expires_at=excluded.expires_at", [id, a.grant.status, a.grant.expires_at]);
    return id;
  }
  const business = (patch = {}) => account({ role: "professional", provider: true, name: "Persona Propietaria", businessName: "Negocio de Prueba", grant: { status: "active", expires_at: null }, ...patch });
  const facts = (id) => { const a = people.get(id); if (!a) return null; const { email: _, hours: __, ...rest } = a; return { ...rest, professional: a.businessName ? { id, slug: `negocio-${id}` } : null }; };
  const session = (person, owner, more = {}) => ({ person: person && { ...facts(person), email: people.get(person)?.email ?? null }, owner: facts(owner), hours: people.get(owner)?.hours ?? null, readAt: Date.now(), paywall: false, ...more });
  const call = (person, owner, command, args = {}, id = uid()) => ({ owner, session: session(person, owner), command, id, args });

  /** What the site does today: the gate, and then the function; a refusal, an error or a repeated change leaves no note (docs/infra/negocio-en-objetos.md, section 4). */
  async function inPostgres({ owner, command, id, args, session: { person } }, route) {
    await db.exec("begin");
    let keep = false;
    try {
      if (person?.disabled) return { error: "42501" };
      if (person?.id !== owner && Array.isArray(route)) {
        const [{ v }] = await q("select pro_team_route_authorize($1,$2,$3,$4) v", [person.id, owner, ...route]);
        if (!v.allowed) return { error: "42501" };
      }
      const [text, values] = functions[command]({ person: person?.id ?? null, email: person?.email ?? null, owner, id, args }), [row] = await q(text, values), value = row ? Object.values(row)[0] : null;
      // What the database leaves for the end of the change is asked now, while there is still an answer to give.
      await db.exec("set constraints all immediate"); keep = !value?.replayed;
      return { value };
    } catch (e) { return { error: CODES[e.code] ?? e.code, why: e.message }; } finally { await db.exec(keep ? "commit" : "rollback"); }
  }
  /** What each side makes in its own way and gives to be brought back: the mark of what was seen, the link of a job, the code and the hash of a quote. Ours -> theirs. */
  const MARK = /^[0-9a-f]{32}$/, LINK = /^[A-Za-z0-9_-]{43}$/, OWN = { contentHash: [/^[0-9a-f]{64}$/, () => "hash"], code: [/^[a-z0-9]{20}([a-z0-9]{25})?$/, () => "code"], seen: [/^\d+\.[0-9a-f]{64}$/, (v) => `${v.split(".")[0]}.hash`], ...Object.fromEntries(["gross", "discount", "net", "tax", "total", "quantity", "unitPrice", "taxRate"].map((k) => [k, [/^\d+(\.\d+)?$/, (v) => String(Number(v))]])) }, given = new Map();
  const own = (k, v) => typeof v === "string" && k in OWN && OWN[k][0].test(v);
  function pair(a, b, key = "") {
    if (Array.isArray(a)) { if (key !== "events") a.forEach((v, n) => pair(v, b[n])); } else if (a && typeof a === "object") { for (const k of Object.keys(a)) if (k in b) pair(a[k], b[k], k); }
    else if (own(key, a) || MARK.test(a) || LINK.test(a)) given.set(a, b);
  }
  const known = new Set(), seen = [new Map(), new Map()];
  /** Ids that each side invents get the same name in the order in which they appear; hours become how far they are from now, except those that somebody chose, which are whole quarters; the place of a row (`position`, and a cursor made of it) is of each side; lists of history and of notices, where several are of the same instant, go in a fixed order, and who did each thing is compared in the rows. */
  const place = (o, k) => (k === "position" && /^\d+$/.test(typeof o[k] === "string" ? o[k] : "") ? "place" : typeof o[k] === "number" && ((k === "position" && !("builtin" in o) && !("title" in o)) || k === "nextCursor") ? "place" : k === "sourceId" && /^\d+$/.test(o[k]) ? "place" : o[k]);
  function plain(value, side, blank = false) {
    if (Array.isArray(value)) return value.map((v) => plain(v, side, blank));
    if (value && typeof value === "object") return Object.fromEntries(Object.keys(value).sort().map((k) => [plain(k, side, blank), k === "events" && Array.isArray(value[k]) ? sorted(value[k].map(({ id: _, actorName: __, ...e }) => e), side, blank) : k === "items" && value[k][0]?.emailDraft !== undefined ? sorted(value[k], side, blank) : own(k, value[k]) ? OWN[k][1](value[k]) : plain(place(value, k), side, blank)]));
    if (typeof value !== "string") return value;
    if (MARK.test(value)) return "mark";
    if (LINK.test(value)) return "link";
    return wording(value).replace(HOUR, (t) => (Date.parse(t) % 900_000 === 0 ? new Date(t).toISOString() : `now${Math.round((Date.parse(t) - Date.now()) / 3_600_000)}h`)).replace(ID, (u) => { if (known.has(u) || people.has(u) || u.startsWith("00000000-0000-4000-8000-")) return u; if (blank) return "?"; const m = seen[side]; if (!m.has(u)) m.set(u, `#${m.size + 1}`); return m.get(u); });
  }
  const sorted = (rows, side, blank = false) => rows.map((r) => [JSON.stringify(plain(r, side, true)), r]).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([, r]) => plain(r, side, blank));
  /** What the object calls by an id that it invented, with the id that the database invented for the same thing. */
  const theirIds = (args) => JSON.parse(JSON.stringify(args).replace(ID, (u) => { const name = seen[0].get(u); return (name && [...seen[1]].find(([, n]) => n === name)?.[0]) ?? u; }).replace(/"[A-Za-z0-9_.-]{32,110}"/g, (m) => `"${given.get(m.slice(1, -1)) ?? m.slice(1, -1)}"`));
  /** Where a list goes on is of each side: it says an hour, and the database counts it finer. */
  const NEXT = { after: "nextCursor", entriesAfter: "nextEntryCursor", candidatesAfter: "nextCandidateCursor" }, nextOf = (command, next) => (command === "notices.page" ? "next" : next), MONEY = /^(quotes\.sales$|clients\.pending$|ledger\.|payments\.|payment_receipts\.|charges\.|notices\.page$)/;
  const routes = await commandRoutes(), cursors = new Map();

  /** One command to the two. Gives back the answer of the object, once it is the same as the other. */
  async function step(person, owner, command, args = {}, id = uid()) {
    const asked = call(person, owner, command, args, id), translated = theirIds(args), theirs = await inPostgres({ ...asked, args: { ...translated, ...Object.fromEntries(Object.keys(NEXT).filter((k) => cursors.has(command + k + JSON.stringify(args[k]))).map((k) => [k, cursors.get(command + k + JSON.stringify(args[k]))])) } }, routes[command]), ours = await w.of(owner).ask(asked), where = `${command} ${JSON.stringify(args)}`;
    assert.deepEqual(ours.ok ? { value: plain(ours.value, 0) } : { error: ours.code }, theirs.error ? { error: theirs.error } : { value: plain(theirs.value, 1) }, `${where}: another answer (${ours.message ?? "ok"} | ${theirs.why ?? "ok"})`);
    if (ours.ok) pair(ours.value, theirs.value);
    for (const [k, next] of Object.entries(NEXT)) { const at = ours.ok ? ours.value?.[nextOf(command, next)] : null; if (typeof at === "number" || at?.position || (at && MONEY.test(command))) cursors.set(command + k + JSON.stringify(at), theirs.value[nextOf(command, next)]); }
    await same(owner, where);
    return ours.ok ? ours.value : ours.code;
  }
  /** The rows of the two, table by table; a table where neither side changed since it was compared is not compared again. */
  const compared = new Map();
  async function same(owner, where = "rows") {
    const ours = await states.object((queries) => w.of(owner).tables(queries), owner), theirs = await states.postgres(q, owner);
    for (const table of Object.keys(theirs)) {
      const key = owner + table, now = JSON.stringify([ours[table], theirs[table]]);
      if (compared.get(key) === now) continue;
      assert.deepEqual(sorted(ours[table], 0), sorted(theirs[table], 1), `${where}: other rows in ${table}`);
      compared.set(key, now);
    }
  }
  /** A repeated change: the same answer, `replayed`, and nothing new. */
  async function twice(person, owner, command, args, id = uid()) {
    const first = await step(person, owner, command, args, id), again = await step(person, owner, command, args, id);
    if (typeof first === "object") assert.deepEqual(again, { ...first, replayed: true });
    return first;
  }
  /** PASE=1: with the scenes done, every business that was opened is taken to a new object and brought back (_pase.mjs). */
  async function travel() {
    const t = await transfer(), fresh = await worker();
    try { for (const [owner, a] of people) if (a.businessName) await roundTrip({ t, q, db, states, owner, fresh, native: w }); } finally { await fresh.stop(); }
  }
  return { db, q, w, account, business, session, call, step, twice, same, people, async stop() { try { if (process.env.PASE && !changes.length) await travel(); } finally { await w.stop(); } } };
}

/** command -> its route, as the object has it. */
export async function commandRoutes() {
  const out = await build({ stdin: { resolveDir: process.cwd(), loader: "ts", contents: `export { COMMANDS } from "./src/lib/pro/core/commands";` }, bundle: true, write: false, format: "esm" });
  const { COMMANDS } = await import(`data:text/javascript,${encodeURIComponent(out.outputFiles[0].text)}`);
  return Object.fromEntries(Object.entries(COMMANDS).map(([k, c]) => [k, c.route]));
}
