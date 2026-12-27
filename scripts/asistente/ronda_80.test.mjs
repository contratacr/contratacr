// Round 80 (27-Dec-2026): a category named by its name is looked for where they said.
import test from 'node:test';
import assert from 'node:assert/strict';
Object.assign(process.env,{NEXT_PUBLIC_DIR_ENABLED:'true',DIR_ENABLED:'true',PRO_ENABLED:'true',ASISTENTE_COTIZACIONES:'on',ASISTENTE_FLUJOS:''});
const {rutaLocal}=await import('./_ruta-local.mjs'),ruta=await rutaLocal({guiada:true,ia:async()=>{throw new Error('sin modelo');}});
const log=console.log;console.log=(...a)=>/^\[(?:asistente|ai-assistant)\]/.test(String(a[0]))?undefined:log(...a);
const {charla}=await import('./_varios-turnos.mjs'),{conNegocio}=await import('./_negocios.mjs');
const dice=async(t,l='es')=>(await charla(ruta,t,l)).at(-1).texto;

test('«primero lo de X»: X by its name, or by the word they used, in the place they said',async()=>{
 const dos='ocupo cortar el zacate y tambien arreglar un porton electrico en santa ana';
 for(const [l,t,re] of [['es',[dos,'primero lo de herreria'],/^Herrería en Santa Ana/],['es',[dos,'primero lo del porton'],/^Portones eléctricos en Santa Ana/],['es',['ocupo cortar el zacate en santa ana','mejor lo de pintura'],/^Pintura en Santa Ana/],['es',['ocupo cortar el zacate en santa ana','primero lo de herreria en heredia'],/^Herrería en Heredia/],['en',['i need my lawn mowed in santa ana','first the welding'],/^Welding in Santa Ana/]])assert.match(await dice(t,l),re,t.join(' / '));
 assert.doesNotMatch(await dice(['ocupo cortar el zacate en santa ana','primero lo del precio']),/★/);
});
test('with only the text of the chat, the place is the one of the last list',async()=>{
 const pide=async(a,b,text)=>{const history=[{role:'user',content:a},{role:'assistant',content:b}];return (await conNegocio('visita',async()=>(await ruta.pedir({action:'propose',text,locale:'es',platform:'web',context:{surface:'asistente',contexto:'publico',path:'/asistente'},charla:history,history})).json())).replies[0].text;};
 assert.match(await pide('ocupo cortar el zacate','Jardinería en Santa Ana y en los cantones más cercanos:','primero lo de herreria'),/^Herrería en Santa Ana/);
 assert.match(await pide('ocupo cortar el zacate','Jardinería en todo Costa Rica:','primero lo de herreria'),/^Herrería en todo Costa Rica/);
});
const {objetivoDe}=await import('../../src/lib/asistente/objetivo.ts');
test('to build something is not to look for that place, in both languages',()=>{
 const van=(l,s,ts)=>{for(const t of ts)assert.equal(objetivoDe(t,l)?.servicio,s,t);};
 van('es','construccion',['quiero hacer una cochera','hacer una piscina','quiero una piscina en mi casa','quien hace piscinas','hacer una bodega en el patio','hacer una cancha de futbol','hacer un parqueo de cemento','hacer una terraza']);
 van('en','construccion',['i want to build a garage','build a pool','put in a swimming pool','build a soccer field','i want to build a tennis court','build a warehouse']);
 van('es','remodelacion',['hacer un gimnasio en casa','quiero hacer un bar en la casa','quiero hacer una cocina nueva','ampliar la cochera','convertir la cochera en un cuarto']);van('en','remodelacion',['build a home gym','turn my garage into a room']);
 van('es','pergolas',['hacer un rancho en el patio','construir un rancho']);van('es','techos',['techar la cochera']);
});
test('and who looks for the place, or for its upkeep, still gets that',()=>{
 for(const [t,l,re] of [['busco cochera','es',/Parqueos/],['parking in san jose','en',/Parking/],['gimnasio en heredia','es',/Gimnasios/],['hacer ejercicio en un gimnasio','es',/Gimnasios/],['poner un gimnasio','es',/Gimnasios/],['cancha de futbol 5 en heredia','es',/Centros deportivos/],['limpiar la piscina','es',/Limpieza de piscinas/],['reparar la piscina','es',/Limpieza de piscinas/],['quiero hacer una pizza','es',/Pizza/],['convertir mi logo a vector','es',/Diseño/],['quiero hacer una fiesta en un rancho','es',/eventos/],['alquilar bodega','es',/Bienes/],['quiero hacer una reserva en un restaurante','es',/Restaurantes/],['quiero hacer una reserva en un hotel','es',/Hoteles/]])assert.match(objetivoDe(t,l)?.etiqueta[l]??'',re,t);
});
test('a pool is not told at the price of a house',async()=>{
 assert.match(await dice(['cuanto cuesta hacer una piscina']),/No tengo un precio publicado de "piscina"/);assert.match(await dice(['how much to build a pool'],'en'),/do not have a published price for "pool"/);
 assert.match(await dice(['cuanto cuesta construir una casa']),/por m²/);
});
