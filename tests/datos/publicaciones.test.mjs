// Run: node --test tests/datos/*.test.mjs
// What the areas of docs/infra/puerta-de-datos-publicaciones.md promise besides answering as Postgres: two at once, a call that is repeated because its answer was lost, what is encrypted and what is left of an account. Everybody is invented.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import test, { after, before } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { ANA, LUIS } from "./_llamadas.mjs";
import { cliente, de, modulo, motor, SITIO, uid } from "./_motor.mjs";
import { siembra } from "./_siembra.mjs";

/** The same row, whatever the order of what is inside. */
const canonica = (v) => JSON.stringify(v, (_, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));
let m, sitio; const persona = (n) => uid(90_000 + n), bien = (r) => { assert.equal(r.error, null, JSON.stringify(r.error)); return r.data; }, varios = (n, f) => Promise.all(Array.from({ length: n }, (_, k) => f(k)));
before(async () => { m = await motor(); await siembra(m); sitio = cliente(m, SITIO, { suelto: true }); }); after(() => m.stop());

const documento = (user_id, mas) => ({ id: crypto.randomUUID(), user_id, tipo: "cv", titulo: "CV", datos: { cv: {} }, ...mas });
test("two at once: the 20 documents of a person, and only one that is opened", { timeout: 300_000 }, async () => {
  for (let i = 0; i < 15; i++) {
    const yo = persona(i), d = cliente(m, de(yo), { suelto: true }); bien(await d.from("cv_documents").insert(Array.from({ length: 18 }, () => documento(yo))));
    const all = await varios(6, () => d.from("cv_documents").insert(documento(yo))), no = all.filter((r) => r.error); assert.equal(no.length, 4); for (const r of no) assert.deepEqual([r.error.code, r.error.message], ["23514", "cv_documents_limit"]);
    const ids = bien(await d.from("cv_documents").select("id").limit(4)).map((x) => x.id); for (const r of await Promise.all([...ids, ids[0]].map((p_id) => d.rpc("set_public_cv_document", { p_id })))) assert.equal(bien(r), true);
    assert.equal(bien(await sitio.from("cv_documents").select("id").eq("user_id", yo).eq("publico", true)).length, 1); assert.equal(bien(await sitio.from("cv_documents").select("id").eq("user_id", yo)).length, 20);
    // The same document sent twice, because its answer was lost, is one.
    const otro = documento(persona(500 + i)), dos = await varios(2, () => sitio.from("cv_documents").insert(otro)); assert.deepEqual(dos.map((r) => r.error?.code ?? "sí").sort(), ["23505", "sí"]);
  }
});
test("two at once: each thing of the round and each week of a professional is of one", { timeout: 300_000 }, async () => {
  for (let i = 0; i < 25; i++) {
    const cosas = Array.from({ length: 4 }, (_, k) => ({ rule: "jobs", action: "sigue", ref_id: persona(1000 + i * 10 + k), episode: "", person_id: ANA, via: "ninguno" })), clave = { onConflict: "rule,action,ref_id,episode,person_id", ignoreDuplicates: true };
    const all = (await varios(4, (k) => sitio.from("publication_round_log").upsert(k % 2 ? cosas : cosas.slice(1), clave).select("ref_id"))).flatMap((r) => bien(r).map((x) => x.ref_id)); assert.deepEqual(all.sort(), cosas.map((c) => c.ref_id).sort());
    const semana = await varios(5, (k) => sitio.from("trabajos_reportados").upsert({ professional_id: persona(2000 + i), semana: "2026-07-06", contactos: k }, { onConflict: "professional_id,semana", ignoreDuplicates: true }).select("id")); assert.equal(semana.flatMap(bien).length, 1);
    // A contact answered twice at once, and one that is of somebody already: it does not change hands.
    const id = persona(3000 + i), marca = id.replaceAll("-", ""); bien(await sitio.from("whatsapp_contact_followups").insert({ id, professional_id: persona(1), anonymous_token_hash: marca, professional_name: "x" }));
    const pasa = await varios(2, (k) => sitio.from("whatsapp_contact_followups").update({ client_id: persona(4000 + k) }).eq("anonymous_token_hash", marca).is("client_id", null).select("id")); assert.equal(pasa.flatMap(bien).length, 1);
  }
});
test("a rule turned on twice at once counts from one moment", async () => {
  bien(await sitio.rpc("publication_rule_set", { p_rule: "jobs", p_state: "off" })); const [a, b] = (await varios(2, () => sitio.rpc("publication_rule_set", { p_rule: "jobs", p_state: "on" }))).map(bien); assert.equal(a.since, b.since); assert.ok(a.since);
});
test("what a document says is only in the encrypted base", async () => {
  const yo = persona(5000), dice = ["Titulo-secreto", "secreto@ensayo.invalid", "Nota-secreta", "f0".repeat(32)]; bien(await sitio.from("whatsapp_contact_followups").insert({ professional_id: persona(1), anonymous_token_hash: dice[3], professional_name: "x" })); assert.equal(bien(await sitio.from("whatsapp_contact_followups").select("id").eq("anonymous_token_hash", dice[3]).is("client_id", null)).length, 1); bien(await sitio.from("cv_documents").insert(documento(yo, { titulo: dice[0], datos: { cv: { correo: dice[1] } } }))); bien(await sitio.from("job_application_drafts").insert({ user_id: yo, job_id: persona(1), datos: { nota: dice[2] } }));
  for (const { name } of await m.filas("select name from sqlite_master where type='table' and name like 'datos_%'")) { const all = JSON.stringify(await m.filas(`select * from ${name}`)); for (const x of dice) assert.ok(!all.includes(x), `${x} is in ${name}`); }
  for (const { name } of (await m.contacto.prepare("select name from sqlite_master where type='table' and name like 'datos_%'").all()).results) { const all = JSON.stringify((await m.contacto.prepare(`select * from ${name}`).all()).results); for (const x of dice) assert.ok(!all.includes(x), `${x} is readable in ${name}`); }
  assert.equal(bien(await sitio.from("cv_documents").select("datos").eq("user_id", yo).single()).datos.cv.correo, dice[1]);
});
/** A Supabase with these tables, the real 987 and what 992 adds to it: what the trip and the mirror ask for. */
const TABLAS = `create table cv_documents(id uuid primary key default gen_random_uuid(),user_id uuid not null,tipo text not null,titulo text not null default '',datos jsonb not null,created_at timestamptz not null default now(),updated_at timestamptz not null default now(),publico boolean not null default false);create unique index cv_documents_un_publico on cv_documents(user_id) where publico;
 create table professional_cv_files(professional_id uuid primary key,path text not null unique,mime text not null,size integer not null,visible boolean not null default false,version uuid not null default gen_random_uuid());create table job_application_drafts(user_id uuid not null,job_id uuid not null,datos jsonb not null default '{}',updated_at timestamptz not null default now(),primary key(user_id,job_id));
 create table whatsapp_contact_followups(id uuid primary key default gen_random_uuid(),professional_id uuid not null,client_id uuid,anonymous_token_hash text,professional_name text not null,service_name text,status text not null default 'contacted',contacted_at timestamptz not null default now(),follow_up_at timestamptz not null default now()+interval '5 days',responded_at timestamptz,created_at timestamptz not null default now(),updated_at timestamptz not null default now(),contact_method text not null default 'whatsapp');
 create table trabajos_reportados(id uuid primary key default gen_random_uuid(),professional_id uuid not null,semana date not null,contactos integer not null default 0,cerrados integer,enviado_en timestamptz not null default now(),respondido_en timestamptz,unique(professional_id,semana));
 create table publication_rules(rule text primary key,state text not null default 'off',since timestamptz,updated_at timestamptz not null default now());create table publication_round_log(id uuid primary key default gen_random_uuid(),rule text not null,action text not null,ref_id uuid not null,episode text not null default '',person_id uuid not null,via text not null default 'ninguno',at timestamptz not null default now(),unique(rule,action,ref_id,episode,person_id));`;
