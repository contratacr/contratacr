// Fuente propia: los precios que los profesionales publican en su perfil (professionals.pricing y hourly_rate), leídos
// con la llave pública (anon), las mismas columnas que ya muestra cada perfil. NUNCA se guarda un precio individual:
// solo un agregado por (servicio, unidad) y solo si hay al menos MIN_SAMPLE profesionales distintos. Lo que no llega al
// mínimo queda contado en «retenidos», sin montos.
// Cotizaciones, propuestas y presupuestos de solicitudes NO se leen aquí (son privados): se agregan del lado del
// servidor con la vista de la migración, ver docs/directory/guias-de-precios.md.
import { MIN_SAMPLE, GUIDE_SERVICES, quantile } from '../lib.mjs';

const UNIT_OF = { por_hora: 'por_hora', por_consulta: 'por_consulta', por_proyecto: 'por_proyecto', por_dia: 'por_dia', paquete: 'por_proyecto' };

/** Profile rows [{id, category_id, hourly_rate, pricing}] → aggregated market observations. */
export function aggregateProfiles(rows, { observedOn, evidenceUrl, minSample = MIN_SAMPLE } = {}) {
  const groups = new Map(); // `${service}|${unit}` → Map(proId → amount)
  const add = (service, unit, pro, amount) => {
    if (!GUIDE_SERVICES.includes(service) || !(Number(amount) > 0)) return;
    const k = `${service}|${unit}`;
    if (!groups.has(k)) groups.set(k, new Map());
    const g = groups.get(k);
    if (!g.has(pro)) g.set(pro, Number(amount)); // one value per pro and unit (first tier), so no pro weighs twice
  };
  for (const r of rows) {
    const pro = r.id ?? r.slug;
    for (const tier of Array.isArray(r.pricing) ? r.pricing : []) {
      const unit = UNIT_OF[tier?.type];
      if (unit) add(r.category_id, unit, pro, tier.amount);
    }
    if (r.hourly_rate) add(r.category_id, 'por_hora', pro, r.hourly_rate);
  }
  const observations = []; const held = [];
  for (const [k, g] of groups) {
    const [service, unit] = k.split('|');
    const vals = [...g.values()];
    if (g.size < minSample) { held.push({ service, unit, contributors: g.size }); continue; }
    observations.push({
      source: 'contratacr_perfiles', kind: 'market', service, variant: '', region: 'CR', unit,
      low: Math.round(quantile(vals, 0.25)), high: Math.round(quantile(vals, 0.75)), typical: Math.round(quantile(vals, 0.5)),
      currency: 'CRC', observed_on: observedOn, valid_from: null, evidence_url: evidenceUrl,
      evidence_note: `Agregado de ${g.size} perfiles (p25–p75), sin datos individuales`, sample_size: g.size, confidence: 0.7,
    });
  }
  const priced = rows.filter((r) => r.hourly_rate || (Array.isArray(r.pricing) && r.pricing.some((t) => UNIT_OF[t?.type] && Number(t.amount) > 0))).length;
  return { profiles: rows.length, priced, observations, held };
}

/** Network step: one read of the public profile columns through PostgREST (anon key, no session). */
export async function collectOwnData({ supabaseUrl, anonKey, fetchImpl = globalThis.fetch, observedOn, log = console.log }) {
  if (!supabaseUrl || !anonKey) { log('  Perfiles: falta NEXT_PUBLIC_SUPABASE_URL/ANON_KEY, se omite'); return { profiles: 0, priced: 0, observations: [], held: [] }; }
  const url = `${supabaseUrl}/rest/v1/professionals?select=id,category_id,hourly_rate,pricing&category_id=in.(${GUIDE_SERVICES.join(',')})&limit=10000`;
  const r = await fetchImpl(url, { headers: { apikey: anonKey, authorization: `Bearer ${anonKey}` } });
  if (!r.ok) throw new Error(`Perfiles: HTTP ${r.status}`);
  const out = aggregateProfiles(await r.json(), { observedOn, evidenceUrl: 'https://contratacr.com/servicios' });
  log(`  Perfiles: ${out.profiles} perfiles, ${out.priced} con precio, ${out.observations.length} agregados publicables, ${out.held.length} retenidos (<${MIN_SAMPLE})`);
  return out;
}
