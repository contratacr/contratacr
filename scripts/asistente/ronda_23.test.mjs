// node --test scripts/asistente/ronda_23.test.mjs — résumés dictated with no punctuation, how many said after the work, validity in weeks and questions about somebody who did not show up. No model.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
process.env.NEXT_PUBLIC_DIR_ENABLED='true';
const {rutaSinModelo,charlaLocal,documentoLocal}=await import('./_charla-local.mjs');
const ruta=await rutaSinModelo(),charlas=JSON.parse(readFileSync(new URL('charlas/ronda23-2026-12-24.json',import.meta.url),'utf8'));
const {malEn}=await import('./_documento-guardado.mjs');
const log=console.log;console.log=(...a)=>/^\[(?:asistente|ai-assistant)\]/.test(String(a[0]))?undefined:log(...a);

test('40 conversations without the model',async t=>{
 assert.equal(charlas.length,40);
 for(const [i,c] of charlas.entries())await t.test(`${i+1}. ${c.a} ${c.l} ${c.t.join(' / ')}`,async()=>{
  const {salida,guardado}=c.fin?await documentoLocal(ruta,c.t,c.l):{salida:await charlaLocal(ruta,c.t,c.l)};
  const mal=(c.v??[]).filter(([n,que,x])=>new RegExp(x).test(salida[n-1])!==(que==='si')).map(([n,que,x])=>`turn ${n} ${que} ${x}`);
  assert.deepEqual([...mal,...(c.fin?malEn(c.fin,guardado):[])],[],salida.map((r,n)=>`> ${c.t[n]}\n${r.replace(/^/gm,'   ')}`).join('\n'));
 });
 assert.equal(ruta.llamadas.length,0);
});

test('what opens another thing is where an unpunctuated message is cut',async()=>{
 const {cortarCorrido,abreCorrido}=await import('../../src/lib/asistente/flujos/documentos/corrido.ts');
 const corta=t=>cortarCorrido(t).map(x=>x.trim());
 assert.deepEqual(corta('cajera en la soda del 2017 al 2019 y después mesera en el hotel'),['cajera en la soda del 2017 al 2019','y después mesera en el hotel']);
 assert.equal(corta('trabajé ahí hasta ahora y antes de la pandemia').join(' ').includes('hasta ahora'),true);
 assert.equal(corta('con mi papá trabajé como tres años en la finca').length,1);
 assert.deepEqual(abreCorrido('me llamo Ileana Castro soldadora estuve en Metalco 4 años'),{nombre:'Ileana Castro',puesto:'Soldadora',resto:'estuve en Metalco 4 años'});
 // A place that opens a message is not a person.
 assert.equal(abreCorrido('Blue Spirit Nosara from October 2021 to May 2024'),null);
});

test('how many and how long, said after',async()=>{
 const {lineasDichas,enDias}=await import('../../src/lib/asistente/flujos/documentos/lineas.ts');
 const l=t=>lineasDichas(t).lineas.map(x=>[x.cantidad,x.precio]);
 assert.deepEqual(l('paint the fence 60 thousand colones new lamp post 3 at 12 thousand each'),[[1,60000],[3,12000]]);
 assert.deepEqual(l('4 hours of weeding at 9000 colones an hour plus gas 2000'),[[4,9000],[1,2000]]);
 assert.equal(l('cleaning room 2 at $50 each').length,1);
 assert.equal(enDias('válida por dos semanas'),'válida por 14 días');
 assert.equal(enDias('garantía de dos semanas'),'garantía de dos semanas');
});

test('each job of a dictated message keeps its own place',async()=>{
 const {repartir}=await import('../../src/lib/asistente/flujos/documentos/cv-reglas.ts');
 const de=t=>{const d=repartir(t,{},{today:{date:'2026-12-24'},locale:'es'},'puesto').datos;return [(d.trabajos??[]).map(x=>[x.lugar,x.fechas]),d.habilidades??[]];};
 assert.deepEqual(de('soy chofer, trabajé 5 años en una empresa de buses en Limón y antes 2 en reparto de una panadería, tengo licencia B3'),[[['Empresa de buses en Limón','5 años'],['Reparto de una panadería','2 años']],['Licencia B3']]);
 // A time without work is no job, and the job said after it is not lost.
 assert.deepEqual(de('trabajé en Taller Mora de 2016 a 2020, después en pandemia estuve parado unos meses y desde noviembre 2020 estoy en Talleres Ruiz')[0],[['Taller Mora','2016 – 2020'],['Talleres Ruiz','11/2020 – Present']]);
 assert.deepEqual(de('trabajé en un taller del 2015 al 2019, después en una soda hasta el 2023 y ahora por mi cuenta')[0].at(-1),['Por cuenta propia','Present']);
});

test('a long story is never the headline, and the name said in the middle of it is kept',async()=>{
 const {guardado,salida}=await documentoLocal(ruta,['make a resume','well so I have been thinking about this for a while and my name is Ana Brooks and I have done a little bit of everything around here since I moved']).then(x=>x);
 assert.equal(guardado,null);assert.doesNotMatch(salida.at(-1),/"puesto":"Well/);assert.match(salida.at(-1),/"nombre":"Ana Brooks"/);
});
