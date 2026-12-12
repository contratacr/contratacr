#!/usr/bin/env node
// Finds common products (with a public GTIN) on the three VTEX stores by text search, 50 per page, one store after
// another with one polite client (08:00–17:00 CR only; stops a store on a block). Output feeds build-basket.mjs.
// Usage: node scripts/directory/prices/discover-basket.mjs <out.json>
import { writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { discoverVtex, vtexClient } from './collectors/vtex.mjs';

export const QUERIES = ['arroz', 'frijoles', 'leche', 'huevos', 'aceite', 'azucar', 'cafe', 'pan cuadrado', 'atun', 'sardinas', 'papel higienico',
  'detergente', 'suavizante', 'cloro', 'jabon de baño', 'crema dental', 'champu', 'desodorante', 'pasta', 'salsa de tomate', 'sal', 'harina',
  'avena', 'cereal', 'galletas', 'mantequilla', 'margarina', 'queso', 'yogurt', 'natilla', 'jugo', 'refresco', 'agua', 'pañales',
  'toallas sanitarias', 'servilletas', 'lavaplatos', 'mayonesa', 'salsa lizano', 'frijoles molidos', 'maiz', 'tortillas', 'pollo',
  'carne molida', 'embutidos', 'salchichas', 'jamon', 'gelatina', 'chocolate', 'te', 'consome', 'vinagre', 'limpiador',
  'alimento para perro', 'alimento para gato', 'acetaminofen', 'alcohol', 'repelente', 'bolsas basura', 'papel aluminio'];

async function main() {
  const client = vtexClient(); const stores = {};
  for (const s of ['walmart', 'masxmenos', 'maxipali']) {
    try { stores[s] = await discoverVtex(QUERIES, { store: s, client, log: (m) => console.log(s, m) }); }
    catch (e) { console.log(`${s}: ${e.message}`); stores[s] = stores[s] ?? []; }
  }
  await writeFile(process.argv[2], JSON.stringify({ at: new Date().toISOString(), queries: QUERIES, stores }));
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main();
