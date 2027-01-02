// The comparator of the data door (docs/infra/puerta-de-datos.md): the same calls of supabase-js to a real PostgREST over the real functions, and to the engine in workerd over D1.
//   node scripts/datos/comparador.mjs [area]            compares, and says what is different. Without an area, all of them and the engine alone (`motor`)
//   node scripts/datos/comparador.mjs [area] --graba    also keeps what Postgres answered in tests/datos/grabado/<area>.json, which the tests of every push compare with
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { cliente, de, fijo, modulo, motor, NADIE, SITIO } from "../../tests/datos/_motor.mjs";
const B = String.fromCharCode(92); // text:check reads an escape written in a file as damaged text
import { ANA, corre, EVA, grabado, LUIS, NOMBRES_DE_AREAS } from "../../tests/datos/_llamadas.mjs";
import { siembra } from "../../tests/datos/_siembra.mjs";
import { CLIENTES, enciende, permisosDistintos, sql } from "./_base.mjs";

const all = ["motor", ...NOMBRES_DE_AREAS], one = process.argv.slice(2).find((a) => !a.startsWith("--")); if (one && !all.includes(one)) throw new Error(`no such area: ${one}`);
// What is recorded is always of an area on a base of its own, as motor.test.mjs compares it: recording them all, one run for each.
if (!one && process.argv.includes("--graba")) { for (const a of all) execFileSync(process.execPath, [process.argv[1], a, "--graba"], { stdio: "inherit" }); process.exit(process.exitCode ?? 0); }
const base = await enciende(); let m;
try {
  const { REGISTRO } = await modulo("export {REGISTRO} from './src/lib/datos/registro'"), otros = permisosDistintos(REGISTRO.filter((a) => !one || a.nombre === (one === "motor" ? "prueba" : one)));
  for (const x of otros) console.log(`permisos: ${x}`); if (otros.length) process.exitCode = 1;
  // The same as datos_permisos() says on a hosted base: the deploy of the engine compares it with this file. One table in each line.
  const dicen = Object.entries(JSON.parse(sql("select public.datos_permisos()"))).filter(([t]) => !t.startsWith("zz_")).sort(([x], [y]) => (x < y ? -1 : 1)).map(([t, v]) => [t, { ...v, areas: v.areas.filter((a) => a !== "prueba") }]), hoja = `{\n${dicen.map(([t, v]) => ` ${JSON.stringify(t)}: ${JSON.stringify(v)}`).join(",\n")}\n}\n`, HOJA = "scripts/datos/permisos.json";
  if (process.argv.includes("--graba")) writeFileSync(HOJA, hoja); else if (hoja !== (existsSync(HOJA) ? readFileSync(HOJA, "utf8") : "")) { console.log(`permisos: ${HOJA} no es lo que dejan las migraciones: --graba`); process.exitCode = 1; }
  m = await motor(); await siembra(m); const clientes = { sitio: cliente(m, SITIO), anon: cliente(m, NADIE), ana: cliente(m, de(ANA)), luis: cliente(m, de(LUIS)), eva: cliente(m, de(EVA, { sinFactor: true })) };
  for (const area of one ? [one] : all) {
    const pg = fijo(await corre(CLIENTES(), area)), d1 = fijo(await corre(clientes, area)), bad = pg.filter(([, v], i) => JSON.stringify(v) !== JSON.stringify(d1[i][1])).map(([n]) => n);
    for (const n of bad) { const of = (l) => JSON.stringify(l.find(([x]) => x === n)[1]); console.log(`\n${n}\n  Postgres ${of(pg).slice(0, 900)}\n  D1       ${of(d1).slice(0, 900)}`); }
    console.log(`${area}: ${pg.length} llamadas, ${bad.length} distintas`); if (bad.length) process.exitCode = 1;
    if (process.argv.includes("--graba")) writeFileSync(grabado(area), `[\n${pg.map((x) => JSON.stringify(x).replaceAll(`${B}${B}u00`, `${B}${B}u${B}u00300`)).join(",\n")}\n]\n`);
  }
} finally { await m?.stop(); base.cierra(); }
