/**
 * ROUND 105 (28-Dec-2026). A paper is rewritten by the code only when it is sure: 60 conversations written before reading that code, 32 hard ones after it, and 85 more to check it.
 * A wrong change is worse than one that is missing. And sums with no model, each against its own arithmetic. No model is asked: what it «answers» is written by us.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {rutaLocal} from './_ruta-local.mjs';
Object.assign(process.env,{NEXT_PUBLIC_DIR_ENABLED:'true',DIR_ENABLED:'true',PRO_ENABLED:'true',ASISTENTE_COTIZACIONES:'on',ASISTENTE_FLUJOS:'',ASISTENTE_PRIMERO_POR_MINUTO:'1000'});
const ruta=await rutaLocal({guiada:true,ia:async()=>{throw Error('sin cupo');}});
const L='../../src/lib/asistente/',{revisar}=await import(L+'modelo-primero.ts'),{losCorregidos,conCambiosPuestos}=await import(L+'dato-corregido.ts');
const lee=f=>JSON.parse(readFileSync(new URL(`./charlas/ronda105-${f}.json`,import.meta.url),'utf8')),cifras=x=>(x.match(/\d+/g)??[]).join(' ');
const junto=x=>x.map(r=>[r.text,r.ctaLabel].filter(Boolean).join(' ')).join('\n');
const charlar=async(orden,l,ms)=>{if(orden)process.env.ASISTENTE_ORDEN='1';else delete process.env.ASISTENTE_ORDEN;const h=[],out=[];let lista=null;for(const text of ms){const r=await(await ruta.pedir({action:'propose',text,locale:l,platform:'web',context:{path:'/',authenticated:false},charla:h.slice(-12),history:h.slice(-12),...(lista?{lista}:{})})).json();lista=r.lista??lista;const t=junto(r.replies);out.push(t);h.push({role:'user',content:text},{role:'assistant',content:t});}return out;};
const AMBOS=[false,true];
const trasCharla=c=>{const ch=c.t.flatMap((x,i)=>i<c.t.length-1?[{role:'user',content:x},{role:'assistant',content:c.l==='es'?'Anotado.':'Noted.'}]:[{role:'user',content:x}]);return revisar(c.r,ch,c.l);};
const TODAS=['correcciones','dificiles','comprobacion','ultima','nueva'].flatMap(lee);
test('where nothing was put right, no figure of the paper changes',()=>{let n=0;for(const c of TODAS.filter(c=>c.igual)){n++;assert.equal(cifras(trasCharla(c).texto),cifras(c.r),`${c.id} ${c.t.join(' / ')}`);}assert.equal(n,118);});
test('what was put right goes out new, or goes back to the model: never the old one, never another',()=>{
 let bien=0,vuelve=0;const faltan=[];
 for(const c of TODAS.filter(c=>!c.igual)){const r=trasCharla(c);if(r.fallos.length){vuelve++;continue;}
  if(cifras(r.texto)===cifras(c.r)&&c.no.some(x=>r.texto.includes(x))){faltan.push(c.id);continue;}
  bien++;for(const p of c.debe)assert.ok(p.split('|').some(x=>r.texto.includes(x)),`${c.id} lacks ${p}: ${r.texto}`);for(const x of c.no)assert.ok(!r.texto.includes(x),`${c.id} still says ${x}: ${r.texto}`);}
 /* «Van a ser 4 días», of a repair of 3: a word more than what they had said. */assert.deepEqual(faltan,['v14']);assert.ok(bien>=26&&vuelve>=12,`${bien} ${vuelve}`);
});
test('a correction they took back, somebody else, an example: nothing is put right',()=>{
 for(const ms of [['recibo por 50 mil','perdón, son 60 mil','déjelo como estaba'],['recibo por 50 mil de doña Ana','mi vecino cobra mejor, 70 mil'],['el turno de Ana son 6 horas','el turno de Luis son 8 horas'],['la puerta de adelante son 60 mil','la puerta de atrás son 40 mil'],['trabajé 4 años en una soda, salgo el 15 de enero','perdón, es el 12']])assert.deepEqual(losCorregidos(ms).cs,[],`${ms}`);
 assert.deepEqual(conCambiosPuestos(['2 puertas a 45 mil','son 3 puertas','mejor como estaba']),['2 puertas a 45 mil','','']);
});
const valores=(t,l)=>[...t.matchAll(/\d[\d.,]*/g)].map(m=>{const x=m[0].replace(/[.,]+$/,'');return Number(l==='es'?/^\d{1,3}(?:\.\d{3})+(?:,\d+)?$/.test(x)?x.replace(/\./g,'').replace(',','.'):x.replace(',','.'):x.replace(/,/g,''));});
/** Its own arithmetic: only figures, + - * / and brackets. */
const aparte=e=>{assert.match(e,/^[\d.+*/()-]+$/);return Function(`return ${e}`)();};
/** «15 mil y son 3 días»: not said whether it is for each day, so it says that it did not get it. */
const SIN_CUENTA=new Set(['e10']);
test('what was put right before the last message is not written over: the model reads again, and its answer is not lost',()=>{
 for(const c of [{l:'es',t:['recibo por 80 mil','perdón, 85 mil','agregue que fue por una lavadora'],r:'Recibo\n\nRecibí la suma de ₡80.000 por una lavadora.'},{l:'en',t:['letter: I leave on July 9','sorry, July 12','sign it as Tom'],r:'Dear Sir or Madam:\n\nI leave on July 9.\n\nSincerely,\nTom'}]){const r=trasCharla(c);assert.equal(cifras(r.texto),cifras(c.r));assert.ok(r.fallos.length&&r.fallos.every(f=>f.leve),JSON.stringify(r.fallos));}
});
test('sums with no model: the right one, or a question',async()=>{
 for(const c of [...lee('cuentas'),...lee('cuentas-comprobacion')])for(const o of AMBOS){const t=(await charlar(o,c.l,c.t)).at(-1),vs=valores(t,c.l),hay=v=>vs.some(x=>Math.abs(x-v)<=(v>=1000?.51:.006));
  if(c.duda)assert.match(t,/\?/,`${c.id} ${t}`);else if(SIN_CUENTA.has(c.id))assert.doesNotMatch(t,/ = /);else for(const e of [c.calc,c.tambien].filter(Boolean))assert.ok(hay(aparte(e)),`${o} ${c.id} ${c.t.join(' / ')} = ${aparte(e)} => ${t}`);
  if(/dos monedas/.test(c.duda??''))assert.doesNotMatch(t,/ = /,c.id);}
});
test('a quote that is told: its total from the first message, and with what changes later',async()=>{
 for(const o of AMBOS)for(const [l,ms,debe] of [
  ['es',['ocupo una cotisacion para pintar una casa, mano de obra 180 mil y pintura 95 mil','no, la pintura son 85 mil, me equivoqué','deme el total'],[/275\.000/,/265\.000/,/265\.000/]],
  ['es',['hagame la cotizacion: instalar 4 abanicos a 18 mil cada uno','son para doña Marta','ah y el cliente pone los abanicos, solo es mano de obra','cuanto seria todo'],[/72\.000/,/doña Marta/,/mano de obra/,/72\.000/]],
  ['es',['cotizacion para jardineria, 3 visitas al mes de 22 mil','busco tambien quien me arregle la chapeadora','bueno siga con la cotizacion, son 4 visitas','total?'],[/66\.000/,/./,/88\.000/,/88\.000/]],
  ['en',['materials 35 thousand colones, labor 60 thousand','labor is 65 thousand sorry','how much with IVA'],[/95,000/,/100,000/,/113,000/]],
  ['en',['write a quote for mrs smith, 3 rooms painted at 90 dollars each','she wants the hallway too, 60 more','send me the final text'],[/\$270/,/\$330/,/\$330/]],
  ['es',['cotización: 2 puertas a 45 mil','son 3 puertas','mejor como estaba','total'],[/90\.000/,/135\.000/,/./,/90\.000/]],
 ]){const r=await charlar(o,l,ms);debe.forEach((re,i)=>assert.match(r[i],re,`${o} ${ms[i]}`));assert.ok(!r.some(t=>/provincia/.test(t)));}
});
test('a line taken out of the quote is not in its total',async()=>{for(const o of AMBOS){const r=await charlar(o,'en',['quote: 2 doors at $50 each and paint $30','take out the paint','total']);assert.doesNotMatch(r[2],/130/);}});
test('a quote somebody gave them, or a total with no «each», is not added up',async()=>{for(const m of ['me pasaron una cotización, mano de obra 180 mil y pintura 95 mil, está cara?','cotización de pintar 3 cuartos en 90 mil','ocupo cotización de un techo, casa 12, mano de obra 200 mil'])assert.doesNotMatch((await charlar(false,'es',[m]))[0],/Total:/,m);});
test('a shock to a person: 9-1-1, and no list of electricians',async()=>{
 for(const o of AMBOS){for(const m of ['me agarró la corriente a mi hijo','le dio corriente a mi hija con la refri','agarró un corrientazo a mi compañero'])assert.doesNotMatch((await charlar(o,'es',[m]))[0],/Electricidad en|electrodomésticos en/,m);assert.match((await charlar(o,'es',['me agarró la corriente a mi hijo']))[0],/^Llame ya al 9-1-1/);}
 /* Of a fridge that gives shocks they do look for somebody. */assert.match((await charlar(false,'es',['la refri me agarra la corriente cuando la toco']))[0],/^Antes que nada/);
});
