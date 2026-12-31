// A business that is open, with a client, jobs, a team and somebody who asked it for a job, on the two sides of the comparator; and the two ends of a test by its routes.
// Not a test.
import assert from "node:assert/strict";
import { uid } from "./_comparador.mjs";
import { make, unmake } from "./_indice.mjs";
import { handsOf } from "./_rutas.mjs";
import { on } from "./_sitio.mjs";

const DAY = 86_400_000;
/** `day(-1)`: yesterday in Costa Rica. */
export const day = (n) => new Date(Date.now() - DAY / 4 + n * DAY).toISOString().slice(0, 10), at = (n, time) => `${day(n)}T${time}:00-06:00`;
export const HOURS = { durationMinutes: 60, weekly: [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({ weekday, start: "06:00", end: "20:00" })), closedDates: [], specialHours: [] };

export async function open(k, more = {}) {
  const owner = await k.business({ hours: HOURS, ...more }), one = { id: uid(), name: "Clienta Prueba", email: "clienta@example.test", phone: "8888-0000", notes: "", archived: false }; let revision = 0;
  const as = (person) => (command, args = {}, id) => k.step(person, owner, command, args, id), go = as(owner), core = () => revision++, done = (v) => (assert.equal(typeof v, "object", v), v);
  /** What is refused: the good arguments, with one thing changed each time. */
  const no = async (command, base, cases, of = go) => { for (const [bad, error] of cases) assert.equal(await of(command, { ...base, ...bad }), error, `${command} ${JSON.stringify(bad).slice(0, 200)}`); };
  await go("clients.save", { mode: "create", revision: core(), row: one });
  const job = async (id, patch = {}) => { done(await go("agenda.save", { revision: core(), work: { id, client: one.name, clientId: one.id, service: "Pintar la sala", stage: "new", start: "", end: "", cancelled: false, ...patch } })); return id; };
  const task = async (workId, title, dueDate = null, assignee = "") => { const taskId = uid(); done(await go("jobtasks.create", { workId, taskId, revision: 0, title, details: "", dueDate, assignee })); return taskId; };
  /** Somebody of the team, on both sides at once. */
  const member = async (role, called = "Colaboradora") => { const person = await k.account({ name: called, email: `m${uid()}@example.test` }), id = uid(); await k.q("insert into pro_company_members(owner_id,id,member_user_id,member_name,member_email,role,active) values($1,$2,$3,$4,'x@example.test',$5,true)", [owner, id, person, called, role]); await k.w.of(owner).sqlOf("insert into members(id, person, name, email, account_email, role, active, created_at, updated_at) values(?, ?, ?, 'x@example.test', 'x@example.test', ?, 1, 1, 1)", id, person, called, role); return { person, id, go: as(person) }; };
  const agree = async (workId, amountCents, clientId = one.id) => done(await go("ledger.record", { clientId, workId, kind: "agreement", revision: core(), amountCents }));
  /** Somebody who asks for a job from the site and gets it. */
  let ready = false, days = 0;
  const asked = async (name = "Quien Pide") => {
    if (!ready) { ready = true; await k.q("insert into pro_appointment_notice_rollout(owner_id,enabled) values($1,true)", [owner]); done(await go("appointments.save_preferences", { enabled: true, revision: 0 })); }
    const person = await k.account({ name, email: `q${uid()}@example.test` }), id = uid(), v = done(await k.step(person, owner, "bookings.create", { id, service: "Limpieza", durationMinutes: 60, locationKind: "agree", locationText: "", note: "", start: at(5 + days++, "09:00"), preferredDay: null, preference: "" }));
    assert.equal(typeof v.workId, "string", JSON.stringify(v)); revision = (await go("clients.page")).revision; return { person, id, job: v.workId, look: as(person), clientId: (await go("agenda.item", { id: v.workId })).work.clientId };
  };
  return { owner, one, go, no, as, core, done, job, task, member, agree, asked };
}
/** Each command of `all` by another account, by somebody who left and by whoever only looks: refused, and nothing is written. `all`: [command, arguments, the least role that may]. */
export async function whoMay(k, owner, all, tables) {
  const of = k.w.of(owner), person = await k.account({ name: "Colaboradora", email: `r${uid()}@example.test` }), asks = (command, args) => of.ask(k.call(person, owner, command, args)).then((r) => r.code ?? "ok"), RANK = ["read_only", "member", "manager", "admin"];
  const rows = async () => JSON.stringify(await of.sqlOf(`select ${tables.map((t) => `(select count(*) from ${t})`).join(" || ' ' || ")} n`)), before = await rows(), none = async (why) => { for (const [command, args] of all) assert.equal(await asks(command, args), "42501", `${command}: ${why}`); };
  await none("another account"); const other = await k.business(); for (const [command, args] of all) assert.equal((await of.ask(k.call(other, owner, command, args))).code, "42501", `${command}: another business`);
  await of.sqlOf("insert into members(id, person, name, email, role, created_at, updated_at) values(?, ?, 'Colaboradora', 'r@example.test', 'read_only', 1, 1)", uid(), person);
  for (const [n, role] of RANK.entries()) { await of.sqlOf("update members set role = ? where person = ?", role, person); for (const [command, args, least] of all) if (RANK.indexOf(least) > n) assert.equal(await asks(command, args), "42501", `${command} is not of ${role}`); else if (least === "read_only" && n === 0) assert.equal(await asks(command, args), "ok", `${command} by whoever only looks`); }
  await of.sqlOf("update members set role = 'admin', active = 0 where person = ?", person); await none("somebody who left"); assert.equal(await rows(), before, "nothing is written"); await of.sqlOf("delete from members where person = ?", person);
}

