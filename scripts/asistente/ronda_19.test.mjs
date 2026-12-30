// node --test scripts/asistente/ronda_19.test.mjs — prices: what the published guides support, and nothing else (no model).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
process.env.NEXT_PUBLIC_DIR_ENABLED='true';
const {rutaSinModelo,charlaLocal}=await import('./_charla-local.mjs');
const ruta=await rutaSinModelo(),charlas=JSON.parse(readFileSync(new URL('charlas/ronda19-2026-12-24.json',import.meta.url),'utf8'));
const log=console.log;console.log=(...a)=>/^\[(?:asistente|ai-assistant)\]/.test(String(a[0]))?undefined:log(...a);

test('20 price questions in Spanish and English',async t=>{
 assert.equal(charlas.length,20);assert.equal(charlas.filter(c=>c.l==='es').length,10);
 for(const [i,c] of charlas.entries())await t.test(`${i+1}. ${c.l} ${c.t.join(' / ')}`,async()=>{
  const r=await charlaLocal(ruta,c.t,c.l),mal=c.v.filter(([n,que,x])=>new RegExp(x,'i').test(r[n-1])!==(que==='si'));
  assert.deepEqual(mal,[],mal.map(([n])=>`${n}. ${c.t[n-1]}\n${r[n-1]}`).join('\n---\n'));
 });
 assert.equal(ruta.llamadas.length,0);
});

const uno=async(t,l='es')=>(await charlaLocal(ruta,[t],l)).at(-1);
test('another model or another job is not answered with the price of one that the guide has',async()=>{
 // Round 77: one of the two shops of the phone guide asked not to be used, so that guide is not published. A guide that is published holds the rule too.
 for(const t of ['cuánto cuesta cambiar la pantalla de un iphone 12','cuánto cuesta cambiar la pantalla de un samsung','cuánto cuesta cambiar la pantalla de un iphone 13','cuánto cuesta cambiar la batería de una laptop']){const r=await uno(t);assert.match(r,/[Nn]o tengo un precio publicado/,t);assert.doesNotMatch(r,/Encontré/,t);assert.doesNotMatch(r,/₡/,t);}
});
test('a legal minimum is never said as what the market charges',async()=>{
 const {default:resumen}=await import('../../src/lib/price-guides/summary.json',{with:{type:'json'}});
 for(const [s,g] of Object.entries(resumen))assert.deepEqual(Object.keys(g).sort(),['others','ranges','updated'],s);
 for(const t of ['cuánto cobra una empleada doméstica','cuánto cobra un notario'])assert.doesNotMatch(await uno(t),/90[.]750|268[.]731|181[.]500|mínimo/i,t);
 // The one case where it is said: the estimate of the lawyer starts below the minimum, so only the minimum is shown, named as such.
 const abogado=await uno('cuánto cobra un abogado');assert.match(abogado,/mínimo oficial ₡90\.750 por hora/);assert.doesNotMatch(abogado,/50\.000|150\.000|estimado/);
});
test('the words added for these prices keep their neighbours',async()=>{
 assert.match(await uno('enfermera en Heredia'),/Enfermería en Heredia/);assert.match(await uno('topógrafo en Heredia'),/Topografía en Heredia/);
 assert.doesNotMatch(await uno('busco trabajo de enfermera'),/^Enfermería/);
 assert.match(await uno('limpiar el canal del techo en Heredia'),/Techos/);
 assert.doesNotMatch(await uno('cuánto cuesta un tatuaje'),/₡/);assert.doesNotMatch(await uno('cuánto cuesta adiestrar un perro'),/Hotel|Grooming/);
});
