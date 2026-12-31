// Run: node --test tests/datos/*.test.mjs
// What the logs promise besides answering as Postgres (docs/infra/puerta-de-datos.md): there and back with the real 987, 990 and 196; what says who somebody is only encrypted; the reads of the record
// answered by Supabase; and an account that is deleted. Everybody is invented.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { cliente, modulo, motor, SITIO, uid } from "./_motor.mjs";
import { migracion, supabase, va } from "./_supabase.mjs";

const bien = (r) => { assert.equal(r.error, null, JSON.stringify(r.error)); return r.data; };
const YO = uid(70_001), OTRA = uid(70_002), DICE = ["Mensaje-secreto", "/es/reservas/codigo-secreto", "Pila-secreta", "Navegador-secreto", "203.0.113.77", "antes@ensayo.invalid", "Nota-secreta"];
/** The tables as their migrations make them; what tells the copy of the errors leaves a mark here, to see that it goes on. */
const TABLAS = `create table profiles(id uuid primary key);${/create table if not exists public\.user_action_audit \([\s\S]*?\n\);/.exec(migracion("100_user_action_audit.sql"))[0].replace("uuid_generate_v4()", "gen_random_uuid()")}
 create table rastro(n integer);create function area_sync_note() returns trigger language plpgsql as 'begin insert into public.rastro values(1);return null;end';`;
/** What finalize_account_deletion does with what it keeps of the record, as it is written there. */
const ANONIMA = /update public\.user_action_audit\s+set actor_user_id = null[\s\S]*?;/.exec(migracion("165_safe_account_deletion_queue.sql"))[0].replaceAll("target_user_id", "$1");
const fila = (n, quien, mas) => ({ id: uid(70_100 + n), actor_user_id: quien, entity_owner_user_id: quien, actor_role: "user", action: "job.close", entity_table: "job_posts", entity_id: uid(70_200 + n), request_method: "PATCH", request_path: DICE[1], request_ip: DICE[4], user_agent: DICE[3], before_data: { correo: DICE[5] }, after_data: { n }, metadata: { nota: DICE[6] }, ...mas });
const falla = (n, quien) => ({ id: uid(70_300 + n), user_id: quien, pathname: DICE[1], message: DICE[0], stack: DICE[2], user_agent: DICE[3], origen: "window", native: true });

