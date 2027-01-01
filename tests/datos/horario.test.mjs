// Run: node --test tests/datos/horario.test.mjs
// The opening hours, with the real 294 (their tables), 630, 740, 987 and 991 (docs/infra/puerta-de-datos.md): there and back, nobody but the site, the copy on the profile, and an account that is deleted.
// Everybody is invented.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { cliente, de, modulo, motor, SITIO, uid } from "./_motor.mjs";
import { migracion, supabase, va } from "./_supabase.mjs";

const bien = (r) => { assert.equal(r.error, null, JSON.stringify(r.error)); return r.data; };
const YO = uid(85_001), OTRA = uid(85_002), SIN = uid(85_003);
const sin = (sql) => sql.replace(/^(begin|commit|set local[^;]*);/gm, "");
const tablas = /create table if not exists public\.pro_appointment_schedules\([\s\S]*?create table if not exists public\.pro_appointment_schedule_actions\([\s\S]*?\);/.exec(migracion("294_pro_03_quote_choices.sql"))[0];
/** What was there before: accounts, profiles, who has Pro, and what the trigger of 991 looks at. */
const ANTES = `set check_function_bodies=off;create table auth.users(id uuid primary key);create table public.profiles(id uuid primary key references auth.users(id) on delete cascade);
create table public.professionals(id uuid default gen_random_uuid(),profile_id uuid primary key references public.profiles(id) on delete cascade);create table public.saved_items(item_type text);create table public.saved_professionals(id uuid);
create function public.pro_appointment_enabled(p_owner uuid) returns boolean language sql stable as $$select p_owner<>'${SIN}'::uuid$$;`;

test("there and back, nobody but the site, the profile keeps its copy, and a deleted account leaves nothing", { timeout: 180_000 }, async () => {
  const { pg, url, cierra } = await supabase({ antes: ANTES, despues: [tablas, sin(migracion("630_professional_work_hours.sql")), sin(migracion("740_work_hours_special_dates.sql")), sin(migracion("991_data_favorites.sql"))] });
  const m = await motor({ fuente: { url, llave: "llave-del-sitio" } });
  const una = async (q, ...v) => (await pg.query(q, v)).rows;
  const manda = async () => { await m.claro("minuto", [], { ms: m.reloj += 20_000 }); assert.deepEqual(await m.filas("select tabla,motivo from datos_espejo"), []); };
  const copia = async (id) => (await una("select work_hours w from professionals where profile_id=$1", id))[0]?.w;
  const pide = (revision, n, mas = {}) => ({ revision, actionId: uid(85_100 + n), durationMinutes: 45, weekly: [{ weekday: 2, start: "09:00", end: "12:00" }], closedDates: [], ...mas });
  try {
    for (const id of [YO, OTRA, SIN]) await pg.exec(`insert into auth.users values('${id}');insert into profiles values('${id}');insert into professionals(profile_id) values('${id}')`);
    await pg.exec(`insert into pro_appointment_schedules(owner_id,revision,duration_minutes,weekly,closed_dates,special_hours) values
      ('${YO}',3,60,'[{"weekday":1,"start":"08:00","end":"10:00"}]','[]','[{"date":"2027-03-07","start":"09:00","end":"11:00"}]'),('${OTRA}',1,30,'[]','["2027-04-01"]','[]')`);
    await pg.exec(`insert into pro_appointment_schedule_actions values('${OTRA}','${uid(85_090)}','{}','{}')`);
    assert.equal((await va(m, "horario")).estado, "d1");
    const sitio = cliente(m, SITIO), pro = (u, p_input) => sitio.rpc("pro_appointment_schedule_record", { p_actor: u, p_input });
    assert.equal(bien(await pro(YO, null)).revision, 3);
    await assert.rejects(pg.exec("delete from pro_appointment_schedules"), /saved in another place/); await assert.rejects(pg.exec("delete from pro_appointment_schedule_actions"), /saved in another place/);
    // Another account, its own with a session, and nobody: neither the tables nor the function.
    for (const quien of [cliente(m, de(YO)), cliente(m, de(OTRA)), cliente(m, de(null))]) {
      for (const tabla of ["pro_appointment_schedules", "pro_appointment_schedule_actions"]) { assert.equal((await quien.from(tabla).select("owner_id")).error.code, "42501"); assert.equal((await quien.from(tabla).delete().eq("owner_id", YO)).error.code, "42501"); }
      assert.equal((await quien.rpc("pro_appointment_schedule_record", { p_actor: YO, p_input: pide(3, 9) })).error.code, "42501");
    }
    assert.equal((await pro(SIN, pide(0, 8))).error.message, "Forbidden");
    // Saved here, it reaches Supabase with its special dates, and the profile gets its copy there.
    assert.equal(bien(await pro(YO, pide(3, 1))).revision, 4); await manda();
    assert.equal((await copia(YO)).weekly[0].start, "09:00"); assert.equal((await copia(YO)).specialHours.length, 1);
    assert.equal((await pro(YO, pide(3, 2))).error.code, "PT409");
    await m.claro("olvida", [YO]); await m.claro("olvida", [YO]);
    for (const tabla of ["pro_appointment_schedules", "pro_appointment_schedule_actions"]) assert.equal((await una(`select 1 from ${tabla} where owner_id=$1`, YO)).length, 0, tabla);
    // The account goes in Supabase without touching a closed table.
    await pg.exec(`delete from auth.users where id='${YO}'`);
    await m.datos.prepare("update datos_areas set estado='volviendo',desde=0,paso=null where area='horario'").run(); for (let i = 0; i < 12 && (await m.filas("select estado from datos_areas where area='horario'"))[0].estado !== "base"; i++) await m.claro("minuto", [], { ms: m.reloj += 20_000 });
    assert.deepEqual(await m.filas("select estado,aviso from datos_areas where area='horario'"), [{ estado: "base", aviso: null }]);
    assert.deepEqual((await una("select owner_id from pro_appointment_schedules")).map((r) => r.owner_id), [OTRA]); await pg.exec("delete from pro_appointment_schedules"); await pg.exec("delete from pro_appointment_schedule_actions");
    await pg.exec(sin(readFileSync("docs/infra/rollback/991_data_favorites.sql", "utf8"))); assert.equal((await una("select 1 from datos_tablas where area='horario'")).length, 0);
  } finally { await m.stop(); await cierra(); }
});

test("what is renewed after saving is renewed when Supabase already has the hours", { timeout: 180_000 }, async () => {
  const { pg, url, cierra } = await supabase({ antes: ANTES, despues: [tablas, sin(migracion("630_professional_work_hours.sql")), sin(migracion("740_work_hours_special_dates.sql")), sin(migracion("991_data_favorites.sql"))] });
  // The engine does not send by itself after saving: the moment between the answer and the mirror, held still.
  const m = await motor({ fuente: { url, llave: "llave-del-sitio" }, cambios: [["trabajador.ts", "r.guardo&&e.fuente", "false"]] });
  const contexto = Symbol.for("__cloudflare-context__"), antes = { puerta: process.env.DATA_DOOR_D1, w: globalThis[contexto] };
  try {
    const { alLlegar } = await modulo("export {alLlegar} from './src/lib/datos/puerta'");
    await pg.exec(`insert into auth.users values('${YO}');insert into profiles values('${YO}');insert into professionals(profile_id) values('${YO}')`);
    assert.equal((await va(m, "horario")).estado, "d1");
    const hora = async () => (await pg.query("select work_hours w from professionals")).rows[0].w?.weekly[0].start ?? null;
    let revision = 0;
    const guarda = async (start) => { bien(await cliente(m, SITIO).rpc("pro_appointment_schedule_record", { p_actor: YO, p_input: { revision, actionId: uid(85_200 + revision), durationMinutes: 45, weekly: [{ weekday: 2, start, end: "18:00" }], closedDates: [] } })); revision++; };
    let caido = 0; const esperan = [];
    const DATOS = { envia: async (area) => { if (caido-- > 0) throw new Error("no answer"); return m.claro("envia", [area]); } };
    globalThis[contexto] = { env: { DATOS }, ctx: { waitUntil: (p) => esperan.push(p) } };
    const vistas = [], renueva = async () => vistas.push(await hora());
    // Renewing right after saving, as before, would keep what was there.
    process.env.DATA_DOOR_D1 = "0"; await guarda("09:00"); await alLlegar("horario", renueva); assert.deepEqual(vistas.splice(0), [null]);
    process.env.DATA_DOOR_D1 = "1"; await guarda("10:00"); await alLlegar("horario", renueva); assert.deepEqual(vistas.splice(0), ["10:00"]); assert.equal(esperan.length, 0);
    // It could not be sent: the save goes on, and it is renewed again when it gets there.
    await guarda("11:00"); caido = 2; await alLlegar("horario", renueva, [1, 1, 1]); await Promise.all(esperan.splice(0));
    assert.deepEqual(vistas.splice(0), ["10:00", "11:00"]);
    await guarda("12:00"); caido = 99; await alLlegar("horario", renueva, [1]); await Promise.all(esperan.splice(0));
    assert.deepEqual(vistas.splice(0), ["11:00"]);
    for (const ruta of ["horario-de-atencion", "pro/appointment-schedule"]) assert.match(readFileSync(`src/app/api/${ruta}/route.ts`, "utf8"), /alLlegar\(["']horario["']/);
  } finally { process.env.DATA_DOOR_D1 = antes.puerta ?? "0"; globalThis[contexto] = antes.w; await m.stop(); await cierra(); }
});