/** The tables of the account and of its public profile: they stay in the database. */
const ACCOUNT = ["profiles", "professionals", "pro_memberships", "pro_document_branding"];
/** The same requests off and on. `all`: a site; `s`: its routes; `day(hands, side)`: what is asked; `w`: the Worker, with its index; `quiet`: requests that an object that does not answer has to refuse. */
export async function offAndOn({ all, s, owner, day: run, least, plain = (v) => v, account = [], w }) {
  const { touched, down } = all, old = () => [...new Set(touched)].filter((t) => ![...ACCOUNT, ...account].includes(t));
  const side = async (yes) => { on(yes); all.files.clear(); touched.length = 0; const hands = handsOf(all, s, owner); hands.quiet = (await run(hands, yes ? "on" : "off")) ?? []; return hands; };
  try {
    const today = await side(false), then = await side(true), shape = ([name, v]) => [name.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, "#").replace(/("(?:contentHash|fingerprint)":")[0-9a-f]+/g, "$1hash"), plain(v)];
    assert.deepEqual(then.said.map(shape), today.said.map(shape)); assert.ok(today.said.filter(([, v]) => v.status === 200).length >= least, today.said.map(([n, v]) => `${v.status} ${n}`).join("\n")); assert.deepEqual(old(), [], "on, nothing of the business is asked of the database");
    const silent = async (why) => { touched.length = 0; for (const [method, route, what, who] of then.quiet) { const r = await then[method](route, what, who); assert.equal(r.status, 503, `${route} ${why}: ${JSON.stringify(r.body)}`); assert.deepEqual(Object.keys(r.body).filter((k) => k !== "code"), ["error"]); } assert.deepEqual(old(), []); };
    assert.ok(then.quiet.length); down.object = true; try { await silent("without an answer"); } finally { down.object = false; }
    // Without the index nobody says that what is of another business is not there.
    if (w.datos) { const theirs = then.quiet.filter(([, , , who]) => who); assert.ok(theirs.length); then.quiet = theirs; await unmake(w.datos); try { await silent("without the index"); } finally { await make(w.datos); await w.of(owner).retell({ owner }); } }
    return then;
  } finally { on(false); down.object = false; }
}
