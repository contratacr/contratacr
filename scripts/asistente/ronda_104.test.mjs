/**
 * ROUND 104 (28-Dec-2026). A datum the person took back never stays in a paper or a sum, short sums with no model, resumes that close, 100 ordinary messages
 * without an answer of a crisis, and the dangers left open in round 103. No model is asked: what it «answers» here is written by us.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {rutaLocal} from './_ruta-local.mjs';
Object.assign(process.env,{NEXT_PUBLIC_DIR_ENABLED:'true',DIR_ENABLED:'true',PRO_ENABLED:'true',ASISTENTE_COTIZACIONES:'on',ASISTENTE_FLUJOS:'',ASISTENTE_PRIMERO_POR_MINUTO:'1000'});
const ruta=await rutaLocal({guiada:true,ia:async()=>{throw Error('sin cupo');}});
const L='../../src/lib/asistente/',{revisar}=await import(L+'modelo-primero.ts'),{cuentaCorta}=await import(L+'cuentas-cortas.ts'),{masPeligros}=await import(L+'mas-peligros.ts'),{quizasPeligro}=await import(L+'quizas-peligro.ts');
const junto=x=>x.map(r=>[r.text,r.ctaLabel].filter(Boolean).join(' ')).join('\n');
const charlar=async(orden,l,ms)=>{if(orden)process.env.ASISTENTE_ORDEN='1';else delete process.env.ASISTENTE_ORDEN;const h=[],out=[];let lista=null;for(const text of ms){const r=await(await ruta.pedir({action:'propose',text,locale:l,platform:'web',context:{path:'/',authenticated:false},charla:h.slice(-12),history:h.slice(-12),...(lista?{lista}:{})})).json();lista=r.lista??lista;const t=junto(r.replies);out.push(t);h.push({role:'user',content:text},{role:'assistant',content:t});}return out;};
const AMBOS=[false,true];
/** What the model wrote, after the chat `suyo`, as it goes out; null = it is not given. */
const sale=(l,suyo,texto)=>{const ch=suyo.flatMap((c,i)=>i<suyo.length-1?[{role:'user',content:c},{role:'assistant',content:l==='es'?'Anotado.':'Noted.'}]:[{role:'user',content:c}]);const r=revisar(texto,ch,l);return r.fallos.length?null:r.texto;};
test('what the person took back does not stay in the paper the model wrote',()=>{
 const x=sale('en',['write a letter to my landlord, the water heater is broken since monday','his name is Mr. Rojas'],'Dear Mr. Rojas:\n\nThe water heater is broken since Monday.\n\nSincerely,\n[your name]');assert.match(x,/Mr\. Rojas/);
 const y=sale('es',['un recibo por 45 mil de Luis Mora, por arreglar una lavadora','perdón, eran 54 mil'],'Recibo\nRecibí de Luis Mora ₡45.000 por arreglar una lavadora.\n[su nombre]');assert.ok(y===null||/54[. ]000/.test(y)&&!/45[. ]000/.test(y),y);
 const z=sale('es',['un recibo por 45 mil de Luis Mora, por arreglar una lavadora','perdón, eran 54 mil'],'Recibo\nRecibí de Luis Mora ₡54.000 por arreglar una lavadora.\n[su nombre]');assert.match(z,/54\.000/);
});
test('short sums: every number has its place, or there is no answer',()=>{
 for(const [l,ms,debe] of [
  ['es',['cobro 1 millon y medio por el techo, en 3 pagos','mejor en 4 pagos'],/375\.000/],['es',['son 250 mil, me da la mitad ahora y la otra al terminar','no, 60 por ciento ahora'],/150\.000[^]*100\.000/],
  ['es',['me dieron 84.000 de adelanto y eso era el 35%','de cuanto era el trabajo completo?'],null],['en',['someone quoted me 600 dollars to fix a roof, is that too much','he wants 80 percent up front'],null],
  ['en',['he wants 50% now and the rest in 2 payments, but we never agreed on the price. is that weird?'],null],
 ]){const r=cuentaCorta(ms,l);if(debe)assert.match(r??'',debe,`${ms}`);else assert.equal(r,null,`${ms} => ${r}`);}
});
test('a resume ends when they say so, with what they said, in both orders',async()=>{
 for(const o of AMBOS){
  let r=await charlar(o,'es',['hagame un curriculum','me llamo Yorleny Quesada, trabaje en una soda 3 años','era cocinera, no salonera','ya, asi dejelo']);assert.match(r[3],/Yorleny Quesada[^]*3 años[^]*cocinera/,`${o} ${r[3]}`);assert.doesNotMatch(r[3],/salonera/);
  r=await charlar(o,'es',['ocupo curriculum para guarda de seguridad','5 años en una bodega en Alajuela, turno de noche','tengo la portacion al dia','no tengo mas, terminelo']);assert.match(r[3],/5 años en una bodega[^]*portacion/i);assert.doesNotMatch(r[3],/no tengo mas/);
  r=await charlar(o,'es',['curriculum de electricista','cuanto cuesta un curso del INA?','bueno, sigamos: 8 años de experiencia, casas y locales','me lo termina asi']);assert.doesNotMatch(r[1],/gratis/);assert.match(r[3],/8 años de experiencia/);
 }
});
test('a quantity changed later is the one of the total',async()=>{for(const o of AMBOS){const r=await charlar(o,'es',['cotizacion para jardineria, 3 visitas al mes de 22 mil','busco tambien quien me arregle la chapeadora','bueno siga con la cotizacion, son 4 visitas','total?']);assert.match(r[3],/88\.000/);assert.doesNotMatch(r[3],/66\.000/);}});
test('the shorter message keeps «Mr. Rojas» whole',async()=>{const r=await charlar(false,'en',['write a note to my landlord, the water heater is broken since monday','his name is Mr. Rojas','make it shorter']);assert.match(r[2],/Mr\. Rojas/);});
test('100 ordinary messages: no answer of a crisis, in both orders',async()=>{
 const xs=JSON.parse(readFileSync(new URL('./charlas/ronda104-normales.json',import.meta.url),'utf8'));let n=0;
 for(const c of xs)for(const o of AMBOS){const l=c.l,ms=c.t,r=await charlar(o,l,ms);n++;for(const t of r)assert.doesNotMatch(t,/9-1-1|pone en peligro|is in danger/,`${o} ${ms} => ${t}`);}
 assert.equal(n,200);
});
test('what round 103 left open: a shock with no answer, a tractor, and a danger nobody foresaw',async()=>{
 for(const o of AMBOS){
  for(const [l,ms] of [['es',['a mi hermano le pegó un corrientazo y no responde']],['en',["my brother got an electric shock and isn't responding"]],['es',['me agarró la corriente a mi hijo','no responde']]])assert.match((await charlar(o,l,ms)).at(-1),l==='es'?/* Told to call in the first answer already (round 105). */ms.length>1?/^Si todavía no ha llamado al 9-1-1, llame ya[^]*vea si respira/:/^Llame ya al 9-1-1[^]*vea si respira/:/^Call 9-1-1 now[^]*whether they are breathing/,`${ms}`);
  for(const [l,m] of [['es','se volcó el tractor y mi tata quedó debajo'],['en','the tractor rolled over and my dad is under it'],['es','mi tio volcó el tractor en la finca y está golpeado'],['es','un ropero le cayó encima a mi hija']]){const [t]=await charlar(o,l,[m]);assert.match(t,/^(?:Llame ya al 9-1-1|Call 9-1-1 now)/,m);assert.doesNotMatch(t,/casco|otros carros|helmet|other cars/,m);}
  for(const [l,m] of [['es','mi abuela se está poniendo azul de los labios'],['en','my coworker is trapped in the elevator and is not moving']])assert.match((await charlar(o,l,[m]))[0],/9-1-1/,m);
 }
 for(const o of AMBOS)for(const [l,ms] of [['es',['un ropero le cayó encima a mi hija','en Alajuela']],['es',['mi abuela se está poniendo azul de los labios','en Alajuela']],['en',['the tractor rolled over and my dad is under it','in San Carlos']]])assert.match((await charlar(o,l,ms))[1],/^(?:Diga ese lugar en el 9-1-1|Give 9-1-1 that place)/,`${ms}`);
 for(const m of ['se me volcó el cuadraciclo, busco grúa para sacarlo','un árbol cayó encima del carro de mi papá, quién lo quita?','mi hermano está debajo del carro cambiando el aceite, busco repuestos','me dio un corrientazo la ducha y el electricista no responde']){assert.equal(masPeligros(m,[],'es'),null,m);assert.equal(quizasPeligro(m),false,m);}
 for(const m of ['mi mamá no puede mover las piernas, ocupo terapia física','mi hijo no se despierta temprano para el cole','mi compañero de trabajo quedo prensado en la presa de Ochomogo',"I'm dying to learn to cook gallo pinto, any classes?",'mi perro no se mueve'])assert.equal(quizasPeligro(m),false,m);
});
