// Fuente oficial: lista de salarios mínimos por ocupación del MTSS (un PDF por año, decreto del Consejo Nacional de
// Salarios). Son PISOS LEGALES de un trabajador asalariado, no precios de mercado de un servicio: se guardan con
// kind = 'official_floor' y la guía los muestra como «Referencia oficial», nunca dentro del rango típico.
// Una sola petición por año consultado (el PDF), con un nombre de lector genérico. El sitio excluye a los lectores de IA: no lo corre un agente.
import { parseColones } from '../lib.mjs';

export const MTSS_URL = (year) => `https://www.mtss.go.cr/temas-laborales/salarios/lista_salarios_minimos_${year}.pdf`;

/** Occupation as printed in the list → guide service(s). Only trades that map cleanly onto a catalogue category. */
export const OCCUPATIONS = [
  { label: 'Electricista', services: ['electricidad'] },
  { label: 'Fontanero', services: ['plomeria'] },
  { label: 'Trabajo doméstico', services: ['limpieza'] },
  { label: 'Pintor de brocha gorda', services: ['pintura'] },
  { label: 'Mecánico general', services: ['mecanica'] },
  { label: 'Jardinero', services: ['jardineria'] },
  { label: 'Técnico en aire acondicionado', services: ['aire_acondicionado'] },
  { label: 'Albañil', services: ['construccion', 'remodelacion'] },
  { label: 'Maestro de obras', services: ['construccion', 'remodelacion'] },
  { label: 'Cerrajero', services: ['cerrajeria'] },
  { label: 'Mantenimiento correctivo de cómputo', services: ['reparacion_computadoras'] },
];

const DAILY = new Set(['TONC', 'TOSC', 'TOC', 'TOE', 'TES']);
const CODE = /^(TONC|TOSC|TOC|TOE|TES|TONCG|TOSCG|TOCG|TOEG|TMED|DES)$/;
const norm = (s) => s.normalize('NFC').replace(/\s+/g, ' ').trim();

/** Reads the PDF bytes into positioned text items [{page,x,y,str}] with pdfjs (already a dependency of the app). */
export async function pdfItems(bytes) {
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const doc = await getDocument({ data: new Uint8Array(bytes), verbosity: 0 }).promise;
  const out = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const c = await (await doc.getPage(p)).getTextContent();
    for (const it of c.items) if (it.str?.trim()) out.push({ page: p, x: Math.round(it.transform[4]), y: Math.round(it.transform[5]), str: it.str });
  }
  return out;
}

/** Nearest item right of `it` in the same column band and row (dy tolerance grows only if nothing on the exact row). */
function besideOf(items, it, test, dxMin, dxMax) {
  for (const tol of [2, 6]) {
    const c = items.filter((o) => o.page === it.page && o.x - it.x > dxMin && o.x - it.x < dxMax && Math.abs(o.y - it.y) <= tol && test(o.str));
    if (c.length) return c.sort((a, b) => Math.abs(a.y - it.y) - Math.abs(b.y - it.y))[0];
  }
  return null;
}

/** Scale code → amount, taken as the most frequent amount printed beside each code (cross-check for odd rows). */
export function scaleTable(items) {
  const votes = {};
  for (const it of items) {
    if (!CODE.test(norm(it.str))) continue;
    const amt = besideOf(items, it, (s) => s.includes('¢'), 20, 90);
    const v = amt && parseColones(amt.str);
    if (!v) continue;
    const k = norm(it.str); votes[k] ??= {}; votes[k][v] = (votes[k][v] ?? 0) + 1;
  }
  return Object.fromEntries(Object.entries(votes).map(([k, m]) => [k, Number(Object.entries(m).sort((a, b) => b[1] - a[1])[0][0])]));
}

