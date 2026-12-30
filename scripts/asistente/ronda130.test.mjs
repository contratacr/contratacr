// Round 130: the assistant guides and the tools add up. A result only for one simple sum, whole, in one message; anything else goes to its tool, and an
// amount that nobody said is not shown. No model: its bad answers are made up here.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PLATA} from './_plata.mjs';
Object.assign(process.env,{NEXT_PUBLIC_DIR_ENABLED:'true',DIR_ENABLED:'true',PRO_ENABLED:'true',ASISTENTE_COTIZACIONES:'on',ASISTENTE_FLUJOS:'',ASISTENTE_PRIMERO_POR_MINUTO:'60'});
delete process.env.ASISTENTE_ORDEN;
const {cargar}=await import('./_carga.mjs'),raiz=new URL('../../',import.meta.url),c=f=>cargar(raiz,{})(`lib/asistente/${f}`);
const {rutaLocal}=await import('./_ruta-local.mjs'),{charlaLocal}=await import('./_charla-local.mjs');
const {cuentaSimple}=await c('cuenta-simple.ts'),{dePlata,montoAjeno,montosDe}=await c('cuenta-o-herramienta.ts');
const ruta=await rutaLocal({guiada:true}),con=async(orden,f)=>{if(orden)process.env.ASISTENTE_ORDEN=orden;else delete process.env.ASISTENTE_ORDEN;try{return await f();}finally{delete process.env.ASISTENTE_ORDEN;}};
const enLosDos=async f=>{for(const orden of ['','1'])await con(orden,()=>f(async(t,l='es')=>(await charlaLocal(ruta,t,l)),orden?'on':'off'));};
/** The examples of the texts of the house, «$60 divided by 4», are not of the account. */
const sinEjemplos=t=>t.replace(/"[^"]*"/g,'');

test('the short list: one simple sum has its result',()=>{
 for(const [l,x,r] of [['es','6 sillas a 22 mil',132000],['es','cuánto es el 15% de 80 mil',12000],['es','75 mil más iva',84750],['en','20% off $90',72],['es','20 mil menos 7500',12500],['es','cuánto es 15 mil más 8 mil',23000],['es','60 mil entre 4',15000],['en','4 of us split 200',50],['es','la mitad de 85 mil',42500]])
  assert.ok(cuentaSimple(x,l)?.resultados.includes(r),`${x} => ${JSON.stringify(cuentaSimple(x,l))}`);
});
test('one word, one number or one reading more, and there is no result',()=>{
 for(const [l,x] of [['es','6 sillas a 22 mil y una mesa en 90 mil'],['es','6 sillas a 22 mil, ya me dio 50 mil'],['es','3 días a 2500 la hora'],['es','80 mil con 10%'],['es','45 mil más 20'],['en','$45 plus 10 thousand colones'],['es','60 mil entre 4 pero uno no paga'],['es','2 por 1'],['es','2 o 3 puertas a 45 mil'],['es','mi teléfono es 8888 1234 más 500'],['en','20 off'],['es','6 sillas a 22 mil menos 10%'],['en','2 rooms at 25 dollars each plus tax'],['es','30 mil - 40 mil'],['es','60 mil entre 0']])
  assert.equal(cuentaSimple(x,l),null,x);
});
test('anything else goes to the tool that does it, short and with no amount',()=>enLosDos(async(di,o)=>{
 for(const [l,t] of [
  ['es',['cotización: 4 puertas a 45 mil y 20 mil de transporte','mejor 6 puertas','¿cuánto es el total?']],['es',['cotización para Ana: silla 40 mil','ahora otra para Luis: portón 200 mil','cuánto es el total']],
  ['en',['quote for a client: 3 windows at 85 dollars, install 120','20 off','whats the total']],['es',['le cobro 90 mil por el jardín y ya me dio la mitad, cuánto falta']],['en',['i did $300 of work and 20 thousand colones of parts, how much is it all']],
 ]){const r=(await di(t,l)).at(-1);assert.match(r,PLATA,`${o} ${t.join(' | ')}\n${r}`);assert.deepEqual(montosDe(sinEjemplos(r)),[],r);assert.ok(r.length<420);}
}));
test('a message to collect has the amount as they said it, and nothing worked out',()=>enLosDos(async di=>{
 assert.match((await di(['escriba un mensaje para cobrarle 45 mil a un cliente'])).at(-1),/45\.000/);
 const r=(await di(['escriba un mensaje para cobrarle a un cliente, eran 90 mil y ya me dio 30 mil'])).at(-1);assert.deepEqual(montosDe(sinEjemplos(r)).filter(v=>v!==90000&&v!==30000),[]);
}));
test('a line more of an open account is not its total',()=>enLosDos(async di=>{
 for(const t of [['ocupo cobrar 48 metros de zacate a 3200 el metro','y 2 viajes de tierra a 18500 cada uno'],['cotización: pintar 90 mil','2 puertas a 45 mil']])assert.doesNotMatch((await di(t)).at(-1),/ = /,t.join(' | '));
}));

