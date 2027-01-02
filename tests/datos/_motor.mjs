// The engine as Cloudflare runs it (the real Worker in workerd, with its two D1), and supabase-js speaking to it. Not a test. Nothing leaves this computer.
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { createClient } from "@supabase/supabase-js";
import { fuente as deSiembra } from "./_fuente.mjs";
import { D1 as PRUEBA } from "./_prueba.sql.mjs";

export const uid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
/** A migration as separate statements. */
export const sentencias = (text) => text.replace(/^\s*--.*$/gm, "").split(/;\s*(?:\n|$)/).map((s) => s.trim()).filter(Boolean);
export async function aplica(db, base, solo) { for (const f of readdirSync(`cloudflare/d1/${base}/migrations`).sort()) if (!solo || solo(f)) for (const s of sentencias(readFileSync(`cloudflare/d1/${base}/migrations/${f}`, "utf8"))) await db.prepare(s).run(); }
/** `cambios`: [end of the file name, from, to]: the same code with a mistake, to see whether the tests notice. */
export const plugin = (cambios = []) => ({ name: "prueba", setup(b) {
  b.onLoad({ filter: /(src\/lib\/datos\/.*|tests\/datos\/_prueba)\.ts$/ }, ({ path }) => {
    let contents = readFileSync(path, "utf8");
    if (path.endsWith("/registro.ts")) { const with2 = contents.replace(/(REGISTRO:readonly Area\[\]=\[[^\]]*)\]/, "$1,prueba]"); assert.notEqual(with2, contents); contents = `import {prueba} from ${JSON.stringify(join(process.cwd(), "tests/datos/_prueba.ts"))};${with2}`; }
    for (const [file, from, to] of cambios) if (path.endsWith(file)) { assert.ok(contents.includes(from), `${file}: "${from}" is not there`); contents = contents.replace(from, to); }
    return { contents, loader: "ts" };
  });
} });
export const CLAVES = `k1:${Buffer.alloc(32, 7).toString("base64")}`;

