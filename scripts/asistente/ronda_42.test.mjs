// node --test scripts/asistente/ronda_42.test.mjs
// Round 42: what is kept of the turn before, what changes and what is asked. By rules only.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
process.env.NEXT_PUBLIC_DIR_ENABLED='true';process.env.DIR_ENABLED='true';process.env.PRO_ENABLED='true';process.env.ASISTENTE_COTIZACIONES='on';process.env.ASISTENTE_FLUJOS='';
const {rutaLocal}=await import('./_ruta-local.mjs');
const ruta=await rutaLocal({guiada:true,ia:async()=>{throw new Error('no model in this test');}});
const log=console.log;console.log=(...a)=>/^\[(?:asistente|ai-assistant)\]/.test(String(a[0]))?undefined:log(...a);console.warn=console.error=()=>{};
const {charla,fallos}=await import('./_varios-turnos.mjs'),src=new URL('../../src/lib/',import.meta.url).href;
const Q=await import(src+'asistente/que-se-conserva.ts');
const ultimo=async(textos,l='es')=>(await charla(ruta,textos,l)).at(-1).texto;

test('the 80 conversations: every turn says what was expected',async()=>{
 const {charlas}=JSON.parse(readFileSync(new URL('preguntas/ronda42-charlas.json',import.meta.url),'utf8'));
 assert.equal(charlas.length,80);
 for(const c of charlas){const mal=fallos(c,await charla(ruta,c.t,c.l,c.q));assert.deepEqual(mal,[],c.t.join(' | '));}
});

const PLOMERO=['ocupo un plomero en heredia'];
const CASOS=[
 // Only the place changes, in any words.
 ['en',['plumber in jaco','and what about the whole province'],/plumbing in Puntarenas/i],['es',['sodas en turrialba','cuanto cobran','y en cartago centro'],/sodas y comida típica en Cartago/i],
 // Another need, where they were looking.
 ['es',[...PLOMERO,'ok y el jardinero'],/Jardinería en Heredia/],['es',['veterinario en heredia','tambien ocupo comida para gatos'],/Tiendas de mascotas en Heredia/],
 // One of before, with a new place.
 ['es',['ocupo un electricista en limon','y un plomero','volviendo al electricista, en siquirres'],/Electricidad en Siquirres/],
 // The same thing, told better.
 ['es',['restaurantes en jaco','que sea de comida china'],/Comida china en Jacó/],
 // A job they offer, and a business of theirs.
 ['es',['ocupo un pintor en heredia','quiero contratarlo fijo para mi empresa'],/\/empleos\/publicar/],['es',['ocupo un pintor en heredia','la mia no sale, tengo una pintureria ahi'],/Registrar mi negocio/],
 // Something else after «not that»: the place stays, and what is not here is said.
 ['en',['yoga classes in dominical','not that','a surf instructor'],/do not have a category just for surf.*Sports training in Dominical/s],
 // Goodbye, and what went wrong.
 ['es',[...PLOMERO,'no, eso es todo'],/Con mucho gusto/],['en',['house cleaning in atenas','she never came and kept my deposit'],/does not handle payments/],
];
test('each part of the turn before, in other words',async()=>{for(const [l,t,re] of CASOS)assert.match(await ultimo(t,l),re,t.join(' | '));});

const NO=[
 // Said of the need they have, though it names another thing.
 ['es',['mudanzas en alajuela','ocupo q lleven refri cama y sillones'],/^(?!Reparación)/],['es',['ocupo un cerrajero','estoy en el parqueo de playa Jacó'],/^(?!Parqueos)/],['es',['un gimnasio en palmares','y si no hay de esos uno q tenga piscina'],/^(?!Limpieza de piscinas)/],
 ['es',[...PLOMERO,'mas iva'],/^(?!Asesoría)/],['es',[...PLOMERO,'y mi cel es 8888 2121'],/^(?!Reparación de celulares)/],['es',['ocupo un tutor de mate en coronado','presencial no, mejor por video'],/^(?!Audio y video)/],
 // The name of somebody.
 ['es',[...PLOMERO,'cliente Colegio Monte Verde'],/^(?!.*no encontré colegios)/s],['es',[...PLOMERO,'Condominio Las Flores'],/^(?!Guardas)/],
 // Where a move goes, and work they had.
 ['es',['ocupo mudanza','Escazú','a Jacó'],/el viaje es hasta Jacó/],['es',['cocinera','trabaje en Soda Lupita de 2020 a 2024 cocinando'],/^(?!.*\/empleos\/publicar)/s],
];
test('and what only looks like a change does not take it away',async()=>{for(const [l,t,re] of NO)assert.match(await ultimo(t,l),re,t.join(' | '));});

test('nothing before, or a long message: nothing is decided here',()=>{
 const m={tool:'buscar_opciones',input:{que:'Fontanería',lugar:'Heredia'},items:[{title:'Ana',href:'/profesionales/ana'}],vistos:[],foco:null};
 assert.equal(Q.queSeConserva('en cartago',[],null,'es'),null);assert.equal(Q.queSeConserva('en cartago '.repeat(20),[],m,'es'),null);
 assert.deepEqual(Q.queSeConserva('y por cartago que hay',['un plomero en heredia'],m,'es')?.servicio,'');
 assert.equal(Q.asiente('sí, eso'),true);assert.equal(Q.asiente('si, pero mas barato'),false);assert.equal(Q.asiente('yes?'),false);
});
