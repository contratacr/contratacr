// node --test scripts/asistente/ronda_35.test.mjs — the price guides of round 35, asked in both languages without the model: any call to it fails the test.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
process.env.NEXT_PUBLIC_DIR_ENABLED='true';process.env.ASISTENTE_FLUJOS='';
const {rutaLocal}=await import('./_ruta-local.mjs');
let llamadas=0;
const ruta=await rutaLocal({ia:async()=>{llamadas++;throw new Error('no model in this test');}});
const log=console.log;console.log=(...a)=>/^\[(?:asistente|ai-assistant)\]/.test(String(a[0]))?undefined:log(...a);
const src=new URL('../../src/lib/',import.meta.url).href,{money}=await import(src+'price-guides/format.ts'),{todoEnLaGuia}=await import(src+'asistente/tools/general/ver_precios.ts');
const {guides}=JSON.parse(readFileSync(new URL('price-guides/data.json',src),'utf8'));
const guia=s=>guides.find(g=>g.service===s),trabajo=(s,id)=>guia(s).jobs.find(j=>j.id===id);
async function pregunta(text,locale){
 llamadas=0;const {replies}=await (await ruta.pedir({action:'propose',text,locale,platform:'web',context:{surface:'asistente',contexto:'publico',path:'/asistente'},history:[]})).json();
 assert.equal(llamadas,0,`${text}: asked the model`);return replies[0];
}
const PREGUNTAS=[
 ['clases_manejo','curso-manejo',['¿Cuánto cuesta un curso de manejo?'],['how much is a driving course?','how much do driving lessons cost']],
 ['contabilidad','contabilidad-empresa',['cuánto cuesta la contabilidad mensual de una empresa'],['how much is monthly accounting for a company']],
 ['contabilidad','declaraciones-mes',['cuánto cobra un contador por las declaraciones de IVA'],['how much does an accountant charge for tax returns?']],
 ['plomeria','fuga',['cuánto cuesta arreglar una fuga de agua'],['how much does it cost to fix a water leak?']],
 ['plomeria','deteccion-fuga',['cuánto cuesta la detección de una fuga oculta'],['how much is leak detection']],
 ['optometria','examen-vista',['cuánto cuesta un examen de la vista'],['how much is an eye exam']],
 ['veterinaria','consulta-vet',['cuánto cuesta una consulta veterinaria'],['how much is a vet visit']],
 ['podologia','consulta-podologia',['cuánto cuesta la consulta con un podólogo'],['how much is a podiatrist visit?']],
 ['peluqueria_canina','grooming-pequeno',['cuánto cuesta el grooming de un perro pequeño'],['how much is dog grooming']],
 ['lavado_vehiculos','lavado-completo',['cuánto cuesta lavar el carro'],['how much is a car wash']],
 ['musica','musica-mes',['cuánto cobran por clases de música'],['how much are piano lessons']],
 ['electricidad','electricista-visita',['cuánto cobra un electricista por la visita'],[]],
];
test('each guide answers in both languages without the model: its typical price, or each published price and no typical one',async()=>{
 for(const [servicio,id,es,en] of PREGUNTAS)for(const [locale,lista] of [['es',es],['en',en]])for(const q of lista){
  const j=trabajo(servicio,id),{text,href}=await pregunta(q,locale),nombre=j[locale];
  assert.ok(j,id);assert.ok(text.includes(nombre),`${q}: ${text}`);assert.match(href,/guias-de-precios/);
  if(j.level==='range')assert.ok(text.includes(money(j.typical,j.currency,locale==='en'))&&text.includes(`(${j.count} `),`${q}: ${text}`);
  else{assert.ok(text.includes(String(j.count)),`${q}: ${text}`);/* Since round 53 each published price is said, and only those: never an average nor another figure. */const dichos=[...text.split('\n').filter(x=>x.includes(j[locale])).join('\n').matchAll(/[₡$]\d[\d.,]*\d/g)].map(x=>x[0]),suyos=new Set(j.sources.flatMap(x=>[x.low,x.high]).filter(Boolean).map(n=>money(n,j.currency,locale==='en')));assert.ok(dichos.length&&dichos.every(x=>suyos.has(x)),`${q}: ${text}`);assert.doesNotMatch(text.split('\n').filter(x=>x.includes(j[locale])).join('\n'),/el típico es|the typical price is/,q);}
 }
});
test('an accountant by the month: the company price is not said as the only one',async()=>{
 assert.match((await pregunta('cuánto cobra un contador por mes','es')).text,/En la guía también hay precios de: Declaraciones de IVA y renta, sin estados financieros\./);
 assert.match((await pregunta('how much does an accountant cost','en')).text,/The guide also has prices for: VAT and income tax returns, without financial statements\./);
});
test('the model is skipped only when every word is in the guide',()=>{
 assert.ok(todoEnLaGuia('cuánto cuesta una consulta veterinaria','veterinaria'));
 for(const [q,s] of [['cuánto cuesta la castración de una perra','veterinaria'],['cuánto cuesta una consulta general','veterinaria'],['cuánto cuesta una consulta','podologia'],['cuánto cuesta una casa para mi perro','peluqueria_canina'],['cuánto cuesta una consulta veterinaria','no_existe']])assert.equal(todoEnLaGuia(q,s),false,q);
});
test('a regulated minimum is apart: the store that publishes it as such is not a market price',()=>{
 const g=guia('optometria'),fuentes=g.jobs.flatMap(j=>j.sources);
 assert.ok(!fuentes.some(s=>/opticasdelvalle/.test(s.url)));assert.equal(g.official[0].low,5200);assert.equal('validFrom' in g.official[0],false);
 assert.equal(guia('veterinaria').official[0].low,21000);
});
test('sources that share a company or a platform count once, and accounting is not mixed',()=>{
 assert.equal(guia('lavado_vehiculos').jobs.flatMap(j=>j.sources).filter(s=>/autolavadocronosplaza/.test(s.url)).length,0);
 assert.equal(trabajo('veterinaria','consulta-vet').sources.filter(s=>/wellfred/.test(s.url)).length,0);// Since round 84: its terms forbid the use of what it publishes.
 assert.ok(!guia('contabilidad').jobs.some(j=>j.id==='contabilidad-mes'));
 const jrc=id=>trabajo('contabilidad',id).sources.find(s=>/jrc\.cr/.test(s.url)).low;assert.deepEqual([jrc('declaraciones-mes'),jrc('contabilidad-empresa')],[45000,99500]);
});
