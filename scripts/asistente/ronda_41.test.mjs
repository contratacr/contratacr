// node --test scripts/asistente/ronda_41.test.mjs
// Round 41: conversations of 2 to 5 turns, by rules only. What was expected was written before seeing any answer.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
process.env.NEXT_PUBLIC_DIR_ENABLED='true';process.env.DIR_ENABLED='true';process.env.PRO_ENABLED='true';process.env.ASISTENTE_COTIZACIONES='on';process.env.ASISTENTE_FLUJOS='';
const {rutaLocal}=await import('./_ruta-local.mjs');
const ruta=await rutaLocal({guiada:true,ia:async()=>{throw new Error('no model in this test');}});
const log=console.log;console.log=(...a)=>/^\[(?:asistente|ai-assistant)\]/.test(String(a[0]))?undefined:log(...a);console.warn=console.error=()=>{};
const {charla,fallos}=await import('./_varios-turnos.mjs'),src=new URL('../../src/lib/',import.meta.url).href;
const C=await import(src+'asistente/correccion.ts');
const ultimo=async(textos,l='es')=>(await charla(ruta,textos,l)).at(-1).texto;

test('the 40 conversations: every turn says what was expected',async()=>{
 const {charlas}=JSON.parse(readFileSync(new URL('preguntas/ronda41-charlas.json',import.meta.url),'utf8'));
 assert.equal(charlas.length,40);
 for(const c of charlas){const mal=fallos(c,await charla(ruta,c.t,c.l,c.q));assert.deepEqual(mal,[],c.t.join(' | '));}
});

const PLOMERO=['ocupo un plomero en heredia'],PLUMBER=['i need a plumber in heredia'];
const CASOS=[
 // Taking something back: the need, or only the place.
 ['es',[...PLOMERO,'no digo un pintor'],/Pintura en Heredia/],['es',[...PLOMERO,'perdon no era heredia era alajuela'],/plomería en Alajuela/i],
 ['en',[...PLUMBER,'sorry not heredia, alajuela'],/plumbing in Alajuela/i],['es',[...PLOMERO,'eso no era'],/no es eso/],
 // «No sé inglés» is about the person, and «una cámara de una soda» is the same fridge told better.
 ['es',['la refri dejo de enfriar','no es refri de casa, es una camara de una soda'],/^(?!.*Cámaras de seguridad)/s],
 // More of them, several of them.
 ['es',[...PLOMERO,'ninguno'],/^(?!.*No le entendí)/s],['es',[...PLOMERO,'los dos primeros'],/¿De cuál\?/],
 // Only the part that changes.
 ['es',['quiero un curriculum','no, una carta'],/tab=carta/],['es',['quiero registrarme','como negocio'],/Registrar mi negocio/],['es',['busco trabajo','soy cocinero'],/(?:empleos de "cocinero"|\/empleos)/],
 // Who turns out to offer.
 ['es',['soy pintor'],/registro\/profesional.*Ver solicitudes de pintura.*Buscar pintura/s],['en',['i am a plumber'],/registro\/profesional/],['es',[...PLOMERO,'soy plomero'],/registro\/profesional/],
 ['es',['tengo una soda en cartago'],/Registrar mi negocio/],['es',['quiero mas clientes'],/registro\/profesional/],['es',['soy pintor','Ver solicitudes de pintura'],/solicitudes de pintura/],
 ['es',['busco trabajo de mesero en jaco','no, yo soy el dueño, ocupo contratar uno'],/\/empleos\/publicar/],
 // The page that fails is for support, and a web page of theirs is a job for someone.
 ['es',['no me carga la pagina'],/\/soporte/],['es',['se me cae la app'],/\/soporte/],
 // What it costs to post, after a search.
 ['es',[...PLOMERO,'ok, y para publicar cuanto cobran?'],/gratis/],
 // The two that round 40 left open.
 ['es',['quien le lleva la contabilidad a una soda'],/Contabilidad y finanzas/],['es',['quiero hacer una reserva para el sábado en un restaurante'],/\/restaurantes/],
];
test('each cause, in the words of the conversations and in others',async()=>{for(const [l,t,re] of CASOS)assert.match(await ultimo(t,l),re,t.join(' | '));});

const NO=[
 ['es',['soy pintor y ocupo un electricista'],/Electricidad/],['es',['soy mama soltera'],/^(?!.*registro\/profesional)/s],['en',['we are in Santa Teresa, no car'],/^(?!.*registro\/profesional)/s],
 ['es',['ocupo que me hagan una pagina web'],/^(?!.*\/soporte)/s],['es',[...PLOMERO,'cuanto cobran?'],/^(?!.*Buscar, contactar, publicar)/s],
];
test('and what looks like them stays as it was',async()=>{for(const [l,t,re] of NO)assert.match(await ultimo(t,l),re,t.join(' | '));});

test('what takes nothing back is left as it was written',()=>{
 const m={tool:'buscar_opciones',input:{que:'Plomería',lugar:'Heredia'},items:[],vistos:[],foco:null};
 for(const t of ['no se ingles','no tengo carro','es para una casa vieja','no','no es de casa, es de una soda'])assert.equal(C.loQueQuiereDecir(t,'es',m),t);
 assert.equal(C.noEraEso("that's it"),false);assert.equal(C.noEraEso('eso no era'),true);
 assert.equal(C.sinZona('virtual',{...m,input:{que:'Comida española',lugar:''}}),null);assert.equal(C.sinZona('en todo el pais',m)?.pais,true);
});

test('a message that repeats itself, or a long one, is answered in less than 60 ms, also with a long history',async()=>{
 const largo=p=>Array.from({length:8},(_,i)=>({role:i%2?'assistant':'user',content:p.repeat(200).slice(0,390)+i}));
 const lista={tool:'buscar_opciones',input:{que:'Plomería',lugar:'Heredia'},items:['a','b','c'].map(x=>({title:'Ana Mora '+x,subtitle:'Plomería · Heredia',href:'/profesionales/ana-'+x})),vistos:Array.from({length:60},(_,i)=>'/profesionales/v-'+i),foco:null};
 const pide=async(text,history)=>{const de=performance.now();await(await ruta.pedir({action:'propose',text,locale:'es',platform:'web',history,...(history.length?{lista}:{}),context:{surface:'asistente',contexto:'publico',path:'/asistente'}})).json();return performance.now()-de;};
 for(let i=0;i<20;i++)await pide('ocupo un plomero en heredia '+i,largo('busco '));
 for(const p of ['no digo plomero ','eso no ','y en cartago? ','soy pintor y ','en cualquier parte ','una carta ','para publicar ','not what i ','se me cae la ','hacer una reserva para ','San José '])for(const n of [60,158,219,400,1190,1500])for(const h of [[],largo(p)]){
  let ms=Infinity;for(let i=0;i<6&&ms>=60;i++)ms=Math.min(ms,await pide(p.repeat(400).slice(0,n-3)+' x'+i,h));
  assert.ok(ms<60,`${p}(${n}, history ${h.length}): ${ms.toFixed(0)} ms`);
 }
});