async function supabase() {
  const pg = new PGlite(), lee = (f) => readFileSync(`supabase/migrations/${f}`, "utf8"); await pg.exec(`set timezone='UTC';create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create function auth.uid() returns uuid language sql as 'select null::uuid';${TABLAS}`);
  await pg.exec(lee("987_data_door.sql").replace(/^insert into public\.datos_tablas[^;]*;/gm, "")); for (const [q] of lee("992_data_publications.sql").matchAll(/^insert into public\.datos_tablas[^;]*;/gm)) await pg.exec(q);
  const cmp = (s) => s.replace(/(\w+)\.(gt|eq)\.([^,()]+)/g, (_, c, o, v) => `${c}${o === "gt" ? ">" : "="}'${v}'`);
  const server = createServer(async (q, s) => { let cuerpo = ""; for await (const c of q) cuerpo += c; const u = new URL(q.url, "http://x"), que = u.pathname.replace("/rest/v1/", ""), p = u.searchParams, da = (n, v, h = {}) => { s.writeHead(n, { "content-type": "application/json", ...h }); s.end(v === undefined ? undefined : JSON.stringify(v)); };
    try {
      if (que.startsWith("rpc/")) { const a = JSON.parse(cuerpo), k = Object.keys(a); return da(200, (await pg.query(`select public.${que.slice(4)}(${k.map((x, i) => `${x}=>$${i + 1}`)}) j`, k.map((x) => (typeof a[x] === "object" ? JSON.stringify(a[x]) : a[x])))).rows[0].j); }
      if (q.method === "HEAD") return da(200, undefined, { "content-range": `*/${(await pg.query(`select count(*) n from public.${que}`)).rows[0].n}` });
      const or = p.get("or"), w = or ? cmp(or).replace(/,and\(([^)]*)\)/, (_, x) => ` or (${x.replace(",", " and ")})`) : "true";
      da(200, (await pg.query(`select to_jsonb(t) j from (select ${p.get("select") ?? "*"} from public.${que} where ${w}${p.get("order") ? ` order by ${p.get("order").replaceAll(".", " ")}` : ""} limit ${p.get("limit") ?? 1000}) t`)).rows.map((r) => r.j));
    } catch (e) { da(400, { code: e.code, message: e.message }); } });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok)); return { pg, server, url: `http://127.0.0.1:${server.address().port}` };
}
test("there with the real 987 and 992, and an account that is deleted leaves nothing here nor in Supabase; the others stay whole", { timeout: 120_000 }, async () => {
  const { pg, server, url } = await supabase(), n = await motor({ fuente: { url, llave: "llave-del-sitio" } });
  try {
    const yo = persona(6000), otra = persona(6001), ficha = persona(6002), suya = persona(6003), T = "whatsapp_contact_followups", todas = ["cv_documents", "professional_cv_files", "job_application_drafts", T, "trabajos_reportados", "publication_rules", "publication_round_log"];
    await pg.exec("insert into publication_rules(rule) values('jobs')");
    for (const [quien, pro] of [[yo, ficha], [otra, suya]]) await pg.exec(`insert into cv_documents(user_id,tipo,titulo,datos,publico) values('${quien}','cv','Titulo-secreto','{"b":1,"a":["ñ"]}',true);insert into professional_cv_files(professional_id,path,mime,size) values('${pro}','${quien}/${pro}/x.pdf','application/pdf',1);insert into job_application_drafts(user_id,job_id) values('${quien}','${persona(1)}');
     insert into trabajos_reportados(professional_id,semana) values('${pro}','2026-07-06');insert into publication_round_log(rule,action,ref_id,person_id) values('jobs','sigue','${persona(1)}','${quien}');insert into ${T}(professional_id,client_id,professional_name) values('${persona(1)}','${quien}','x'),('${pro}','${LUIS}','x');`);
    const antes = {}; for (const t of todas) antes[t] = (await pg.query(`select to_jsonb(t) j from ${t} t order by 1`)).rows.map((r) => r.j);
    await n.datos.prepare("update datos_areas set estado='base',paso=null").run(); let ms = 0; const d = cliente(n, SITIO);
    for (const a of ["curriculum", "seguimientos", "rondas"]) { await n.estado(a, "yendo"); for (let i = 0; i < 12 && (await n.filas("select estado from datos_areas where area=?1", a))[0].estado === "yendo"; i++) await n.claro("minuto", [], { ms: ms += 20_000 }); assert.deepEqual(await n.filas("select estado,aviso from datos_areas where area=?1", a), [{ estado: "d1", aviso: null }]); }
    for (const t of todas) { const hay = bien(await d.from(t).select("*")), k = (x) => canonica(x); assert.deepEqual(hay.map(k).sort(), antes[t].map(k).sort(), t); await assert.rejects(pg.exec(`delete from ${t}`), /saved in another place/, t); }
    // Its professional profile is still in Supabase: this is what process.ts asks for before.
    const { olvidarLoDeSuFicha } = await modulo("export {olvidarLoDeSuFicha} from './src/lib/account-deletion/ficha'", {}), db = { from: (t) => (t === "professionals" ? { select: () => ({ eq: async (_, id) => ({ data: id === yo ? [{ id: ficha }] : [], error: null }) }) } : d.from(t)) };
    await olvidarLoDeSuFicha(db, persona(6009)); await olvidarLoDeSuFicha(db, yo); await n.claro("olvida", [yo]); await n.claro("olvida", [yo]);
    const quedan = async (de, quien, pro) => Promise.all([["cv_documents", "user_id", quien], ["job_application_drafts", "user_id", quien], ["professional_cv_files", "professional_id", pro], ["trabajos_reportados", "professional_id", pro], ["publication_round_log", "person_id", quien], [T, "client_id", quien], [T, "professional_id", pro]].map(de));
    for (const de of [async ([t, k, v]) => bien(await d.from(t).select(k).eq(k, v)).length, async ([t, k, v]) => Number((await pg.query(`select count(*) n from ${t} where ${k}=$1`, [v])).rows[0].n)]) { assert.deepEqual(await quedan(de, yo, ficha), [0, 0, 0, 0, 0, 0, 0]); assert.deepEqual(await quedan(de, otra, suya), [1, 1, 1, 1, 1, 1, 1]); }
    await assert.rejects(olvidarLoDeSuFicha({ from: () => ({ select: () => ({ eq: async () => ({ data: null, error: { message: "no" } }) }) }) }, yo));
    // The public one changes, and Supabase, with its unique index, takes it.
    const e = cliente(n, de(otra)), nuevo = documento(otra); bien(await e.from("cv_documents").insert(nuevo)); assert.equal(bien(await e.rpc("set_public_cv_document", { p_id: nuevo.id })), true); await n.claro("minuto", [], { ms: ms += 20_000 }); await n.claro("minuto", [], { ms: ms += 20_000 });
    assert.deepEqual((await pg.query("select id from cv_documents where publico")).rows, [{ id: nuevo.id }]); assert.deepEqual(await n.filas("select * from datos_espejo"), []);
  } finally { await n.stop(); server.close(); await pg.close(); }
});
