// The comparator of the data door (docs/infra/puerta-de-datos.md): the same calls of supabase-js to a real PostgREST over the real functions, and to the engine in workerd over D1.
//   node scripts/datos/comparador.mjs [area]            compares, and says what is different. Without an area, all of them and the engine alone (`motor`)
//   node scripts/datos/comparador.mjs [area] --graba    also keeps what Postgres answered in tests/datos/grabado/<area>.json, which the tests of every push compare with
import { writeFileSync } from "node:fs";
import { cliente, de, fijo, modulo, motor, NADIE, SITIO } from "../../tests/datos/_motor.mjs";
const B = String.fromCharCode(92); // text:check reads an escape written in a file as damaged text
import { ANA, corre, EVA, grabado, LUIS, NOMBRES_DE_AREAS } from "../../tests/datos/_llamadas.mjs";
import { siembra } from "../../tests/datos/_siembra.mjs";
import { CLIENTES, enciende, permisosDistintos } from "./_base.mjs";

const all = ["motor", ...NOMBRES_DE_AREAS], one = process.argv.slice(2).find((a) => !a.startsWith("--")); if (one && !all.includes(one)) throw new Error(`no such area: ${one}`);
const base = await enciende(); let m;
try {
  const { REGISTRO } = await modulo("export {REGISTRO} from './src/lib/datos/registro'"), otros = permisosDistintos(REGISTRO.filter((a) => !one || a.nombre === (one === "motor" ? "prueba" : one)));
  for (const x of otros) console.log(`permisos: ${x}`); if (otros.length) process.exitCode = 1;
  m = await motor(); await siembra(m); const clientes = { sitio: cliente(m, SITIO), anon: cliente(m, NADIE), ana: cliente(m, de(ANA)), luis: cliente(m, de(LUIS)), eva: cliente(m, de(EVA, { sinFactor: true })) };
  for (const area of one ? [one] : all) {
    const pg = fijo(await corre(CLIENTES(), area)), d1 = fijo(await corre(clientes, area)), bad = pg.filter(([, v], i) => JSON.stringify(v) !== JSON.stringify(d1[i][1])).map(([n]) => n);
    for (const n of bad) { const of = (l) => JSON.stringify(l.find(([x]) => x === n)[1]); console.log(`\n${n}\n  Postgres ${of(pg).slice(0, 900)}\n  D1       ${of(d1).slice(0, 900)}`); }
    console.log(`${area}: ${pg.length} llamadas, ${bad.length} distintas`); if (bad.length) process.exitCode = 1;
    if (process.argv.includes("--graba")) writeFileSync(grabado(area), `[\n${pg.map((x) => JSON.stringify(x).replaceAll(`${B}${B}u00`, `${B}${B}u${B}u00300`)).join(",\n")}\n]\n`);
  }
} finally { await m?.stop(); base.cierra(); }
