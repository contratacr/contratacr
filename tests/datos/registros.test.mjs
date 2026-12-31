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
/** What finalize_account_deletion and datos_registros_de look at; only the columns they name. */
const RELACIONES = "professionals:profile_id bookings:client_id,professional_id projects:client_id proposals:professional_id,project_id job_posts:employer_id job_applications:applicant_id,job_id professional_offers:professional_id professional_activity:professional_id professional_follows:follower_id,professional_id reviews:client_id,professional_id reports:reported_client_id,professional_id,reporter_professional_id support_tickets:user_id direct_conversations:client_id,professional_profile_id whatsapp_contact_followups:client_id,professional_id"
  .split(" ").map((x) => { const [t, c] = x.split(":"); return `create table ${t}(id uuid primary key,${c.split(",").map((n) => `${n} uuid`).join(",")}${t === "reports" ? ",reporter_email text" : ""});`; }).join("");
/** The tables as their migrations make them; what tells the copy of the errors leaves a mark here, to see that it goes on. */
const TABLAS = `create table profiles(id uuid primary key,email text);create table auth.users(id uuid primary key,email text);${RELACIONES}${/create table if not exists public\.user_action_audit \([\s\S]*?\n\);/.exec(migracion("100_user_action_audit.sql"))[0].replace("uuid_generate_v4()", "gen_random_uuid()")}
 create table rastro(n integer);create function area_sync_note() returns trigger language plpgsql as 'begin insert into public.rastro values(1);return null;end';`;
/** What finalize_account_deletion does today (166) with the record, as it is written there, with its account, numbers and e-mails as parameters. */
const ANONIMA = /update public\.user_action_audit\s+set actor_user_id = case[\s\S]*?;/.exec(migracion("166_complete_scoped_account_deletion.sql"))[0].replaceAll("target_user_id", "$1::uuid").replaceAll("target_relation_ids", "$2::uuid[]").replaceAll("target_emails", "$3::text[]");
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
    // An account that is deleted. Lines of somebody else that say something of it inside, and one of the team over it.
    const PROYECTO = uid(70_400), MIA = "yo-mismo@ensayo.invalid", DE_OTRA = { actor_user_id: OTRA, entity_owner_user_id: OTRA };
    await pg.query("insert into auth.users values($1,$2),($3,null)", [YO, MIA, OTRA]); await pg.query("insert into projects values($1,$2)", [PROYECTO, YO]);
    for (const [n, mas] of [[11, { actor_user_id: OTRA, entity_owner_user_id: YO }], [12, { ...DE_OTRA, after_data: { solicitud: PROYECTO }, request_path: "/api/x", request_ip: "198.51.100.1", metadata: {} }], [13, { ...DE_OTRA, request_path: `/api/admin/users/${YO}`, before_data: null, after_data: null, metadata: {} }], [14, { ...DE_OTRA, entity_id: PROYECTO, request_path: "/api/y", before_data: null, after_data: null, metadata: {} }], [15, { ...DE_OTRA, after_data: { escribio: MIA.toUpperCase() } }]]) bien(await d.from("user_action_audit").insert(fila(n, OTRA, mas)));
    await manda();
    await pg.query("update user_action_audit set entity_id=null where id=$1", [fila(1, YO).id]);// as account_deletion_refs (993), before
    // What the function says is exactly what 166 would touch among the rows of the site.
    const relaciones = [PROYECTO], parte = async () => new Map((await una("select id,to_jsonb(t) j from user_action_audit t where request_method is not null")).map((r) => [r.id, JSON.stringify(r.j)]));
    const dice = (await una("select datos_registros_de($1) j", YO))[0].j.map((x) => x.id).sort();
    await pg.exec("begin"); const antesDe = await parte(); await pg.query(ANONIMA, [YO, relaciones, [MIA]]);
    const despues = new Map((await una("select id,to_jsonb(t) j from user_action_audit t")).map((r) => [r.id, JSON.stringify(r.j)])); await pg.exec("rollback");
    assert.deepEqual(dice, [...antesDe].filter(([id, j]) => despues.get(id) !== j).map(([id]) => id).sort());
    assert.ok(dice.includes(fila(12, OTRA).id) && !dice.includes(fila(2, OTRA).id));
    await assert.rejects(pg.exec(`set role authenticated;select datos_registros_de('${YO}')`), /permission denied/); await pg.exec("reset role");
    await m.claro("olvida", [YO]); await m.claro("olvida", [YO]);
    assert.equal((await una("select count(*)::int n from client_errors where user_id=$1", YO))[0].n, 0);
    // And what finalize_account_deletion does after: the record, and the foreign key of the errors, which finds nothing to change in the closed table.
    await pg.query(ANONIMA, [YO, relaciones, [MIA]]); await pg.query("delete from profiles where id=$1", [YO]); await manda();
    const una1 = async (n, quien = OTRA) => (await una("select to_jsonb(t) j from user_action_audit t where id=$1", fila(n, quien).id))[0].j;
    const suya = await una1(1, YO);
    assert.deepEqual(["actor_user_id", "entity_owner_user_id", "actor_role", "before_data", "after_data", "entity_id", "request_path", "request_ip", "user_agent", "referer", "metadata", "request_method"].map((c) => suya[c]), [null, null, null, null, null, null, null, null, null, null, { account_deleted: true }, "PATCH"]);
    // Whoever only acted on it keeps their name; what spoke of it goes away.
    const equipo = await una1(11); assert.deepEqual([equipo.actor_user_id, equipo.entity_owner_user_id, equipo.after_data, equipo.request_ip], [OTRA, null, null, DICE[4]]);
    const habla = await una1(12); assert.deepEqual([habla.actor_user_id, habla.after_data, habla.request_ip], [OTRA, null, "198.51.100.1"]);
    assert.equal((await una1(13)).request_path, null); assert.equal((await una1(14)).entity_id, null); assert.equal((await una1(15)).after_data, null);
    assert.deepEqual(await una1(2), antes.a.find((f) => f.id === fila(2, OTRA).id)); assert.equal((await una("select count(*)::int n from client_errors where user_id=$1", OTRA))[0].n, 1);
    const aqui = bien(await d.from("user_action_audit").select("actor_user_id,before_data,request_ip,user_agent").eq("id", fila(1, YO).id).single()); assert.deepEqual(aqui, { actor_user_id: null, before_data: null, request_ip: null, user_agent: null });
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