const cobra=async(t,ia,l='es')=>con('1',async()=>(await charlaLocal(await rutaLocal({guiada:true,ia:async()=>({choices:[{message:{content:ia}}],usage:{}})}),t,l)).at(-1));
test('a false total of the model does not go out',async()=>{
 const P=['cotización: 4 puertas a 45 mil cada una y 20 mil de transporte'],Q='cuánto es el total';
 for(const [t,ia,no] of [
  [['cotización: pintura 60 mil y mano de obra 90 mil','la mano de obra es 100 mil',Q],'Total: {{60000+90000+100000}}.\n[[suma: 60000+90000+100000 = 250000]]',/250\.000/],
  [['cotización para Ana: silla 40 mil y mesa 90 mil','ahora otro cliente, para Luis: portón 200 mil y pintura 30 mil',Q],'Total: {{40000+90000+200000+30000}}.\n[[suma: 40000+90000+200000+30000 = 360000]]',/360\.000/],
  [[...P,'mejor son 6 puertas',Q],'El total es {{4*45000+20000}}.\n[[suma: 4*45000+20000 = 200000]]',/200\.000/],[[...P,'quite el transporte',Q],'El total es {{4*45000+20000}}.\n[[suma: 4*45000+20000 = 200000]]',/200\.000/],
  [['cobro 85 mil por arreglar el portón, mi teléfono es 8888 1234',Q],'Total: {{85000+88881234}}.\n[[suma: 85000 + 88881234 = 88966234]]',/88\.966\.234/],
  [['mi hermana vende tamales y no sé cómo le va','qué opina de eso'],'Le va bien: gana ₡123.456 al mes.',/123\.456/],
 ])assert.doesNotMatch(await cobra(t,ia),no,t.join(' | '));
});
test('the last look: what they said and the results of the list, nothing more',()=>{
 assert.equal(montoAjeno('Son ₡45.000 por la puerta.',['la puerta son 45 mil']),null);assert.equal(montoAjeno('Son ₡50.000.',['la puerta son 45 mil']),50000);assert.equal(montoAjeno('Son ₡50.850.',['45 mil más iva'],[5850,50850]),null);
 assert.equal(montoAjeno('El total: 98.',['3 mesas']),98);assert.equal(montoAjeno('Está abierto de 8 a 5, tiene 3 sucursales.',[]),null);
});
test('phones, identity numbers, dates and hours are no amounts',()=>{
 for(const [t,l] of [['cotización para Rosa Ejemplo, teléfono 8888 1234: pintar 85 mil y lijar 15 mil','es'],['cotización, cédula 1 1111 1111: silla 40 mil y mesa 90 mil','es'],['cotización para el 15 de enero del 2027: sonido 120 mil y luces 80 mil','es'],['quote for March 3 at 2 pm: cleaning $90 and windows $33','en']]){
  assert.equal(cuentaSimple(t,l),null,t);assert.equal(dePlata(t,{antes:[],dichos:[],l})?.que,'cotizacion',t);}
});
/** The talks of the tests of the readings that were taken out (rounds 55 to 129): many are there because their total can be read in two ways. */
test('the talks of the readings that were taken out: no amount of ours in any of their answers',()=>enLosDos(async(di,o)=>{
 const mal=[];for(const {l,t} of JSON.parse(readFileSync(new URL('charlas/ronda130-sin-total.json',import.meta.url),'utf8'))){
  const rs=await di(t,l);rs.forEach((r,i)=>{if(/9-1-1|published price|precios? publicad/.test(r))return;const v=montoAjeno(sinEjemplos(r),t.slice(0,i+1),cuentaSimple(t[i],l)?.resultados);if(v!==null)mal.push(`${o} ${t.slice(0,i+1).join(' | ')} => ${v}: ${r.slice(0,200)}`);});}
 assert.deepEqual(mal,[]);
}));
test('who charges or what it is for may go before, if no word of it changes the sum',()=>{
 for(const [l,x,r] of [['es','la refri me la arreglaron por 52800 pero me hacen un 15% menos, cuánto pago',44880],['es','somos 6 y la cuenta del mariachi salió en 75 mil, cuánto pone cada uno',12500],['es','el dj cobra 150 dólares y lo vamos a pagar entre los cinco, cuánto me toca',30],['es','cuánto es 3 metros y medio de verja a 38 mil el metro',133000],['en','my plumber says its 48,000 colones plus the 13% tax. whats the total I owe him?',54240]])
  assert.ok(cuentaSimple(x,l)?.resultados.includes(r),x);
 for(const x of ['las mesas al mes me las arreglan por 52800 pero me hacen un 15% menos, cuánto pago','somos 6 pero uno no paga y la cuenta salió en 75 mil, cuánto pone cada uno','el dj cobra 150 dólares la hora y lo vamos a pagar entre los cinco, cuánto me toca','el dj cobra 150 dólares y lo vamos a pagar entre 5 menos uno, cuánto me toca','vendí 14 bolsas la docena a 2750 cada una, cuánto me deben','la refri me la arreglaron por 52800 pero me hacen un 15% menos y ya pagué la mitad, cuánto pago'])assert.equal(cuentaSimple(x,'es'),null,x);
});
test('two readings of a discount, prices told and a letter to collect: not a search',()=>enLosDos(async di=>{
 for(const [l,x] of [['en','whats 20 off of 35k'],['es','35 con 5 de descuento cuánto queda'],['en','The electrician charged me 18,000 for the visit and 9,500 per outlet. He did 5 outlets.'],['es','carta de cobro para Inversiones Inventadas, nos deben 2 facturas de jardinería: 64.000 y 81.500']])assert.match((await di([x],l)).at(-1),PLATA,x);
}));
test('a complete receipt is written with who paid',()=>enLosDos(async di=>{
 const a=(await di(['can u make me a receipt, Joan Sample paid me 45,000 colones cash for fixing her screen door'],'en')).at(-1);assert.match(a,/Received from Joan Sample the sum of ₡45,000 for fixing her screen door\./);assert.match(a,/Paid in cash/);
 assert.match((await di(['hágame un recibo don Eladio Prueba me pagó 75000 en efectivo hoy por la poda de dos palos'])).at(-1),/Recibí de don Eladio Prueba la suma de ₡75\.000 por la poda de dos palos\./);
}));
test('three batches written by others: no amount that nobody said',()=>enLosDos(async(di,o)=>{
 for(const f of ['ronda130','ronda130-reserva','ronda130-tercera'])for(const k of JSON.parse(readFileSync(new URL(`charlas/${f}-2026-12-30.json`,import.meta.url),'utf8'))){
  const rs=await di(k.t,k.l);rs.forEach((r,i)=>{if(/^(?:₡?\d|El \d|\$)/.test(r)||/precios? publicad|published price|precios estimados|estimated price/.test(r))return;assert.equal(montoAjeno(sinEjemplos(r),k.t.slice(0,i+1)),null,`${o} ${k.id}\n${r}`);});
 }
}));
