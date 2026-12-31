// Run: node --test tests/datos/baja-de-perfil.test.mjs
// A profile that is deleted outside the deletion of an account, with `registros` in D1 (the real 987, 990 and 196): without taking its errors away first Postgres cannot delete it. Everybody is invented.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { modulo, motor, uid } from "./_motor.mjs";
import { migracion, supabase, va } from "./_supabase.mjs";

const HUERFANA = uid(72_001), OTRA = uid(72_002), CORREO = "persona@ensayo.invalid";
const RELACIONES = "professionals:profile_id bookings:client_id,professional_id projects:client_id proposals:professional_id,project_id job_posts:employer_id job_applications:applicant_id,job_id professional_offers:professional_id professional_activity:professional_id professional_follows:follower_id,professional_id reviews:client_id,professional_id reports:reported_client_id,professional_id,reporter_professional_id support_tickets:user_id direct_conversations:client_id,professional_profile_id whatsapp_contact_followups:client_id,professional_id"
  .split(" ").map((x) => { const [t, c] = x.split(":"); return `create table ${t}(id uuid primary key,${c.split(",").map((n) => `${n} uuid`).join(",")}${t === "reports" ? ",reporter_email text" : ""});`; }).join("");
const TABLAS = `create table profiles(id uuid primary key,email text);create table auth.users(id uuid primary key,email text);${RELACIONES}${/create table if not exists public\.user_action_audit \([\s\S]*?\n\);/.exec(migracion("100_user_action_audit.sql"))[0].replace("uuid_generate_v4()", "gen_random_uuid()")}
 create function area_sync_note() returns trigger language plpgsql as 'begin return null;end';`;

test("an orphan profile with an error: it goes, its error stays of nobody; an unknown answer or a failure delete nothing", { timeout: 180_000 }, async () => {
  const { pg, url, cierra } = await supabase({ antes: TABLAS, despues: [migracion("196_client_errors.sql"), migracion("990_data_logs.sql").replace(/^(begin|commit|set local[^;]*);$/gm, "")] });
  const m = await motor({ fuente: { url, llave: "llave-del-sitio" } });
  const cuenta = async (q, ...v) => (await pg.query(q, v)).rows[0].n, perfil = () => cuenta("select count(*)::int n from profiles where id=$1", HUERFANA);
  try {
    await pg.exec(`insert into profiles values('${HUERFANA}','${CORREO}'),('${OTRA}','otra@ensayo.invalid');insert into client_errors(user_id,message) values('${HUERFANA}','uno'),('${OTRA}','dos')`);
    assert.deepEqual(await va(m, "registros"), { estado: "d1", aviso: null });
    await assert.rejects(pg.query("delete from profiles where id=$1", [HUERFANA]), /saved in another place/);
    const { reconcileProfileEmail } = await modulo("export {reconcileProfileEmail} from './src/lib/auth/reconcile-profile-email'");
    let respuesta = { status: 404 }, falla = false; const pedidos = [];
    globalThis[Symbol.for("__cloudflare-context__")] = { env: { DATOS: { olvida: async (p) => { pedidos.push(p); if (falla) throw new Error("no"); return m.claro("olvida", [p]); } } } };
    const admin = {
      auth: { admin: { getUserById: async () => ({ data: { user: null }, error: respuesta }) } },
      from: () => ({ select: () => ({ ilike: async () => ({ data: (await perfil()) ? [{ id: HUERFANA }] : [] }) }), delete: () => ({ eq: async (_, id) => { await pg.query("delete from profiles where id=$1", [id]); } }) }),
    };
    process.env.DATA_DOOR_D1 = "1";
    respuesta = { status: 503 }; assert.equal(await reconcileProfileEmail(admin, CORREO), false); assert.deepEqual([await perfil(), pedidos], [1, []]);
    respuesta = { status: 404 }; falla = true; assert.equal(await reconcileProfileEmail(admin, CORREO), false); assert.equal(await perfil(), 1);
    falla = false; assert.equal(await reconcileProfileEmail(admin, CORREO), true); assert.equal(await perfil(), 0);
    assert.deepEqual((await pg.query("select message,user_id from client_errors order by message")).rows, [{ message: "dos", user_id: OTRA }, { message: "uno", user_id: null }]);
    // Off: nothing is asked of the engine.
    delete process.env.DATA_DOOR_D1; await pg.query("insert into profiles values($1,$2)", [HUERFANA, CORREO]); const antes = pedidos.length;
    assert.equal(await reconcileProfileEmail(admin, CORREO), true); assert.equal(pedidos.length, antes);
  } finally { delete process.env.DATA_DOOR_D1; delete globalThis[Symbol.for("__cloudflare-context__")]; await m.stop(); await cierra(); }
});
test("the two signups that are undone take its data away before deleting the account", () => {
  for (const f of ["client", "professional"]) assert.match(readFileSync(`src/app/api/register/${f}/route.ts`, "utf8"), /await antesDeBorrarPerfil\(userId\);\s+try \{ ?\s*await supabase\.auth\.admin\.deleteUser\(userId\)/, f);
});
