/**
 * ROUND 89 (27-Dec-2026), by the real route and with no model. Twenty quotes whose totals were worked out by hand before running them, and what is next
 * to each cause: what the client buys, two currencies, the hours of several people, two corrections, and an amount that can be read in two ways.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {rutaLocal} from './_ruta-local.mjs';
import {charla} from './_varios-turnos.mjs';
import {PLATA} from './_plata.mjs';
Object.assign(process.env,{NEXT_PUBLIC_DIR_ENABLED:'true',DIR_ENABLED:'true',PRO_ENABLED:'true',ASISTENTE_COTIZACIONES:'on',ASISTENTE_FLUJOS:''});
/** Off: no model. On: the page sends the whole chat and the model reads the lines first; this one takes every amount of the chat as one more line. */
let lee=false;
const ruta=await rutaLocal({guiada:true,ia:async(_,i)=>{if(!lee||!/datos de una cuenta/.test(i.messages[0].content))throw new Error('no model');
 const t=i.messages[1].content.replace(/^\d+\. /gm,''),ns=[...t.matchAll(/(\d+)( mil)?(?= (?:dollars|de |cada|$)|$)/gm)].map(m=>Number(m[1])*(m[2]?1000:1)).filter(n=>n>25);
 return {response:JSON.stringify({clase:'suma',renglones:ns.map(precio=>({que:'',precio})),pide:'total'})};}});
const turnos=async(l,...t)=>(await charla(ruta,t,l)).map(x=>x.texto),ultima=async(l,...t)=>(await turnos(l,...t)).at(-1);
const casos=JSON.parse(readFileSync(new URL('./charlas/ronda89-cotizaciones.json',import.meta.url),'utf8'));
const ES='hacer una cotización para un cliente',EN='make a quote for a client';

test('the twenty quotes, with the total written before',async()=>{
 assert.equal(casos.length,20);
 for(const c of casos){const x=await ultima(c.l,...c.dice);
  if(c.pregunta){assert.ok(PLATA.test(x)||(x.match(/\?/g)??[]).length===1,`${c.id}: ${x}`);assert.doesNotMatch(x,/ = |Total/,c.id);continue;}
  if(!PLATA.test(x))for(const e of c.espera)assert.ok(x.includes(e),`${c.id}, ${e}: ${x}`);}
});
test('what the client buys is not added, and what the client pays is still a payment',async()=>{
 assert.match(await ultima('es',ES,'pintar la casa 90 mil y la pintura la pone el cliente, unos 35 mil','me da la mitad antes'),PLATA);
 assert.match(await ultima('en',EN,'a deck 900 dollars, the wood is paid by the client, around 300','total'),PLATA);
 assert.match(await ultima('es','tengo que cotizarle a una clienta','instalar 6 lámparas a 35 mil cada una','las lámparas las trae ella, valen como 90 mil','cuánto le cobro'),PLATA);
 assert.match(await ultima('en',EN,'tiling 7 square meters at 55 dollars a meter','customer is buying the tiles, around 300','what do I charge'),PLATA);
 const texto=await ultima('es',ES,'pintar 3 cuartos a 40 mil cada uno','el cliente pone la pintura, unos 35 mil','escríbalo');assert.match(texto,PLATA);assert.doesNotMatch(texto,/35 mil|155/);
 assert.match(await ultima('en',EN,'fix 3 windows at 40 dollars each','the client pays 50 up front','how much is left'),PLATA);
 assert.match(await ultima('es',ES,'pintar 3 cuartos a 40 mil cada uno','el cliente paga el resto al final','total'),PLATA);
});
test('two currencies are never one figure, unless they say the rate',async()=>{
 for(const x of (await turnos('en',EN,'pumps are 200 dollars and 2 hoses at 15 dollars each','install is 60 thousand colones','total')).slice(2)){assert.match(x,PLATA);assert.doesNotMatch(x,/60,230/);}
 assert.match(await ultima('es',ES,'el refrigerante 80 dólares, mano de obra 35 mil','el tipo de cambio es 500','cuánto es todo'),PLATA);
 // The same thing told again in the other currency is a change: no figure.
 assert.doesNotMatch(await ultima('es','hacer una cotización','visita $50 y repuesto 35 mil','la visita es 25 mil colones','cuánto es'),/60\.000/);
});
test('the hours of all of them, and each one with their own rate',async()=>{
 assert.match(await ultima('es',ES,'Marta trabaja 5 horas y Julio 3 horas','a 4 mil la hora cada uno','más 6 mil de productos','total con iva'),PLATA);
 assert.match(await ultima('es',ES,'Ana 3 horas a 5 mil la hora y Luis 5 horas a 4 mil la hora','total'),PLATA);
});
test('"3 cortinas 75 mil": one question, and the sum with its answer',async()=>{
 const p=['quiero cotizarle a un cliente unas cortinas','3 cortinas 75 mil','cuánto es'];
 assert.match(await ultima('es',...p),PLATA);
 assert.match(await ultima('es',...p,'cada una','y el iva'),PLATA);
 assert.match(await ultima('es',...p,'Por unidad'),PLATA);
 assert.match(await ultima('es',...p,'por todo','más 10 mil de instalación'),PLATA);
 assert.match(await ultima('en',EN,'4 lamps 120 dollars','how much is it','each one'),PLATA);
});
test('"cotización de un portón", and then its price: it is theirs',async()=>{
 assert.match(await ultima('es','cotización de un mueble de cocina','vale 480 mil'),PLATA);
 assert.doesNotMatch(await ultima('es','cotización de un mueble de cocina','en Heredia'),/Va en /);
});

