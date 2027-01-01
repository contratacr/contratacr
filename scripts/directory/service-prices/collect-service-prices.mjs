#!/usr/bin/env node
// Guías de precios de servicios: recolector piloto (2026-12-16). Dos fuentes:
//   mtss    → lista oficial de salarios mínimos por ocupación (piso legal, kind official_floor)
//   perfiles→ precios publicados en perfiles de ContrataCR, agregados (kind market, mínimo 5 profesionales)
// Por defecto es DRY-RUN: no toca la base, escribe un JSON en ~/contratacr-archivo/guias-precios/.
// Reglas: solo 08:00–17:00 hora de Costa Rica, una petición a la vez, se detiene ante cualquier bloqueo (nunca lo
// rodea), sin sesión ni cookies, nombre de lector genérico.
// Uso: node scripts/directory/service-prices/collect-service-prices.mjs [--sources mtss,perfiles] [--out <dir>]
//        [--fixtures]  (sin red: usa scripts/directory/fixtures/service-prices/; sirve fuera de horario y en pruebas)
//        [--write]     (inserta en public.service_price_observations con SUPABASE_SERVICE_ROLE_KEY; solo test,
//                       solo cuando la migración ya esté aplicada)
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { crClock, insideCollectionWindow, politeBinaryClient, checkObservation, BlockedError, WindowClosedError } from './lib.mjs';
import { collectMtss, parseMtssItems, MTSS_URL } from './collectors/mtss.mjs';
import { collectOwnData, aggregateProfiles } from './collectors/own-data.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const FIXTURES = join(HERE, '..', 'fixtures', 'service-prices');
export const DEFAULT_OUT = join(homedir(), 'contratacr-archivo', 'guias-precios');

/** Runs the sources one after another. deps lets tests inject fakes. Returns the run object (never touches the DB). */
export async function runCollection({ sources = ['mtss', 'perfiles'], fixtures = false, deps = {}, now = () => new Date(), log = console.log, env = process.env } = {}) {
  const observedOn = crClock(now()).date;
  const run = { startedAt: now().toISOString(), crDate: observedOn, mode: fixtures ? 'fixtures' : 'red', sources: {}, observations: [], rejected: [] };
  if (!fixtures && !insideCollectionWindow(now())) { run.windowClosed = true; log('Fuera del horario 08:00–17:00 (Costa Rica): no se consulta la red.'); return run; }
  for (const s of sources) {
    try {
      let out;
      if (s === 'mtss') {
        if (fixtures) {
          const items = JSON.parse(await readFile(join(FIXTURES, 'mtss-items.json'), 'utf8'));
          out = parseMtssItems(items, { year: 2026, url: MTSS_URL(2026), observedOn });
        } else {
          out = await (deps.collectMtss ?? collectMtss)({ client: deps.client ?? politeBinaryClient('mtss'), now: now(), log, observedOn });
        }
      } else if (s === 'perfiles') {
        if (fixtures) {
          const rows = JSON.parse(await readFile(join(FIXTURES, 'perfiles.json'), 'utf8'));
          out = aggregateProfiles(rows, { observedOn, evidenceUrl: 'https://contratacr.com/servicios' });
        } else {
          out = await (deps.collectOwnData ?? collectOwnData)({ supabaseUrl: env.NEXT_PUBLIC_SUPABASE_URL, anonKey: env.NEXT_PUBLIC_SUPABASE_ANON_KEY, observedOn, log });
        }
      } else { log(`Fuente desconocida: ${s}`); continue; }
      const { observations = [], ...meta } = out;
      run.sources[s] = { ...meta, observations: observations.length };
      for (const o of observations) {
        const errs = checkObservation(o);
        if (errs.length) run.rejected.push({ source: s, service: o.service, errs }); else run.observations.push(o);
      }
    } catch (e) {
      if (e instanceof WindowClosedError) { run.windowClosed = true; log(e.message); break; }
      run.sources[s] = { error: e.message, blocked: e instanceof BlockedError };
      log(`  ${s}: ${e.message} (se detiene esta fuente)`);
    }
  }
  run.finishedAt = now().toISOString();
  return run;
}

/** Inserts the run into the observations table (service role, test only). Duplicates are ignored by the unique key. */
async function writeToDb(run, env) {
  const url = env.NEXT_PUBLIC_SUPABASE_URL; const key = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('--write necesita NEXT_PUBLIC_SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY (de test)');
  const rows = run.observations.map(({ typical, ...o }) => ({ ...o, typical: typical ?? null }));
  const pide = env.DATA_DOOR_URL ? (await import('../../datos/puerta-guiones.mjs')).fetchConPuerta(url, env) : fetch;
  const r = await pide(`${url}/rest/v1/service_price_observations?on_conflict=source,service,variant,region,unit,kind,observed_on`, {
    method: 'POST', body: JSON.stringify(rows),
    headers: { apikey: key, authorization: `Bearer ${key}`, 'content-type': 'application/json', prefer: 'resolution=ignore-duplicates,return=minimal' },
  });
  if (!r.ok) throw new Error(`Inserción: HTTP ${r.status} ${await r.text()}`);
  return rows.length;
}

async function main(argv) {
  const arg = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : undefined; };
  const sources = (arg('--sources') ?? 'mtss,perfiles').split(',').map((s) => s.trim()).filter(Boolean);
  const out = arg('--out') ?? DEFAULT_OUT;
  const run = await runCollection({ sources, fixtures: argv.includes('--fixtures') });
  await mkdir(out, { recursive: true });
  const stamp = run.startedAt.replace(/[:.]/g, '-');
  const file = join(out, `observaciones-${run.crDate}${run.mode === 'fixtures' ? '-fixtures' : ''}-${stamp}.json`);
  await writeFile(file, JSON.stringify(run, null, 2));
  console.log(`${run.observations.length} observaciones válidas, ${run.rejected.length} rechazadas → ${file}`);
  if (argv.includes('--write')) {
    if (run.mode === 'fixtures') { console.log('--write se ignora con --fixtures.'); return; }
    console.log(`Insertadas: ${await writeToDb(run, process.env)}`);
  } else console.log('Dry-run: no se escribió nada en la base (use --write para insertar en test).');
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main(process.argv.slice(2)).catch((e) => { console.error(e); process.exit(1); });
}
