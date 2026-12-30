// The comparator of the data door (docs/infra/puerta-de-datos.md): the same calls of supabase-js to a real PostgREST over the real functions, and to the engine in workerd over D1.
//   node scripts/datos/comparador.mjs            compares, and says what is different
//   node scripts/datos/comparador.mjs --graba    also keeps what Postgres answered in tests/datos/grabado.json, which the tests of every push compare with
import { writeFileSync } from "node:fs";
import { cliente, de, fijo, motor, NADIE, SITIO } from "../../tests/datos/_motor.mjs";
import { ANA, corre, EVA, LUIS } from "../../tests/datos/_llamadas.mjs";
import { siembra } from "../../tests/datos/_siembra.mjs";
import { CLIENTES, enciende } from "./_base.mjs";

const base = await enciende(); let m;
try {
  const pg = fijo(await corre(CLIENTES())); m = await motor(); await siembra(m);
  const d1 = fijo(await corre({ sitio: cliente(m, SITIO), anon: cliente(m, NADIE), ana: cliente(m, de(ANA)), luis: cliente(m, de(LUIS)), eva: cliente(m, de(EVA, { sinFactor: true })) }));
  const bad = pg.filter(([, v], i) => JSON.stringify(v) !== JSON.stringify(d1[i][1])).map(([n]) => n);
  for (const n of bad) { const of = (l) => JSON.stringify(l.find(([x]) => x === n)[1]); console.log(`\n${n}\n  Postgres ${of(pg).slice(0, 900)}\n  D1       ${of(d1).slice(0, 900)}`); }
  console.log(`\n${pg.length} llamadas, ${bad.length} distintas`); process.exitCode = bad.length ? 1 : 0;
  if (process.argv.includes("--graba")) writeFileSync("tests/datos/grabado.json", `[\n${pg.map((x) => JSON.stringify(x)).join(",\n")}\n]\n`);
} finally { await m?.stop(); base.cierra(); }