/** Decree number and «Rige» date from the header block. */
export function decreeInfo(items) {
  const text = items.map((i) => i.str).join(' ').replace(/\s+/g, ' ');
  const dec = text.match(/Según Decreto N\s*°\s*(\d{4,6})\s*-\s*MTSS/i);
  const rige = text.match(/Rige (\d{1,2}) de (\w+) del (\d{4})/i);
  const MES = { enero: 1, febrero: 2, marzo: 3, abril: 4, mayo: 5, junio: 6, julio: 7, agosto: 8, septiembre: 9, setiembre: 9, octubre: 10, noviembre: 11, diciembre: 12 };
  const validFrom = rige && MES[rige[2].toLowerCase()] ? `${rige[3]}-${String(MES[rige[2].toLowerCase()]).padStart(2, '0')}-${rige[1].padStart(2, '0')}` : null;
  return { decree: dec ? `${dec[1]}-MTSS` : null, validFrom };
}

/**
 * Items of one list → observations. Every amount must match the scale table of its code (else the row is skipped and
 * reported), so a layout shift can never silently attach the neighbour's wage.
 */
export function parseMtssItems(items, { year, url, observedOn }) {
  const scale = scaleTable(items);
  const { decree, validFrom } = decreeInfo(items);
  const observations = []; const skipped = [];
  for (const occ of OCCUPATIONS) {
    const hit = items.find((i) => norm(i.str).replace(/\s*\*$/, '').startsWith(occ.label));
    if (!hit) { skipped.push({ label: occ.label, why: 'no aparece en la lista' }); continue; }
    const codeIt = besideOf(items, hit, (s) => CODE.test(norm(s)), 100, 175);
    const amtIt = besideOf(items, hit, (s) => s.includes('¢'), 170, 240);
    const code = codeIt ? norm(codeIt.str) : null;
    const printed = amtIt ? parseColones(amtIt.str) : null;
    let amount; let unit;
    if (code) {
      amount = scale[code];
      if (printed != null && printed !== amount) { skipped.push({ label: occ.label, why: `monto ${printed} no coincide con ${code}=${amount}` }); continue; }
      unit = DAILY.has(code) ? 'por_dia' : 'por_mes';
    } else if (printed != null && /\*/.test(hit.str)) {
      amount = printed; unit = 'por_mes'; // «Trabajo doméstico *»: monthly, no scale code
    } else { skipped.push({ label: occ.label, why: 'sin código ni monto' }); continue; }
    if (!amount) { skipped.push({ label: occ.label, why: 'monto vacío' }); continue; }
    for (const service of occ.services) {
      observations.push({
        source: 'mtss_salarios_minimos', kind: 'official_floor', service, variant: occ.label, region: 'CR', unit,
        low: amount, high: null, currency: 'CRC', observed_on: observedOn, valid_from: validFrom,
        evidence_url: url, evidence_note: `${occ.label} (${code ?? 'mensual'}), Decreto ${decree ?? '?'}, lista ${year}, pág. ${hit.page}`,
        sample_size: null, confidence: 0.95,
      });
    }
  }
  return { decree, validFrom, scale, observations, skipped };
}

/** Network step: one GET per candidate year (next year first in December, when the new list may already be out). */
export async function collectMtss({ client, now = new Date(), log = console.log, observedOn }) {
  const y = Number(observedOn.slice(0, 4));
  const years = Number(observedOn.slice(5, 7)) === 12 ? [y + 1, y] : [y];
  for (const year of years) {
    const url = MTSS_URL(year);
    const r = await client.request(url, { accept: 'application/pdf' });
    if (!r.ok || !r.isPdf) { log(`  MTSS ${year}: HTTP ${r.status}${r.isPdf ? '' : ' (no es PDF)'}, se prueba el año anterior`); continue; }
    const items = await pdfItems(r.bytes);
    const out = parseMtssItems(items, { year, url, observedOn });
    log(`  MTSS ${year}: Decreto ${out.decree}, rige ${out.validFrom}, ${out.observations.length} observaciones, ${out.skipped.length} omitidas`);
    return { year, url, ...out };
  }
  return { year: null, observations: [], skipped: [{ why: 'ninguna lista disponible' }] };
}