/** Migrations of copies that an area reads: COPIAS in tests/datos/areas/<area>.mjs, by their number. */
const copias = readdirSync("tests/datos/areas").flatMap((f) => [...(/export const COPIAS = \[([^\]]*)\]/.exec(readFileSync(`tests/datos/areas/${f}`, "utf8"))?.[1] ?? "").matchAll(/"(\d{4})"/g)].map((m) => m[1]));
export async function motor({ cambios = [], fuente = null } = {}) {
  // Without another one, the seeds of the tests answer for Supabase.
  const propia = fuente ? null : await deSiembra(); fuente ??= propia;
  const out = await build({ stdin: { resolveDir: process.cwd(), loader: "js", contents: `import Datos from "./cloudflare-worker-datos.js";
    // One operation of a base fails, before or after it was done: the cut in the middle.
    let corte = null, n = 0, ahead = 0, leido = []; const real = Date.now; Date.now = () => real() + ahead;
    const punto = async (que, f) => { const mine = corte && ++n === corte.en; if (mine && !corte.despues) throw new Error("corte " + que); const r = await f(); if (mine) throw new Error("corte " + que); return r; };
    const raw = new WeakMap(), base = (db, que) => { // What each question read, for tamano.test.mjs.
      const mide = async (qs, p) => { const r = await p, l = Array.isArray(r) ? r : [r]; l.forEach((x, i) => leido.push([que, qs[i], x.meta?.rows_read ?? 0])); return r; };
      const w = (s, q) => { const x = { bind: (...v) => w(s.bind(...v), q), all: () => punto(que, () => mide([q], s.all())), run: () => punto(que, () => mide([q], s.run())) }; raw.set(x, [s, q]); return x; }; return { prepare: (q) => w(db.prepare(q), q), batch: (l) => punto(que, () => mide(l.map((s) => raw.get(s)[1]), db.batch(l.map((s) => raw.get(s)[0])))) }; };
    const env2 = (env) => ({ ...env, DATOS_D1: base(env.DATOS_D1, "datos"), CONTACTO_D1: base(env.CONTACTO_D1, "contacto") });
    export default { async fetch(r, env, ctx) {
      const { que, args, corte: c, ms } = await r.json(); if (ms !== undefined) ahead = ms; if (c !== undefined) { corte = c; n = 0; } leido = [];
      const waits = [], d = new Datos({ waitUntil: (p) => waits.push(p) }, env2(env));
      try { const v = await (que === "minuto" ? d.scheduled() : que ? d[que](...args) : null); if (args?.at(-1) !== "suelto") await Promise.all(waits); return Response.json({ v: v ?? null, ops: n, leido }); } catch (e) { return Response.json({ fallo: String(e?.message ?? e), ops: n }); }
    } };` }, bundle: true, write: false, format: "esm", target: "es2022", external: ["cloudflare:workers"], tsconfig: "tsconfig.json",
    // Those seeds answer questions, but keep nothing: without a Supabase there is no mirror nor trip.
    plugins: [plugin(propia ? [...cambios, ["trabajador.ts", "r.guardo&&e.fuente", "false"], ["trabajador.ts", "if(e.fuente){", "if(false){"]] : cambios)] });
  const mf = new Miniflare(convertV4MiniflareOptions({ workers: [{ name: "datos", modules: true, script: out.outputFiles[0].text, compatibilityDate: "2026-07-29", d1Databases: { DATOS_D1: "datos", CONTACTO_D1: "contacto" }, bindings: { CONTACT_KEYS: CLAVES, ...(fuente ? { NEXT_PUBLIC_SUPABASE_URL: fuente.url, SUPABASE_SERVICE_ROLE_KEY: fuente.llave, ...(fuente.publica ? { NEXT_PUBLIC_SUPABASE_ANON_KEY: fuente.publica } : {}) } : {}) } }] }));
  const datos = await mf.getD1Database("DATOS_D1"), contacto = await mf.getD1Database("CONTACTO_D1");
  // The copies that are read, and everything from the door on. And pro_index (0074), which 0079 makes again.
  await aplica(datos, "datos", (f) => /^000[1-4]_/.test(f) || f.startsWith("0074_") || Number(f.slice(0, 4)) >= 77 || copias.some((c) => f.startsWith(c))); await aplica(contacto, "contacto", (f) => f.startsWith("0011_"));
  for (const s of sentencias(PRUEBA)) await datos.prepare(s).run();
  // The tests put an area where they want it; the order of the steps has its own test.
  await datos.prepare("drop trigger datos_areas_orden").run();
  // Also the one between `resenas` and `negocios` (0088): negocios-promedio.test.mjs proves it.
  for (const t of ["datos_areas_promedio_ida", "datos_areas_promedio_vuelta"]) await datos.prepare(`drop trigger if exists ${t}`).run();
  const llama = async (que, args = [], mas = {}) => (await (await mf.dispatchFetch("http://datos/", { method: "POST", body: JSON.stringify({ que, args, ...mas }) })).json());
  const claro = async (...a) => { const r = await llama(...a); if (r.fallo) throw new Error(r.fallo); return r.v; };
  const filas = async (sql, ...v) => (await datos.prepare(sql).bind(...v).all()).results;
  const estado = (area, e) => datos.prepare("update datos_areas set estado=?2,desde=0,paso=null where area=?1").bind(area, e).run();
  /** The copy of the places, as the job of every minute leaves it. */
  const fresca = () => datos.prepare("update copy_state set v=case k when 'complete' then '1' when 'fresh_at' then ?1 when 'hold' then '0' else v end where area in('resenas','negocio')").bind(String(Date.now() + 3_600_000 * 24 * 30)).run();
  return { mf, datos, contacto, llama, claro, filas, estado, fresca, fuente, stop: async () => { await mf.dispose(); await propia?.cierra(); } };
}
export const SITIO = { rol: "service_role", persona: null }, NADIE = { rol: "anon", persona: null }, de = (persona, mas) => ({ rol: "authenticated", persona, ...mas });
/** supabase-js, with the engine instead of the network. */
export const cliente = (m, quien, options = {}) => createClient("https://demo.supabase.co", "anon", { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: async (input, init) => {
  const r = new Request(input, init), u = new URL(r.url), a = await m.llama("pide", [{ metodo: r.method, ruta: u.pathname.replace(/^\/rest\/v1\//, ""), consulta: u.search, cabeceras: Object.fromEntries(r.headers), cuerpo: ["GET", "HEAD"].includes(r.method) ? null : await r.text() }, quien, ...(options.suelto ? ["suelto"] : [])]);
  if (a.fallo) throw new Error(a.fallo); if (a.v.paso) return Response.json({ code: "PASO", message: "base" }, { status: 421 });
  return new Response([204, 304].includes(a.v.estado) ? null : a.v.cuerpo, { status: a.v.estado, headers: a.v.cabeceras });
} } });

/** Part of the application, for node. */
export async function modulo(contents, stubs = {}, cambios = []) {
  const out = await build({ stdin: { contents, resolveDir: process.cwd(), loader: "ts" }, bundle: true, write: false, format: "esm", platform: "node", tsconfig: "tsconfig.json", external: ["next", "next/*"], banner: { js: `import{createRequire as crearRequire}from"node:module";const require=crearRequire(${JSON.stringify(import.meta.url)});` },
    plugins: [{ name: "stubs", setup(b) { b.onResolve({ filter: /.*/ }, (a) => (Object.hasOwn(stubs, a.path) ? { path: a.path, namespace: "stub" } : undefined)); b.onLoad({ filter: /.*/, namespace: "stub" }, (a) => ({ contents: stubs[a.path], resolveDir: process.cwd() })); } }, plugin(cambios)] });
  const file = join(mkdtempSync(join(tmpdir(), "datos-")), "m.mjs"); writeFileSync(file, out.outputFiles[0].text); return import(pathToFileURL(file));
}
/** A transcript that is the same each time: the moment and the random codes are taken out. */
export function fijo(x) {
  // A day with no time is said from today in Costa Rica, as the invented rows are written: what was recorded one day is the same the next.
  const codes = new Map(), now = Date.now(), today = Date.parse(new Date(now - 6 * 3_600_000).toISOString().slice(0, 10));
  const day = (t, d) => { const n = Math.round((Date.parse(d) - today) / 86_400_000); return Math.abs(n) <= 30 ? `"<hoy${n < 0 ? "" : "+"}${n}>"` : t; };
  return JSON.parse(JSON.stringify(x, (_, v) => (v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, v[k]])) : v)).replace(/\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:\+00:00|Z)/g, (t) => (Math.abs(Date.parse(t) - now) < 86_400_000 ? "<ahora>" : t))
    .replace(/"(\d{4}-\d\d-\d\d)"/g, day)
    // The same day inside the message of a repeated key ("Key (…)=(…, 2027-01-01) already exists."), and only there.
    .replace(/Key \([^()]*\)=\([^()]*\)/g, (key) => key.replace(/\d{4}-\d\d-\d\d/g, (d) => day(d, d).replaceAll('"', "")))
    .replace(/\b[0-9a-f]{32}\b/g, (t) => (/^(..)\1+$/.test(t) ? t : codes.get(t) ?? (codes.set(t, `<codigo ${codes.size + 1}>`), codes.get(t)))));
}
