// node --test scripts/asistente/ronda_43.test.mjs
// Round 43: somebody who already used ContrataCR and talks about what is theirs, or goes on with the last answer. By rules only.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
process.env.NEXT_PUBLIC_DIR_ENABLED='true';process.env.DIR_ENABLED='true';process.env.PRO_ENABLED='true';process.env.ASISTENTE_COTIZACIONES='on';process.env.ASISTENTE_FLUJOS='';
const {rutaLocal}=await import('./_ruta-local.mjs');
const ruta=await rutaLocal({guiada:true,ia:async()=>{throw new Error('no model in this test');}});
const log=console.log;console.log=(...a)=>/^\[(?:asistente|ai-assistant)\]/.test(String(a[0]))?undefined:log(...a);console.warn=console.error=()=>{};
const {charla,fallos}=await import('./_varios-turnos.mjs'),src=new URL('../../src/lib/',import.meta.url).href;
const L=await import(src+'asistente/lo-suyo.ts');
const ultimo=async(textos,l='es',q)=>(await charla(ruta,textos,l,q)).at(-1).texto;

for(const [f,n] of [['ronda43-charlas',60],['ronda43-segundas',24]])test(`the ${n} conversations of ${f}: every turn says what was expected`,async()=>{
 const {charlas}=JSON.parse(readFileSync(new URL(`preguntas/${f}.json`,import.meta.url),'utf8'));
 assert.equal(charlas.length,n);
 for(const c of charlas){const mal=fallos(c,await charla(ruta,c.t,c.l,c.q));assert.deepEqual(mal,[],c.t.join(' | '));}
});

const CV='quiero hacer un currículum',COT='hacer una cotización',PINTOR='pintor en heredia';
const CASOS=[
 // Their request: what to do, how to close it, and again if they want.
 ['es',['mi solicitud no aparece'],/tab=sent_projects/],['en',['i asked for a plumber on this site and nobody replied','what now','close it'],/Close request/],['es',['quiero quitar mi solicitud','ya contraté a uno'],/Elegir a este profesional.*Cerrar solicitud/s],
 // The document of the last answer, also in the middle of telling it.
 ['es',[COT,'gracias','y dónde la encuentro después'],/^Queda en Cotizaciones/],['es',[COT,'le llega al cliente'],/^La envía usted/],['es',[CV,'trabajé en una soda 3 años','y como lo descargo'],/Descargar PDF.*tab=cv/s],['en',['make a quote','how does the client get it','is it free'],/^Yes, making quotes/],
 // What is dictated is of the quote, not a place to eat.
 ['es',[COT,'cliente Soda Mi Pueblo, en Liberia'],/^El cliente es Soda Mi Pueblo/],/* Since round 56 the amounts that are clear are added up; nothing is written for them. */['es',[COT,'el equipo 285.000','Climas del Norte','y el 50% por adelantado'],/^Monto: ₡285\.000\.\s+La mitad de ₡285\.000 es ₡142\.500[^]*aquí no los anoto/],
 // Their account.
 ['es',['quiero eliminar mi cuenta','y si me arrepiento'],/no se puede recuperar.*Deshabilitar cuenta/s],['es',['quiero eliminar mi cuenta','mejor no'],/lo dejamos así/],['en',['password not working','still nothing'],/spam/],
 // «Sí» with nothing asked, and how it is paid.
 ['en',['electrician in jaco','yes'],/^(Would you like to know more about|Which one would you like to know more about)/],['es',[PINTOR,'como le pago'],/^El pago lo acuerda directamente/],['en',['electrician in jaco','are they insured'],/does not include insurance/],
 // For a party they are rented, in the place that was said.
 ['es',['ocupo sillas para una fiesta en alajuela'],/^Alquiler de mobiliario en Alajuela/],['en',['i need chairs for a party in escazu'],/^Event furniture rental in Escazú/],
];
test('each mechanism, in other words',async()=>{for(const [l,t,re] of CASOS)assert.match(await ultimo(t,l),re,t.join(' | '));});

const NO=[
 ['es',['necesito cambiar la clave de la cerradura'],/^Cerrajería/],['es',['la contraseña del wifi no me sirve'],/^(?!.*olvide-contrasena)/s],['es',['olvide la clave de la caja fuerte'],/^(?!.*olvide-contrasena)/s],
 ['es',['se llevó el depósito el pintor, ocupo otro pintor en heredia'],/^Pintura en Heredia/],['es',['me robaron y ocupo cambiar las cerraduras'],/^Cerrajería/],['es',['ocupo un abogado porque me estafaron con un lote'],/^(?!Lo sentimos)/],
 ['es',[COT,'cuánto cobra un electricista'],/electricista/i],['es',[COT,'cliente Ana Mora','ocupo un pintor en heredia'],/^Pintura en Heredia/],['es',[COT,'Plomero en Heredia'],/^Fontanería en Heredia/],['es',[COT,'tres limpiezas a 25 mil','ya quedaria, gracias'],/^Con mucho gusto/],
 ['es',['ocupo mesa para 4 en un restaurante para un cumpleaños'],/Restaurantes/],['en',['someone to fix a chair in escazu'],/^(?!Event)/],['es',[PINTOR,'alguno con garantia?'],/Los perfiles no lo dicen/],
];
test('and the same words when they look for somebody',async()=>{for(const [l,t,re] of NO)assert.match(await ultimo(t,l),re,t.join(' | '));});

test('signed in or not, the button goes where they can do it',async()=>{
 assert.match(await ultimo(['olvidé mi contraseña']),/\/olvide-contrasena/);assert.match(await ultimo(['olvidé mi contraseña'],'es','cliente'),/tab=cuenta/);
 const m=q=>L.loSuyo('y dónde queda guardada',{dichos:['Eso se escribe directamente en la herramienta; aquí no lo lleno. Ir a Cotizaciones.'],memoria:null,quien:q,l:'es'});
 assert.equal(m({sesion:false,profesional:false}).href,'/cotizar');assert.equal(m({sesion:true,profesional:true}).href,'/dashboard/profesional?tab=quotes');assert.doesNotMatch(m({sesion:true,profesional:true}).text,/perfil profesional/);
});

test('danger, a long text and something else are not decided here',()=>{
 const o={dichos:[],memoria:null,quien:{sesion:false,profesional:false},l:'es'};
 for(const t of ['ocupo un plomero en heredia','hola','me estafaron '.repeat(20),'pedí una pizza y no ha llegado nada','puse un anuncio en facebook y nadie contesta'])assert.equal(L.loSuyo(t,o),null,t);
 assert.equal(L.mobiliarioDelEvento('sillas para tapizar',['una boda'],'es'),'sillas para tapizar');assert.equal(L.siSinPregunta('sí',['¿Busca pintura?'],{items:[{title:'Ana',href:'/x'}]},'es'),null);
});
