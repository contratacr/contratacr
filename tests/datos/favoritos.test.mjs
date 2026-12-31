// Run: node --test tests/datos/favoritos.test.mjs
// What people save, with the real 987 and 991 (docs/infra/puerta-de-datos.md): there and back, another account cannot, what a card says only encrypted, and an account that is deleted, also what others
// saved of what it published. Everybody is invented.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { cliente, de, motor, SITIO, uid } from "./_motor.mjs";
import { funcion, migracion, supabase, va } from "./_supabase.mjs";

const bien = (r) => { assert.equal(r.error, null, JSON.stringify(r.error)); return r.data; };
const YO = uid(80_001), OTRA = uid(80_002), MIA = uid(80_003), SUYA = uid(80_004), EMPRESA = uid(80_005), EMPLEO = uid(80_006), DE_EMPRESA = uid(80_007), PROMO = uid(80_008), AJENO = uid(80_009);
/** The tables with what their migrations say of them; what tells the copy and what records actions leave a mark here, to see that they go on. */
const TABLAS = `create table profiles(id uuid primary key);create table professionals(id uuid primary key,profile_id uuid not null);create table employer_profiles(id uuid primary key,profile_id uuid not null);
 create table job_posts(id uuid primary key,employer_id uuid,employer_profile_id uuid);create table professional_offers(id uuid primary key,professional_id uuid not null);create table moderation_holds(target_type text,target_id uuid,active boolean);
 create table saved_items(id uuid primary key default gen_random_uuid(),user_id uuid not null references profiles(id) on delete cascade,item_type text not null check(item_type in('offer','job','project')),item_id uuid not null,snapshot jsonb not null default '{}',created_at timestamptz not null default now(),unique(user_id,item_type,item_id));
 create table saved_professionals(id uuid primary key default gen_random_uuid(),client_id uuid not null references profiles(id) on delete cascade,professional_id uuid not null references professionals(id) on delete cascade,created_at timestamptz not null default now(),snapshot jsonb,unique(client_id,professional_id));
 create table rastro(de text);create function area_sync_note_view() returns trigger language plpgsql as $$begin insert into public.rastro values('copia');return null;end$$;
 ${/create table if not exists public\.user_action_audit \([\s\S]*?\n\);/.exec(migracion("100_user_action_audit.sql"))[0].replace("uuid_generate_v4()", "gen_random_uuid()").replaceAll(/ references [^,\n]+/g, "")}
 ${funcion("172_compact_operational_audit_storage.sql", "compact_audit_payload")}${funcion("172_compact_operational_audit_storage.sql", "audit_user_row_change")}
 create trigger area_sync_favorite_insert after insert on saved_items for each row execute function area_sync_note_view();create trigger area_sync_favorite_insert after insert on saved_professionals for each row execute function area_sync_note_view();
 create trigger audit_saved_professionals_row_change after insert or update or delete on saved_professionals for each row execute function audit_user_row_change();`;
