// Round 122: dollars to colones by code, what is said to whoever takes the dictation, a line taken out, and a second job. No model is asked.
import test from 'node:test';
import assert from 'node:assert/strict';
import {PLATA} from './_plata.mjs';
Object.assign(process.env,{NEXT_PUBLIC_DIR_ENABLED:'true',DIR_ENABLED:'true',PRO_ENABLED:'true',ASISTENTE_COTIZACIONES:'on',ASISTENTE_FLUJOS:'',ASISTENTE_PRIMERO_POR_MINUTO:'20'});
delete process.env.ASISTENTE_ORDEN;
const {cargar}=await import('./_carga.mjs'),raiz=new URL('../../',import.meta.url),c=f=>cargar(raiz,{})(`lib/asistente/${f}`);
const {sinAndamio}=await c('sin-andamio.ts'),{sinOficioPrestado}=await c('oficio-prestado.ts');
const {rutaSinModelo,charlaLocal}=await import('./_charla-local.mjs'),ruta=await rutaSinModelo();

test('colones after a quote: the rate is asked, then used, then the tax',async()=>{
 const r=await charlaLocal(ruta,['cotizacion: pintar fachada $320 y materiales $85','pasemela a colones','a 505','y sumele el iva']);
 assert.match(r[1],PLATA);
 assert.match(r[2],PLATA);
 assert.match(r[3],PLATA);
});
test('the rate in the same message, after an answer with no total, and in English',async()=>{
 assert.match((await charlaLocal(ruta,['haga una factura: 12 horas de trabajo a $15 la hora','pasela a colones a 510']))[1],PLATA);
 const r=await charlaLocal(ruta,['quote: 4 windows at $60 each plus $40 transport','show me that in colones','use 500'],'en');
 assert.match(r[1],PLATA);assert.match(r[2],PLATA);
});
test('the words of the dictation come off, and the part they named keeps what follows',async()=>{
 assert.deepEqual(sinAndamio('de idiomas ponga ingles basico'),{texto:'ingles basico',parte:'habilidades'});
 assert.equal(sinAndamio('primero fui mensajero').texto,'primero fui mensajero');
 assert.equal(sinAndamio('mi primer trabajo fue en una soda').texto,'mi primer trabajo fue en una soda');
 const r=await charlaLocal(ruta,['quiero hacer un curriculum','primero: fui mesero 2 años en una pizzeria','de estudios ponga sexto grado','de idiomas ponga ingles basico','listo, ármelo']);
 assert.match(r[4],/"Fui mesero 2 años en una pizzeria\. Sexto grado\. Inglés basico\."/);assert.doesNotMatch(r[4],/ármelo|ponga|Primero|No puse/);
 const e=await charlaLocal(ruta,['help me with my resume','first of all: 5 years as a gardener','under languages put some Spanish',"that's all, put it together"],'en');
 assert.match(e[3],/"5 years as a gardener\. Some Spanish\."/);assert.doesNotMatch(e[3],/did not put/);
 assert.match((await charlaLocal(ruta,['ayudeme con la hoja de vida','lo primero, trabaje 4 años en una panaderia','en habilidades agregue manejo de caja']))[2],/"Habilidades e idiomas": "Manejo de caja"/);
});
test('a second job does not take the years and the place of the first',()=>{
 const d=['cook at a beach restaurant for 3 years','I also did bartending',"that's it"];
 const t=sinOficioPrestado('Profile\nCook and bartender with 3 years of experience at a beach restaurant.\n\nCook and bartender, [restaurant name]',d);
 assert.equal(t,'Profile\nCook with 3 years of experience at a beach restaurant.\nI also did bartending.\n\nCook, [restaurant name]');
 const lista='Cajera con 3 años. Sé usar Excel y manejo caja.';
 assert.equal(sinOficioPrestado(lista,['cajera 3 años','tambien se usar excel y manejo caja']),lista);
 assert.equal(sinOficioPrestado('Cook and bartender with 3 years.',['cook 3 years','I also did bartending for 2 years']),'Cook and bartender with 3 years.');
});
test('after the reading: the rate told loosely, no second copy of the question, more ways of dictating, and nothing garbled',async()=>{
 const r=await charlaLocal(ruta,['can you total this up: pool cleaning $65 and filter $40','whats that in colones','i dont know the rate tbh','ok my bank says 503'],'en');
 assert.match(r[2],PLATA);assert.match(r[3],PLATA);
 assert.equal(sinAndamio('De estudios: bachillerato').texto,'bachillerato');assert.equal(sinAndamio('en experiencia va: montacarguista 3 años').texto,'montacarguista 3 años');
 assert.equal(sinAndamio('despues le pone que soy puntual').texto,'soy puntual');assert.equal(sinAndamio('ah y apunte que manejo excel').texto,'manejo excel');
 assert.equal(sinAndamio('ok asi nomas, juntelo todo').texto,'hágalo');assert.equal(sinAndamio('ponga que hablo inglés fluido').texto,'ponga que hablo inglés fluido');
 const t='Receptionist at a clinic in Escazú, and some tutoring experience.';assert.equal(sinOficioPrestado(t,['receptionist 2 years','i also did some tutoring']),t);
});
test('what follows «para mi cv:» is theirs and stays with the second job',async()=>{
 const r=await charlaLocal(ruta,['para mi cv: fui guarda de seguridad en un condominio del 2021 al 2024','y tambien hice de chofer','escribalo ya porfa']);
 assert.match(r[2],/guarda de seguridad en un condominio[\s\S]*Hice de chofer/);
});