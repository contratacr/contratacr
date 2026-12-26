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

/** Fixed work that does not touch the assistant, and what it takes on the machine where the limit was set, with nothing else running. With other
 *  programs running both slow down together, so the limit moves only by what THIS takes: slower rules still fail. On a calm machine it is 60 ms. */
const TEXTO=('no digo un plomero en heredia sino un pintor de casas para el portón de mi abuela '.repeat(6)),REFERENCIA=2.4;
const referencia=()=>{const de=performance.now();let n=0;for(let i=0;i<220;i++)n+=(TEXTO+i).normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').split(' ').filter(w=>/^(?:pint|plom|port)\w*$/.test(w)).length;assert.ok(n>0);return performance.now()-de;};
const mediana=xs=>[...xs].sort((a,b)=>a-b)[Math.floor(xs.length/2)];
test('a message that repeats itself, or a long one, is answered in less than 60 ms, also with a long history',async()=>{
 const largo=p=>Array.from({length:8},(_,i)=>({role:i%2?'assistant':'user',content:p.repeat(200).slice(0,390)+i}));
 const lista={tool:'buscar_opciones',input:{que:'Plomería',lugar:'Heredia'},items:['a','b','c'].map(x=>({title:'Ana Mora '+x,subtitle:'Plomería · Heredia',href:'/profesionales/ana-'+x})),vistos:Array.from({length:60},(_,i)=>'/profesionales/v-'+i),foco:null};
 const pide=async(text,history)=>{const de=performance.now();await(await ruta.pedir({action:'propose',text,locale:'es',platform:'web',history,...(history.length?{lista}:{}),context:{surface:'asistente',contexto:'publico',path:'/asistente'}})).json();return performance.now()-de;};
 for(let i=0;i<60;i++)referencia();
 for(let i=0;i<20;i++)await pide('ocupo un plomero en heredia '+i,largo('busco '));
 for(const p of ['no digo plomero ','eso no ','y en cartago? ','soy pintor y ','en cualquier parte ','una carta ','para publicar ','not what i ','se me cae la ','hacer una reserva para ','San José '])for(const n of [60,158,219,400,1190,1500])for(const h of [[],largo(p)]){
  const texto=i=>p.repeat(400).slice(0,n-3)+' x'+i;
  if(await pide(texto(0),h)<60)continue;
  // Over it once: the median of nine, each one next to the fixed work. Never more than three times the limit.
  const ms=[],ref=[];for(let i=1;i<10;i++){ref.push(referencia());ms.push(await pide(texto(i),h));}
  const tope=60*Math.min(3,Math.max(1,mediana(ref)/REFERENCIA));
  assert.ok(mediana(ms)<tope,`${p}(${n}, history ${h.length}): median ${mediana(ms).toFixed(0)} ms, limit ${tope.toFixed(0)} ms`);
 }
});

test('the time grows with the length of the message, never faster',async()=>{
 // Four times the text: with a rule that goes back over itself it would take sixteen times. Measured in turns, so a busy machine slows both.
 const pide=async text=>{const de=performance.now();await(await ruta.pedir({action:'propose',text,locale:'es',platform:'web',history:[],context:{surface:'asistente',contexto:'publico',path:'/asistente'}})).json();return performance.now()-de;};
 for(const p of ['no digo plomero ','eso no ','soy pintor y ','not what i ','San José ']){
  const corto=[],largo=[];for(let i=0;i<9;i++){corto.push(await pide(p.repeat(400).slice(0,370)+' y'+i));largo.push(await pide(p.repeat(400).slice(0,1480)+' y'+i));}
  const veces=mediana(largo)/Math.max(1,mediana(corto));assert.ok(veces<8,`${p}: ${veces.toFixed(1)} times`);
 }
});
