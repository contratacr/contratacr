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
 ['podologia','consulta-podologia',['cuánto cuesta la consulta con un podólogo'],['how much is a podiatrist visit?']],
 ['peluqueria_canina','grooming-pequeno',['cuánto cuesta el grooming de un perro pequeño'],['how much is dog grooming']],
 ['lavado_vehiculos','lavado-completo',['cuánto cuesta lavar el carro'],['how much is a car wash']],
 ['musica','musica-mes',['cuánto cobran por clases de música'],['how much are piano lessons']],
 ['electricidad','electricista-hora',['cuánto cobra un electricista por hora'],[]],
];
const {roundPrice}=await import('../directory/service-prices/guide-rules.mjs');
test('each guide answers in both languages without the model: its typical price, or one estimate and no typical one',async()=>{
 for(const [servicio,id,es,en] of PREGUNTAS)for(const [locale,lista] of [['es',es],['en',en]])for(const q of lista){
  const j=trabajo(servicio,id),{text,href}=await pregunta(q,locale),nombre=j[locale];
  assert.ok(j,id);assert.ok(text.includes(nombre),`${q}: ${text}`);assert.match(href,/guias-de-precios/);
  if(j.level==='range')assert.ok(text.includes(money(j.typical,j.currency,locale==='en'))&&text.includes(`(${j.count} `),`${q}: ${text}`);
  else{assert.ok(text.includes(String(j.count)),`${q}: ${text}`);/* One estimate, from the lowest to the highest published price with VAT (owner 2026-12-28): never an average nor another figure. */const dichos=[...text.split('\n').filter(x=>x.includes(j[locale])).join('\n').matchAll(/[₡$]\d[\d.,]*\d/g)].map(x=>x[0]),iva=(n,x)=>x.tax==='mas_iva'?n*1.13:n,suyos=new Set([Math.min(...j.sources.map(x=>iva(x.low,x))),Math.max(...j.sources.map(x=>iva(x.high??x.low,x)))].map(n=>money(roundPrice(n,j.currency),j.currency,locale==='en')));assert.ok(dichos.length&&dichos.every(x=>suyos.has(x)),`${q}: ${text}`);assert.doesNotMatch(text.split('\n').filter(x=>x.includes(j[locale])).join('\n'),/el típico es|the typical price is/,q);}
 }
});
test('an accountant by the month: the company price is not said as the only one',async()=>{
 assert.match((await pregunta('cuánto cobra un contador por mes','es')).text,/Declaraciones de IVA y renta, sin estados financieros: .*2 precios publicados/);
 assert.match((await pregunta('how much does an accountant cost','en')).text,/VAT and income tax returns, without financial statements: .*2 published prices/);
});
test('the model is skipped only when every word is in the guide',()=>{
 assert.ok(todoEnLaGuia('cuánto cuesta una consulta con un podólogo','podologia'));
 for(const [q,s] of [['cuánto cuesta una plantilla para un podólogo','podologia'],['cuánto cuesta una consulta','podologia'],['cuánto cuesta una casa para mi perro','peluqueria_canina'],['cuánto cuesta una consulta veterinaria','no_existe']])assert.equal(todoEnLaGuia(q,s),false,q);
});
test('a regulated minimum is apart: the store that publishes it as such is not a market price',()=>{
 const g=guia('optometria'),fuentes=g.jobs.flatMap(j=>j.sources);
 // Since round 87 the figure of the eye exam is not shown: the paper that published it does not allow it. The one of the lawyers stays apart.
 assert.ok(!fuentes.some(s=>/opticasdelvalle/.test(s.url)));assert.equal(g.official.length,0);
 assert.equal(guia('legal').official[0].low,90750);assert.ok(!guia('legal').jobs.flatMap(j=>j.sources).some(s=>s.low===90750));
});
test('sources that share a company or a platform count once, and accounting is not mixed',()=>{
 assert.equal(guia('lavado_vehiculos').jobs.flatMap(j=>j.sources).filter(s=>/autolavadocronosplaza/.test(s.url)).length,0);
 assert.ok(!guia('contabilidad').jobs.some(j=>j.id==='contabilidad-mes'));
});
