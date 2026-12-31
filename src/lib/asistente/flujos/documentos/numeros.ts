import { conRojos } from "@/lib/quote-ai";
import { plano } from "./_comun";
import { unaVezLeido } from "@/lib/asistente/una-vez";

/** EVERY NUMBER A MESSAGE SAYS, in digits or words, in Spanish or English («quince mil quinientos», «15 mil 500», «dos horas y media»). Pure. */
export type NumeroDicho = { /** The reading, and the other possible ones. */ valores: number[]; /** It is an amount of money. */ monto: boolean; index: number; end: number };
const SUELTOS: Record<string, number> = {
  un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12, trece: 13, catorce: 14, quince: 15, dieciseis: 16, diecisiete: 17, dieciocho: 18, diecinueve: 19,
  veinte: 20, veintiun: 21, veintiuno: 21, veintiuna: 21, veintidos: 22, veintitres: 23, veinticuatro: 24, veinticinco: 25, veintiseis: 26, veintisiete: 27, veintiocho: 28, veintinueve: 29, treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60, setenta: 70, ochenta: 80, noventa: 90,
  cien: 100, ciento: 100, doscientos: 200, doscientas: 200, trescientos: 300, trescientas: 300, cuatrocientos: 400, cuatrocientas: 400, quinientos: 500, quinientas: 500, seiscientos: 600, seiscientas: 600, setecientos: 700, setecientas: 700, ochocientos: 800, ochocientas: 800, novecientos: 900, novecientas: 900,
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};
const MILES = /^(?:mil|thousand|k)$/, MILLON = /^(?:millon|millones|million)$/;
const cifra = (s: string): number => {
  const x = s.replace(/[.,]+$/, "");
  // «$1,200.50».
  if (/^\d{1,3}(?:,\d{3})+\.\d{1,2}$/.test(x)) return Number(x.replace(/,/g, ""));
  return Number(/^\d{1,3}(?:[.,]\d{3})+$/.test(x) ? x.replace(/[.,]/g, "") : x.replace(/,/g, "."));
};
/** The messages of a chat are read by many rules, and again with every new one: each text is worked out once. A copy of the list, that may be sorted. */
export const numerosDichos = (texto: string): NumeroDicho[] => yaDichos(texto).slice();
const yaDichos = unaVezLeido(leerNumeros, 200);
function leerNumeros(texto: string): NumeroDicho[] {
  // Same length as the text: the positions are those of the message.
  const t = conRojos(texto).replace(/(?![a-z](?!\p{M}))\p{L}\p{M}*/gu, (x) => { const y = plano(x); return y.length === x.length ? y : x.toLowerCase(); }).replace(/\u00a0/g, " ").replace(/(\d) (?=\d{3}(?!\d))/g, "$1.");
  const piezas = [...t.matchAll(/\d[\d.,]*|[a-z]+|₡|[^\sa-z\d]/g)].map((m) => ({ s: m[0], i: m.index!, f: m.index! + m[0].length })), out: NumeroDicho[] = [];
  for (let i = 0; i < piezas.length;) {
    // Most words begin no number.
    const primera = piezas[i].s;
    if (!(primera in SUELTOS) && primera !== "hundred" && !MILES.test(primera) && !/^\d/.test(primera)) { i++; continue; }
    let j = i, total = 0, grupo = 0, hay = false, digitos = 0, escala = 1, mil = false, medio = false;
    const inicio = i;
    for (; j < piezas.length; j++) {
      const p = piezas[j].s, esCifra = /^\d/.test(p);
      if (esCifra) {
        if (digitos && !mil || grupo) break;
        const n = cifra(p); if (!Number.isFinite(n)) break;
        if (mil && (n >= 1000 || !/^\d{3}$/.test(p))) break;
        grupo = n; hay = true; digitos++;
      } else if (p in SUELTOS) { const n = SUELTOS[p]; if (digitos && !mil || grupo && (grupo % (n < 10 ? 10 : n < 100 ? 100 : 1000) || n >= 100)) break; grupo += n; hay = true; }
      // «A hundred and twenty», «a thousand».
      else if (p === "hundred" && (hay || piezas[j - 1]?.s === "a")) { grupo = (grupo || 1) * 100; hay = true; }
      else if (MILES.test(p) && (hay || p === "mil" || p === "thousand" && piezas[j - 1]?.s === "a") && escala >= 1 && !(mil && escala === 1000)) { total += (grupo || 1) * 1000; grupo = 0; hay = true; mil = true; escala = 1000; }
      else if (MILLON.test(p) && hay) { total = (total + (grupo || 1)) * 1_000_000; grupo = 0; mil = true; escala = 1_000_000; }
      else if (/^(?:y|and)$/.test(p) && hay && j + 1 < piezas.length) {
        const s = piezas[j + 1].s;
        // «Two and a half», «2 y medio millones».
        const un = s === "a" && piezas[j + 2]?.s === "half" ? 1 : 0;
        if (un || /^(?:medio|media|half)$/.test(s)) { medio = true; j += 2 + un; if (!mil && MILLON.test(piezas[j]?.s ?? "")) { total = (grupo + 0.5) * 1_000_000; grupo = 0; mil = true; medio = false; j++; } break; }
        if (!digitos && s in SUELTOS && SUELTOS[s] < 10 && grupo >= 20 && grupo % 10 === 0) continue;
        // «One hundred and fifty»: in English «and» goes after the hundreds.
        if (piezas[j - 1]?.s === "hundred" && s in SUELTOS && SUELTOS[s] < 100) continue;
        break;
      } else break;
    }
    if (!hay) { i = inicio + 1; continue; }
    const colon = piezas[inicio - 1]?.s === "₡", despues = piezas[j]?.s ?? "", colones = /^(?:colones|colon|cols|crc)$/.test(despues), base = total + grupo + (medio ? 0.5 * (mil ? escala : 1) : 0);
    // «15 mil 500»: 15 500, or fifteen thousand and then five hundred.
    // «Dos horas y media».
    const media = !medio && !mil && /^\s*[a-z]+\s+(?:y|and)\s+(?:media|medio|a half)\b/.test(t.slice(piezas[Math.max(inicio, j - 1)].f));
    out.push({ valores: [...new Set([base, ...(media ? [base + 0.5] : []), ...(mil && grupo ? [total, grupo] : [])])], monto: mil || colon || colones || base >= 1000, index: piezas[inicio].i, end: piezas[Math.max(inicio, j - 1)].f });
    i = Math.max(j, inicio + 1);
  }
  for (const m of t.matchAll(/\bmedio millon\b|\bhalf a million\b/g)) out.push({ valores: [500000], monto: true, index: m.index!, end: m.index! + m[0].length });
  // «Cobro millón y medio», with no «un».
  for (const m of t.matchAll(/(?<![\d.,] ?|\b(?:un|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|veinte|cien) )\bmillon y medio\b/g)) out.push({ valores: [1500000], monto: true, index: m.index!, end: m.index! + m[0].length });
  return out.sort((a, b) => a.index - b.index);
}