/** What finalize_account_deletion (166) does with the record of actions, as it is written there, with its account, the numbers of what goes with it and its e-mails as parameters. */
const ANONIMA = /update public\.user_action_audit\s+set actor_user_id = case[\s\S]*?;/.exec(migracion("166_complete_scoped_account_deletion.sql"))[0].replaceAll("target_user_id", "$1::uuid").replaceAll("target_relation_ids", "$2::uuid[]").replaceAll("target_emails", "$3::text[]");
/** The two statements that take the bookmarks of others, as they are written in 993 and in 166. */
const DE_OTROS = [/delete from public\.saved_items s where [^;]*;/.exec(funcion("993_data_moderation.sql", "account_deletion_refs"))[0], /delete from public\.saved_items s\s+where \(s\.item_type = 'job'[^;]*;/.exec(migracion("166_complete_scoped_account_deletion.sql"))[0]];
const BORRADO = `create function borrado_de_otros(p_user uuid,jobs uuid[],offers uuid[]) returns void language plpgsql as $f$ begin perform set_config('app.account_deletion_user_id',p_user::text,true);${DE_OTROS[0]} end $f$;
 create function borrado_final(p_user uuid,target_job_ids uuid[],target_offer_ids uuid[]) returns void language plpgsql as $f$ begin perform set_config('app.account_deletion_user_id',p_user::text,true);${DE_OTROS[1]} end $f$;`;

test("there and back, another account cannot, and an account that is deleted leaves nothing, also what others saved of it", { timeout: 180_000 }, async () => {
  const { pg, url, cierra } = await supabase({ antes: TABLAS, despues: [migracion("991_data_favorites.sql").replace(/^(begin|commit|set local[^;]*);/gm, ""), BORRADO] });
  const m = await motor({ fuente: { url, llave: "llave-del-sitio" } });
  const una = async (q, ...v) => (await pg.query(q, v)).rows, orden = (l) => [...l].sort((a, b) => (a.id < b.id ? -1 : 1));
  const todo = async () => ({ i: (await una("select to_jsonb(t) j from saved_items t order by id")).map((r) => r.j), p: (await una("select to_jsonb(t) j from saved_professionals t order by id")).map((r) => r.j) });
  const manda = async () => { await m.claro("minuto", [], { ms: m.reloj += 20_000 }); assert.deepEqual(await m.filas("select tabla,motivo from datos_espejo"), []); };
  try {
    await pg.exec(`insert into profiles values('${YO}'),('${OTRA}');insert into professionals values('${MIA}','${YO}'),('${SUYA}','${OTRA}');insert into employer_profiles values('${EMPRESA}','${YO}');
     insert into job_posts values('${EMPLEO}','${MIA}',null),('${DE_EMPRESA}',null,'${EMPRESA}'),('${AJENO}','${SUYA}',null);insert into professional_offers values('${PROMO}','${MIA}');`);
    let n = 0; const item = (user_id, item_type, item_id) => `insert into saved_items(id,user_id,item_type,item_id,snapshot) values('${uid(81_000 + ++n)}','${user_id}','${item_type}','${item_id}','{"titulo":"Titulo-secreto"}')`;
    const pro = (client_id, professional_id, nombre = "Nombre-secreto") => `insert into saved_professionals(id,client_id,professional_id,snapshot) values('${uid(82_000 + ++n)}','${client_id}','${professional_id}','{"name":"${nombre}"}')`;
    await pg.exec([item(YO, "job", EMPLEO), item(YO, "job", AJENO), item(OTRA, "job", EMPLEO), item(OTRA, "job", DE_EMPRESA), item(OTRA, "offer", PROMO), item(OTRA, "job", AJENO), pro(YO, SUYA), pro(OTRA, MIA, "Ficha-borrada"), pro(OTRA, SUYA)].join(";"));
    const antes = await todo();
    assert.equal((await va(m, "favoritos")).estado, "d1");
    const sitio = cliente(m, SITIO), yo = cliente(m, de(YO)), otra = cliente(m, de(OTRA));
    assert.deepEqual(orden(bien(await sitio.from("saved_items").select("*"))), antes.i); assert.deepEqual(orden(bien(await sitio.from("saved_professionals").select("*"))), antes.p);
    await assert.rejects(pg.exec("delete from saved_items"), /saved in another place/); await assert.rejects(pg.exec("delete from saved_professionals"), /saved in another place/);
    // Another account sees nothing of this one and changes nothing of it; somebody without a session, a closed account and one without its second factor, nothing.
    assert.deepEqual(bien(await otra.from("saved_items").select("id").eq("user_id", YO)), []); assert.deepEqual(bien(await otra.from("saved_items").delete().eq("user_id", YO).select("id")), []); assert.deepEqual(bien(await otra.from("saved_professionals").delete().eq("client_id", YO).select("id")), []);
    assert.equal((await otra.from("saved_items").insert({ user_id: YO, item_type: "job", item_id: AJENO })).error.code, "42501"); assert.equal((await otra.from("saved_professionals").insert({ client_id: YO, professional_id: MIA })).error.code, "42501");
    for (const quien of [cliente(m, de(null)), cliente(m, de(YO, { sinFactor: true }))]) { const r = await quien.from("saved_items").select("id"); assert.deepEqual(r.data ?? [], []); assert.ok((await quien.from("saved_items").insert({ user_id: YO, item_type: "job", item_id: PROMO })).error); }
    assert.equal(bien(await yo.from("saved_items").select("id")).length, 2);
    // Proposing a row in the name of another one does not tell whether that one has it: the same "no" with and without it, ignoring what is there or not, as Postgres checks the new row first.
    for (const [tabla, por, hay, no] of [["saved_items", "user_id,item_type,item_id", { user_id: OTRA, item_type: "job", item_id: AJENO }, { user_id: OTRA, item_type: "job", item_id: MIA }], ["saved_professionals", "client_id,professional_id", { client_id: OTRA, professional_id: SUYA }, { client_id: OTRA, professional_id: EMPRESA }]])
      for (const ignoreDuplicates of [true, false]) {
        const dice = async (fila) => { const r = await yo.from(tabla).upsert(fila, { onConflict: por, ignoreDuplicates }); return [r.status, r.error?.code, r.error?.message]; };
        // A profile that is not there is refused by its key, before anything: the one that is not saved has to be one that exists.
        const falta = tabla === "saved_professionals" ? { ...no, professional_id: MIA } : no;
        const sin = await dice(falta); assert.equal(sin[1], "42501", JSON.stringify(sin)); assert.deepEqual(await dice(hay), sin, `${tabla}, ignoring: ${ignoreDuplicates}`);
      }
    // Nothing of a card can be read in either base.
    for (const base of [m.datos, m.contacto]) for (const { name } of (await base.prepare("select name from sqlite_master where type='table' and name like 'datos_%'").all()).results) { const all = JSON.stringify((await base.prepare(`select * from ${name}`).all()).results); for (const x of ["Titulo-secreto", "Nombre-secreto", "Ficha-borrada"]) assert.ok(!all.includes(x), `${x} is readable in ${name}`); }
    // What is saved here arrives there, and what tells the copy and records it goes on.
    await pg.exec("delete from rastro"); bien(await yo.from("saved_items").insert({ user_id: YO, item_type: "project", item_id: PROMO, snapshot: { b: 1 } })); bien(await yo.from("saved_professionals").insert({ client_id: YO, professional_id: MIA, snapshot: { a: 1 } })); await manda();
    assert.equal((await una("select 1 from saved_items where item_type='project'")).length, 1); assert.deepEqual((await una("select distinct de from rastro")).map((r) => r.de), ["copia"]); assert.equal((await una("select 1 from user_action_audit where action='saved_professionals.insert' and after_data->>'professional_id'=$1 and entity_owner_user_id=$2", MIA, YO)).length, 1);
    // The deletion of the account. Its statements in Supabase skip what others saved, instead of failing on a closed table; then the engine takes all of it, and Supabase knows before it goes on.
    const args = [YO, [EMPLEO, DE_EMPRESA], [PROMO]], lista = "select borrado_de_otros($1,$2::uuid[],$3::uuid[])"; await una(lista, ...args); assert.equal((await una("select count(*)::int n from saved_items where item_type in('job','offer')"))[0].n, 6);
    await m.claro("olvida", [YO]); await m.claro("olvida", [YO]);
    for (const [tabla, deja] of [["saved_items", [[OTRA, AJENO]]], ["saved_professionals", [[OTRA, SUYA]]]]) {
      const [quien, que] = tabla === "saved_items" ? ["user_id", "item_id"] : ["client_id", "professional_id"];
      assert.deepEqual(bien(await sitio.from(tabla).select(`${quien},${que}`)).map((r) => [r[quien], r[que]]), deja, `${tabla} in D1`); assert.deepEqual((await una(`select ${quien} q,${que} k from ${tabla}`)).map((r) => [r.q, r.k]), deja, `${tabla} in Supabase`);
    }
    await una("select borrado_final($1,$2::uuid[],$3::uuid[])", ...args);
    // The mirror records what the engine took out, which the cascades of before did not: what 166 does with the record, right after, leaves nothing of the account nor the card of its profile.
    const dicen = () => una("select 1 from user_action_audit a where to_jsonb(a)::text ~ $1", `${YO}|${MIA}|Ficha-borrada`); assert.ok((await una("select 1 from user_action_audit where action='saved_professionals.delete' and before_data::text like '%Ficha-borrada%'")).length);
    await una(ANONIMA, YO, [MIA, EMPLEO, DE_EMPRESA, PROMO], []); assert.deepEqual(await dicen(), []);
    // And back, as it was: what is left, the same there.
    await m.datos.prepare("update datos_areas set estado='volviendo',desde=0,paso=null where area='favoritos'").run(); for (let i = 0; i < 12 && (await m.filas("select estado from datos_areas where area='favoritos'"))[0].estado !== "base"; i++) await m.claro("minuto", [], { ms: m.reloj += 20_000 });
    assert.deepEqual(await m.filas("select estado,aviso from datos_areas where area='favoritos'"), [{ estado: "base", aviso: null }]); assert.equal((await todo()).i.length, 1);
    // Open again, the statements of the deletion take the rows themselves, as before.
    await pg.exec(item(OTRA, "offer", PROMO)); await una(lista, ...args); assert.equal((await una("select 1 from saved_items where item_type='offer'")).length, 0);
    await pg.exec(readFileSync("docs/infra/rollback/991_data_favorites.sql", "utf8").replace(/^(begin|commit|set local[^;]*);/gm, "")); assert.equal((await una("select 1 from datos_tablas where area='favoritos'")).length, 0);
  } finally { await m.stop(); await cierra(); }
});