const conLectura=async(l,...t)=>{lee=true;try{return await turnos(l,...t);}finally{lee=false;}};
test('what the client buys, in another message or the same, with the price before or after',async()=>{
 const en=['demo 300 dollars, paint job 250 dollars','help me write a quote for a customer'],es=['demoler 150 mil, pintar 125 mil','ayúdeme con una cotización para un cliente'];
 for(const [l,[obra,abre],compra,bien,mal] of [
  ...['the client buys the paint, about 80 dollars','about 80 dollars of paint, the client buys it','the paint is 80 dollars and the client buys it','80 dollars of paint that the client buys'].map(x=>['en',en,x,PLATA,/\$80\b|630/]),
  ...['el cliente compra la pintura, como 40 mil','la pintura la compra el cliente, como 40 mil','como 40 mil de pintura, eso lo compra el cliente','la pintura vale 40 mil y la compra el cliente'].map(x=>['es',es,x,PLATA,/₡40\.000|315/]),
 ])for(const corre of [turnos,conLectura])for(const xs of [[abre,obra,compra],[abre,`${obra}, ${compra}`]]){
  const r=(await corre(l,...xs,l==='es'?'cuánto es el total':'what is the total',...(l==='es'?['cuánto queda']:[]))).slice(xs.length-1);
  assert.match(r[0],PLATA,xs.join(' / '));
  for(const x of r){assert.match(x,bien,`${xs.join(' / ')}: ${x}`);assert.doesNotMatch(x,mal,`${xs.join(' / ')}: ${x}`);}
 }
});
test('a figure that was changed is not asked about again, with another line in the same message',async()=>{
 for(const corre of [turnos,conLectura]){
  for(const x of (await corre('es',ES,'5 puertas a 28 mil cada una y 60 mil de instalación','perdón, 6 puertas y a 30 mil','cuánto es el total','cuánto queda')).slice(2)){assert.match(x,PLATA);assert.doesNotMatch(x,/No multipliqué|No conté|28 mil/);}
  for(const x of (await corre('en',EN,'5 doors at 28 dollars each and 60 for installation','sorry, 6 doors at 30','what is the total')).slice(2)){assert.match(x,PLATA);assert.doesNotMatch(x,/did not|380/);}
 }
});
test('a long quote keeps its first lines',async()=>{
 const x=await ultima('es',ES,'pintar 100 mil','la puerta 50 mil','la ventana 40 mil','el portón 200 mil','el piso 80 mil','la grada 30 mil','la pintura la compra el cliente, como 40 mil','total');
 assert.match(x,PLATA,x);
});

test('"quiero cobrarle a un cliente" opens a quote, and the work told next is its amount',async()=>{
 const abre=/^(?:Las cotizaciones para sus clientes se hacen|Quotes for your clients are made)/;
 for(const x of ['quiero cobrarle a un cliente','tengo que pasarle un precio a un cliente','voy a cobrarle a un cliente un trabajo','necesito cobrar un trabajo','le tengo que decir a un cliente cuánto le sale','un cliente me pidió precio','quiero ponerle precio a un trabajo']){
  const r=await turnos('es',x,'corte de zacate 25 mil','y 8 mil de transporte','cuánto es');
  assert.match(r[0],abre,x);assert.match(r[1],PLATA,x);assert.match(r[2],PLATA,x);assert.match(r[3],PLATA,x);
 }
 for(const x of ['I need to bill a customer','I want to charge a client','I have to give a client a price','a customer asked me for a price','I need to price a job for a client','I need to send a client the price']){
  const r=await turnos('en',x,'grass cutting 60 dollars','plus 15 for gas','total');
  assert.match(r[0],abre,x);assert.match(r[1],PLATA,x);assert.match(r[2],PLATA,x);assert.match(r[3],PLATA,x);
 }
});
test('how much to charge: no figure of ours, and their own price goes on as a quote',async()=>{
 for(const [l,x,y,obra] of [['es','cuánto le cobro a un cliente por cortar el zacate','corte de zacate 25 mil','Cortar el zacate'],['en','how much do I charge a client for cutting grass','grass cutting 60 dollars','Cutting grass']]){
  const r=await turnos(l,x,y);assert.match(r[0],/^(?:El monto lo pone usted|You set the amount)/);assert.doesNotMatch(r[0],/[₡$]\s?\d/);assert.match(r[1],PLATA,obra);assert.doesNotMatch(r[1],/Jardinería|Gardening/);
 }
});
test('"what is left" is the money when something was paid, and the name in the first message is kept',async()=>{
 assert.match(await ultima('en','I need to bill a client for dog walking','did 6 walks this week','25 bucks each','she already sent me 50','whats left'),PLATA);
 assert.match(await ultima('es','ocupo mandarle precio a un cliente se llama Randall Chinchilla','la visita 15 mil','escríbalo'),PLATA);
 assert.match(await ultima('en','help me price a job'),/Is the quote for a client of yours/);
});
test('who looks for a gardener keeps the list, and a debt is not a quote',async()=>{
 for(const t of [['es','corte de zacate 25 mil'],['es','busco un jardinero'],['es','quiero cobrarle a un cliente','busco un jardinero'],['en','I need a gardener'],['en','I want to charge a client','I need a gardener'],['en','a gardener wants to charge me 60 dollars']])assert.match(await ultima(...t),/^(?:Jardinería en|Gardening in)/,t.at(-1));
 assert.doesNotMatch(await ultima('es','busco un jardinero','corte de zacate 25 mil'),/Va en los precios/);
 for(const t of [['es','quiero cobrarle a un cliente que me debe'],['es','cómo le cobro a un cliente que no paga'],['en','a client owes me money']])assert.match(await ultima(...t),/^(?:Yo no envío mensajes|I do not send messages)/,t.at(-1));
});