test("there and back, the reads of the record stay in Supabase, and an account that is deleted", { timeout: 180_000 }, async () => {
  const { pg, url, cierra } = await supabase({ antes: TABLAS, despues: [migracion("196_client_errors.sql"), "create trigger area_sync_note after insert or update or delete on client_errors for each row execute function area_sync_note()", migracion("990_data_logs.sql").replace(/^(begin|commit|set local[^;]*);$/gm, "")] });
  const m = await motor({ fuente: { url, llave: "llave-del-sitio" } });
  const una = async (q, ...v) => (await pg.query(q, v)).rows, meter = (t, f) => pg.query(`insert into ${t} select * from jsonb_populate_record(null::${t},$1)`, [JSON.stringify({ created_at: "2026-09-01T00:00:00+00:00", ...(t === "user_action_audit" ? { app_environment: "test", source: "api" } : {}), ...f })]);
  const todo = async () => ({ e: (await una("select to_jsonb(t) j from client_errors t order by id")).map((r) => r.j), a: (await una("select to_jsonb(t) j from user_action_audit t order by id")).map((r) => r.j) });
  const manda = async () => { await m.claro("minuto", [], { ms: m.reloj += 20_000 }); assert.deepEqual(await m.filas("select tabla,motivo from datos_espejo"), []); };
  const secreto = async () => {
    for (const base of [m.datos, m.contacto]) for (const { name } of (await base.prepare("select name from sqlite_master where type='table' and name like 'datos_%'").all()).results) { const all = JSON.stringify((await base.prepare(`select * from ${name}`).all()).results); for (const x of DICE) assert.ok(!all.includes(x), `${x} is readable in ${name}`); }
  };
  try {
    await pg.exec(`insert into profiles values('${YO}'),('${OTRA}')`);
    for (const [n, quien] of [[1, YO], [2, OTRA]]) { await meter("client_errors", falla(n, quien)); await meter("user_action_audit", fila(n, quien)); }
    // One that a trigger of Postgres writes: without its request, it is not of the site.
    const delTrigger = fila(3, YO, { request_method: null, request_path: null, request_ip: null, user_agent: null, before_data: null, metadata: {}, source: "db_trigger" }); await meter("user_action_audit", delTrigger);
    const antes = await todo(); assert.deepEqual(await va(m, "registros"), { estado: "d1", aviso: null });
    assert.equal((await m.filas("select count(*) n from datos_client_errors"))[0].n, 2); assert.deepEqual((await m.filas("select id from datos_user_action_audit order by id")).map((r) => r.id), [1, 2].map((n) => fila(n, YO).id)); await secreto();
    // The errors are closed there; the record is not, and what Postgres writes by itself goes on.
    await assert.rejects(pg.exec("delete from client_errors"), /saved in another place/); await assert.rejects(meter("client_errors", falla(9, YO)), /saved in another place/); await meter("user_action_audit", fila(4, OTRA, { request_method: null, source: "db_trigger" }));
    const d = cliente(m, SITIO), rastro = async () => Number((await una("select count(*) n from rastro"))[0].n), marcas = await rastro();
    bien(await d.from("client_errors").insert({ user_id: YO, message: DICE[0], pathname: DICE[1], origen: "boundary", native: false })); bien(await d.from("user_action_audit").insert(fila(5, YO, { id: undefined }))); await manda();
    assert.equal((await una("select count(*)::int n from client_errors where message=$1", DICE[0]))[0].n, 3); assert.equal((await una("select count(*)::int n from user_action_audit where action='job.close'"))[0].n, 5); assert.ok(await rastro() > marcas, "what tells the copy goes on with the mirror"); await secreto();
    // An account that is deleted: before, account_deletion_refs leaves without its number what was about what it published (993).
    await pg.query("update user_action_audit set entity_id=null where id=$1", [fila(1, YO).id]);
    await m.claro("olvida", [YO]); await m.claro("olvida", [YO]);
    assert.equal((await una("select count(*)::int n from client_errors where user_id=$1", YO))[0].n, 0);
    assert.deepEqual((await una("select count(*)::int n from user_action_audit where request_method is not null and (actor_user_id=$1 or entity_owner_user_id=$1)", YO))[0].n, 0);
    // And what finalize_account_deletion does after: the record, and the foreign key of the errors, which finds nothing to change in the closed table.
    await pg.query(ANONIMA, [YO]); await pg.query("delete from profiles where id=$1", [YO]); await manda();
    const suya = (await una("select to_jsonb(t) j from user_action_audit t where id=$1", fila(1, YO).id))[0].j;
    assert.deepEqual([suya.actor_user_id, suya.entity_owner_user_id, suya.before_data, suya.after_data, suya.entity_id, suya.metadata], [null, null, null, null, null, { nota: DICE[6], account_deleted: true }]);
    const otra = (await una("select to_jsonb(t) j from user_action_audit t where id=$1", fila(2, OTRA).id))[0].j; assert.deepEqual(otra, antes.a.find((f) => f.id === fila(2, OTRA).id)); assert.equal((await una("select count(*)::int n from client_errors where user_id=$1", OTRA))[0].n, 1);
    const aqui = bien(await d.from("user_action_audit").select("actor_user_id,before_data").eq("id", fila(1, YO).id).single()); assert.deepEqual(aqui, { actor_user_id: null, before_data: null });
    // Back: everything is compared, Supabase opens, and nothing stays here.
    const enD1 = await todo(); await m.datos.prepare("update datos_areas set estado='volviendo',desde=0,paso=null where area='registros'").run();
    for (let i = 0; i < 12 && (await m.filas("select estado from datos_areas where area='registros'"))[0].estado === "volviendo"; i++) await m.claro("minuto", [], { ms: m.reloj += 20_000 });
    assert.deepEqual(await m.filas("select estado,aviso from datos_areas where area='registros'"), [{ estado: "base", aviso: null }]); assert.deepEqual(await todo(), enD1);
    assert.equal((await m.filas("select count(*) n from datos_client_errors"))[0].n + (await m.filas("select count(*) n from datos_user_action_audit"))[0].n, 0); await meter("client_errors", falla(9, OTRA));
  } finally { await m.stop(); await cierra(); }
});
test("the door: the site adds to the record through the engine and reads it from Supabase", async () => {
  const { areaDe, delEspejo } = await modulo("export {areaDe,delEspejo} from './src/lib/datos/areas'"), q = new URLSearchParams("select=after_data&action=eq.x&entity_id=eq.y");
  for (const metodo of ["GET", "HEAD"]) assert.equal(delEspejo("user_action_audit", metodo, q), true);
  assert.equal(delEspejo("user_action_audit", "POST", new URLSearchParams()), false); assert.deepEqual(areaDe("user_action_audit", "POST"), { area: "registros", escribe: true }); assert.deepEqual(areaDe("client_errors", "HEAD"), { area: "registros", escribe: false }); assert.equal(delEspejo("client_errors", "HEAD", q), false);
  // The two places that write them say their request: without it the mirror could not take a line.
  assert.ok(readFileSync("src/lib/audit/user-action.ts", "utf8").includes("request_method: req.method"));
});
