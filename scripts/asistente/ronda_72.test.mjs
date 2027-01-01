// node --test scripts/asistente/ronda_72.test.mjs
// Round 72: the prices of six more specialists and three exams are found by the words of the people, a dictated quote is added up, a time that was said of
// one thing is not put on the next, a slow model never drops the last fact in silence, and seven plain questions have their answer. Readings are invented.
import test from 'node:test';
import assert from 'node:assert/strict';
import {PLATA} from './_plata.mjs';
Object.assign(process.env,{NEXT_PUBLIC_DIR_ENABLED:'true',DIR_ENABLED:'true',PRO_ENABLED:'true',ASISTENTE_COTIZACIONES:'on',ASISTENTE_FLUJOS:''});
const {rutaLocal}=await import('./_ruta-local.mjs');
let doc=null,cuelga=false;
const ruta=await rutaLocal({guiada:true,ia:async(_,i)=>{if(cuelga)return new Promise(()=>{});if(/mientras prepara/.test(i.messages[0].content)&&doc)return {response:JSON.stringify(doc)};throw Error('sin modelo');}});
const log=console.log;console.log=(...a)=>/^\[(?:asistente|ai-assistant)\]/.test(String(a[0]))?undefined:log(...a);
const {charla}=await import('./_varios-turnos.mjs');
const {comprobarDocumento,conSuTiempo}=await import('../../src/lib/asistente/documento-leido.ts');
const {conLoDeAntes,sinPoner}=await import('../../src/lib/asistente/lo-ultimo.ts');
const {respuestaGeneral}=await import('../../src/lib/asistente/respuestas-generales.ts');
const ultimo=async(t,l)=>(await charla(ruta,t,l)).at(-1).texto;
const general=(t,o={})=>respuestaGeneral(t,{antes:[],dichos:[],l:'es',hoy:'2026-12-27',era:()=>false,...o});

