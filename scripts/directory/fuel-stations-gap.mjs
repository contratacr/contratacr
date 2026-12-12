#!/usr/bin/env node
// Gas stations: compares the stations of the TEST directory (vertical fuel) with OpenStreetMap (amenity=fuel in Costa
// Rica, an Overpass JSON file) and prepares the missing ones for import. READ-ONLY on the database (dry run always):
// the output file is Overpass JSON that stage-import.mjs already accepts
// (node scripts/directory/stage-import.mjs <missing.json> osm --only fuel), so the import goes through the normal
// reviewed path. ARESEP fuel prices are national (place = null) and public_price_current shows them on every
// published fuel place, so a station needs no per-station price row.
// Match: 1) the OSM reference recorded in dir_field_provenance (source osm) of a fuel place; 2) else a fuel place
// within `nearM` metres (listed for review: it may be a different station next door); 3) else missing.
// Usage: node scripts/directory/fuel-stations-gap.mjs <overpass-fuel.json> --env <.env.test> [--out <dir>] [--near 120]
//   Overpass query used: [out:json];area["ISO3166-1"="CR"][admin_level=2]->.cr;nwr["amenity"="fuel"](area.cr);out center tags;
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { readEnvFile, PROD_REF } from './prices/load-prices.mjs';

export function distanceM(a, b) {
  const r = Math.PI / 180; const x = (b.lng - a.lng) * r * Math.cos(((a.lat + b.lat) / 2) * r); const y = (b.lat - a.lat) * r;
  return Math.sqrt(x * x + y * y) * 6371000;
}

/** elements: Overpass elements; places: [{id, lat, lng, status}]; osmRefToPlace: Map('node/1' → place id). */
export function fuelGap(elements, places, osmRefToPlace, { nearM = 120 } = {}) {
  const ids = new Set(places.map((p) => p.id));
  const res = { byRef: [], review: [], missing: [], otherVertical: [] };
  for (const e of elements) {
    const ref = `${e.type}/${e.id}`;
    const pt = { lat: e.lat ?? e.center?.lat, lng: e.lon ?? e.center?.lon };
    const pid = osmRefToPlace.get(ref);
    if (pid && ids.has(pid)) { res.byRef.push(ref); continue; }
    if (pid) { res.otherVertical.push(ref); continue; }
    const near = places.filter((p) => p.lat != null).map((p) => ({ p, d: distanceM({ lat: +p.lat, lng: +p.lng }, pt) })).sort((a, b) => a.d - b.d)[0];
    if (near && near.d <= nearM) { res.review.push({ ref, name: e.tags?.name ?? null, nearSlug: near.p.slug, metres: Math.round(near.d) }); continue; }
    res.missing.push(e);
  }
  return res;
}

async function readAll(url, key, path) {
  let out = [];
  for (let o = 0; ; o += 1000) {
    const r = await fetch(`${url}/rest/v1/${path}`, { headers: { apikey: key, authorization: `Bearer ${key}`, range: `${o}-${o + 999}` } });
    const j = await r.json(); if (!Array.isArray(j)) throw new Error('Lectura fallida');
    out = out.concat(j); if (j.length < 1000) break;
  }
  return out;
}

async function main() {
  const args = process.argv.slice(2);
  const opt = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
  const env = readEnvFile(await readFile(opt('--env'), 'utf8'));
  const url = env.SUPABASE_URL || env.NEXT_PUBLIC_SUPABASE_URL; const key = env.SUPABASE_SERVICE_ROLE_KEY;
  if (url.includes(PROD_REF)) throw new Error('Producción NUNCA');
  const elements = JSON.parse(await readFile(args[0], 'utf8')).elements;
  const places = await readAll(url, key, 'dir_places?select=id,slug,status,lat,lng&vertical_id=eq.fuel');
  const prov = await readAll(url, key, 'dir_field_provenance?select=place_id,source_ref&source_id=eq.osm&field=eq.name');
  const media = await readAll(url, key, 'dir_place_media?select=place_id,kind&status=eq.active');
  const gap = fuelGap(elements, places, new Map(prov.filter((x) => x.source_ref).map((x) => [x.source_ref, x.place_id])), { nearM: Number(opt('--near') ?? 120) });
  const photo = new Set(media.filter((m) => m.kind === 'photo').map((m) => m.place_id));
  const logo = new Set(media.filter((m) => m.kind === 'logo').map((m) => m.place_id));
  const out = opt('--out') ?? '.';
  await mkdir(out, { recursive: true });
  await writeFile(join(out, 'fuel-missing.overpass.json'), JSON.stringify({ elements: gap.missing }, null, 1));
  await writeFile(join(out, 'fuel-review.json'), JSON.stringify(gap.review, null, 1));
  console.log(JSON.stringify({
    testStations: places.length, published: places.filter((p) => p.status === 'published').length,
    withPhoto: places.filter((p) => photo.has(p.id)).length, withLogo: places.filter((p) => logo.has(p.id)).length,
    osm: elements.length, matchedByOsmRef: gap.byRef.length, nearbyForReview: gap.review.length, inOtherVertical: gap.otherVertical.length,
    missing: gap.missing.length, missingNamed: gap.missing.filter((e) => e.tags?.name || e.tags?.brand).length,
  }, null, 1));
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main();