test('each specialist and exam has its own price, by the name people use',async()=>{
 for(const [x,re,l] of [['cuanto cobra un urologo',/urólogo: .*19 fuentes/],['cuanto cuesta un otorrino',/otorrinolaringólogo: /],['how much is an ent doctor',/ENT\) visit: /,'en'],['cuanto cobra un traumatologo',/ortopedista: /],['how much is a neurologist',/Neurologist visit: /,'en'],['cuanto vale un gastro',/gastroenterólogo: /],['cuanto cuesta un endocrinologo',/endocrinólogo: /],['cuanto cuesta una colonoscopia',/Colonoscopia: /],['cuanto cuesta una endoscopia',/Gastroscopia/],['how much is a vasectomy',/Vasectomy: /,'en']]){const r=await ultimo([x],l);assert.match(r,re,x);assert.doesNotMatch(r,/dermat|cardi/i,x);}
 // One who is not in the guide is not answered with the others.
 for(const x of ['cuanto cobra un reumatologo','cuanto cobra un neurocirujano'])assert.match(await ultimo([x]),/No tengo un precio publicado/,x);
 assert.match(await ultimo(['mi mama tiene un dolor fuerte en el pecho y no llega el cardiologo']),/9-1-1/);
});
test('a percent alone, with or without its currency',async()=>{
 assert.match(await ultimo(['whats 13% on 46500'],'en'),/13% of 46,500 is 6,045\. Added on, that makes 52,545/);
 assert.match(await ultimo(['cuanto es el 13% de 46500 colones']),/₡6\.045.*₡52\.545/);assert.match(await ultimo(['what is 13% of $250.50'],'en'),/\$32\.57.*\$283\.07/);
 for(const x of ['13% off 46500','le quito 10% a 5000 y le sumo 300','50% de los pintores'])assert.equal(general(x),null,x);
});
test('a dictated quote is added up, goes on with its client, its currency and its tax, and opens the empty tool',async()=>{
 const r=await charla(ruta,['quote: garden cleanup 85, tree trimming 140','for mrs smith','thats in usd','plus 13% tax'],'en');
 assert.match(r[0].texto,PLATA);assert.match(r[1].texto,PLATA);assert.match(r[3].texto,PLATA);assert.match(r[3].texto,/\/en\/cotizar/);assert.doesNotMatch(r[3].texto,/Is that in colones/);
 assert.match(await ultimo(['cotizacion: limpieza de jardin 85 mil, poda 140 mil']),PLATA);
 // What is not sure is left to the others: an amount for each, another matter, dollars and colones.
});
test('fourteen years as a chef are not fourteen years of the food truck',()=>{
 const d=['need a resume','chef, 14 yrs, ran my own food truck'];
 assert.deepEqual(conSuTiempo(['I ran my own food truck for 14 years.'],d,'en'),['I have 14 years of experience as a chef.','I ran my own food truck.']);
 assert.equal(comprobarDocumento({quiere:'dato',texto:['I am a chef.','I ran my own food truck for 14 years.'],falta:[]},d,'en').texto,'I have 14 years of experience as a chef. I am a chef. I ran my own food truck.');
 assert.deepEqual(conSuTiempo(['Tuve mi propio food truck durante 14 años.'],['cocinera, 14 años, tuve mi propio food truck'],'es'),['Tengo 14 años de experiencia como cocinera.','Tuve mi propio food truck.']);
 // What was right stays as it is.
 for(const [x,y,l] of [['I am a chef with 14 years of experience.',d,'en'],['Trabajé en una soda por 3 años.',['trabaje en una soda, 3 años, tambien en un hotel'],'es'],['I ran my own food truck for 14 years.',['chef, ran my own food truck 14 yrs'],'en']])assert.deepEqual(conSuTiempo([x],y,l),[x]);
});
test('the last fact is never lost in silence, with a slow model or with one that skipped it, in less than 6 s',async()=>{
 const carta={quiere:'dato',texto:['Me interesa el puesto de bodeguero.','Ayudé a mi tío descargando camiones los fines de semana.'],falta:[]},abre=['hagame una carta pa un brete de bodeguero','ayude a mi tio descargando camiones los fines de semana'];
 doc=carta;let r=await ultimo([...abre,'tengo licencia de moto no de carro']);/* Since round 90 what the reading left out is put in, and not only named. */assert.match(r,/"[^"]*Tengo licencia de moto no de carro[^"]*"/);assert.doesNotMatch(r,/No puse esto/);
 // A real reading, and then none.
 const previo=(await charla(ruta,abre)).at(-1).replies[0].text;doc=null;cuelga=true;
 const {conNegocio}=await import('./_negocios.mjs');const h=[{role:'user',content:abre[0]},{role:'assistant',content:'La carta se hace en la herramienta'},{role:'user',content:abre[1]},{role:'assistant',content:previo}],t0=Date.now();
 const j=await conNegocio('visita',async()=>(await ruta.pedir({action:'propose',text:'tengo licencia de moto no de carro',locale:'es',platform:'web',context:{surface:'asistente',contexto:'publico',path:'/asistente'},charla:h,history:h})).json()),ms=Date.now()-t0;cuelga=false;
 r=j.replies[0].text;assert.match(r,/"[^"]*Tengo licencia de moto no de carro[^"]*"/);assert.match(r,/descargando camiones/);assert.ok(ms<6000,`${ms} ms`);
 // Twice in a row: the two are said.
 const primero=conLoDeAntes('Listo:\n"Ayudé a mi tío descargando camiones."','tengo licencia de moto no de carro','es');assert.match(primero,/No alcancé a poner lo último que me contó/);assert.match(conLoDeAntes(primero,'hablo ingles','es'),/licencia de moto no de carro" y "hablo ingles"/);
 // Health, why they left, what they do not have and a question are not «missing».
 for(const x of ['me echaron del trabajo','estoy enferma','no tengo licencia','¿lleva foto?','gracias','escríbala'])assert.deepEqual(sinPoner('Cuidé niños.',x),[],x);
 // «Never worked there, but I did help»: the advice does not pass over what they did.
 assert.match(await ultimo(['una carta pa un brete de bodeguero','nunca he trabajado en bodega, si ayude a mi tio descargando camiones']),/Esto que me contó sirve: "si ayude a mi tio/);
 // All of a sentence that is missing whole.
 assert.deepEqual(sinPoner('Cuidé niños.','tengo curso de primeros auxilios pero se me vencio'),['tengo curso de primeros auxilios pero se me vencio']);
 for(const x of ['y ahora en ingles','mas corto','make it shorter'])assert.deepEqual(sinPoner('Cuidé niños.',x),[],x);
 // With no model, the rules write it all.
 r=await ultimo(['una carta pa un brete de bodeguero','nunca he trabajado en bodega, si ayude a mi tio descargando camiones','tengo licencia de moto no de carro','escribala']);assert.match(r,/puesto de bodeguero\. Ayudé a mi tío.*licencia de moto no de carro/);
});
test('the marchamo, the name of the trade, the currency, the toilet and how long painting takes',async t=>{
 /* The day is said, as it was when the deadline was read: the route takes it from the clock. */
 t.mock.timers.enable({apis:['Date'],now:Date.parse('2026-12-27T12:00:00-06:00')});
 assert.match(await ultimo(['hasta cuando se paga el marchamo']),/2027 se paga a más tardar el 31 de diciembre de 2026/);assert.match(await ultimo(['when is the marchamo due'],'en'),/by December 31, 2026/);assert.equal(general('cuando se paga el marchamo',{hoy:'2027-02-03'}).clave,'genMarchamoLuego');
 /* Once the year turns: the deadline that was read is said with its year, and no date is given for the next one. */
 t.mock.timers.setTime(Date.parse('2027-01-01T12:00:00-06:00'));
 assert.match(await ultimo(['hasta cuando se paga el marchamo']),/marchamo de 2027: el 31 de diciembre de 2026\..*monto de 2027 con el INS/);assert.match(await ultimo(['when is the marchamo due'],'en'),/2027 marchamo: December 31, 2026\..*amount for 2027/);assert.doesNotMatch(await ultimo(['hasta cuando se paga el marchamo']),/2028/);
 t.mock.timers.reset();
 assert.match(await ultimo(['como se llama el que arregla techos']),/"hojalatero"/);assert.match(await ultimo(['what do you call the person who fixes roofs'],'en'),/"hojalatero" \(roofer\)/);
 for(const [x,l] of [['le pago en dolares o en colones al pintor?','es'],['should i pay in dollars or colones','en']])assert.match(await ultimo([x],l),/no obliga a pagarlo en dólares|does not make you pay it in dollars/,x);
 for(const [x,l] of [['el inodoro no deja de correr','es'],['my toilet wont stop running','en'],['toilet keeps running','en']])assert.match(await ultimo([x],l),/llave de paso|shutoff valve/,x);
 for(const [x,l] of [['how long does it take to paint a house','en'],['cuanto duran pintando una casa','es']])assert.match(await ultimo([x],l),/varios días|several days/,x);
 // And what comes after.
 assert.match(await ultimo(['hasta cuando hay para pagar el marchamo','y si me atraso?']),/lleva su recargo/);assert.match(await ultimo(['my toilet keeps running all night','is that expensive to fix'],'en'),/do not have a published price for that repair/);assert.match(await ultimo(['can i pay at the supermarket with dollars','or do i need colones'],'en'),/^Yes, bring some colones/);
 // Who looks for somebody still gets the list, and a price is a price.
 for(const x of ['busco fontanero, el inodoro no deja de correr','ocupo pintor en Heredia','cuanto cuesta pintar una casa','el inodoro se está rebalsando','busco quien arregle techos'])assert.equal(general(x),null,x);
});
