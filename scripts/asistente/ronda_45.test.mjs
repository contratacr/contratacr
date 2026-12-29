// node --test scripts/asistente/ronda_45.test.mjs
// Round 45: a list only of who does that work, and what was understood is checked against the words. By rules only.
import test from 'node:test';
import assert from 'node:assert/strict';
process.env.NEXT_PUBLIC_DIR_ENABLED='true';process.env.DIR_ENABLED='true';process.env.PRO_ENABLED='true';process.env.ASISTENTE_COTIZACIONES='on';process.env.ASISTENTE_FLUJOS='';
const {rutaLocal}=await import('./_ruta-local.mjs');
/** What the reader of categories would choose, when a test needs it. */
let elige=null;
const ruta=await rutaLocal({guiada:true,ia:async(_,x)=>{if(!elige||x.tools)throw new Error('no model');return {response:JSON.stringify(elige)};}});
const log=console.log;console.log=(...a)=>/^\[(?:asistente|ai-assistant)\]/.test(String(a[0]))?undefined:log(...a);console.warn=console.error=()=>{};
const {charla}=await import('./_varios-turnos.mjs'),src=new URL('../../src/lib/asistente/',import.meta.url).href;
const {cabe,queHacer}=await import(src+'cabe.ts'),{comprobar,deSuSolicitud}=await import(src+'comprobar.ts'),{noQuiereVirtual}=await import(src+'a-distancia.ts'),{pideDia}=await import(src+'dias.ts'),{completar}=await import(src+'completar.ts');
const turnos=async(textos,l='es')=>(await charla(ruta,textos,l)).map(x=>x.texto);

test('the action and the thing have to fit the category',()=>{
 for(const [que,text,antes] of [['Clases de música','quien me afina una guitarra'],['Clases de música','en Heredia',['ocupo arreglar un violín']],['Spa','my surfboard is broken, who can fix it'],['Gimnasios','donde alquilo una tabla de surf'],
  ['Mecánica de bicicletas','anyone who repairs kayaks'],['Alquiler de vehículos','where can I rent a tent'],['Fumigación','hay una culebra en el patio']])
  assert.equal(cabe(que,text,antes??[],/\b(?:my|who|where|anyone)\b/.test(text)?'en':'es'),false,`${que}: ${text}`);
 for(const [que,text,antes] of [['Clases de música','clases de guitarra'],['Clases de música','quiero aprender a afinar un piano'],['Mecánica de bicicletas','se me quebró la bici'],['Mecánica de bicicletas','en Santa Ana',['se me quebró la bici']],['Alquiler de vehículos','quiero alquilar un carro'],
  ['Restaurantes','mi carro se quebró, donde hay un restaurante'],['Fontanería','alquilo una casa y se tapó el fregadero'],['Fumigación','hay cucarachas'],['Gimnasios','un gimnasio en Heredia'],['Reparación de celulares','se me quebró la pantalla'],['Electricidad','the rental has no power']])
  assert.equal(cabe(que,text,antes??[],/\bthe\b/.test(text)?'en':'es'),true,`${que}: ${text}`);
 // The reader wrote the job: it only counts against.
 assert.equal(cabe('Clases de música','mi piano suena horrible',[],'es','reparar el piano'),false);
 assert.deepEqual([...queHacer('un restaurante para celebrar')],[]);
});

const M={tool:'buscar_opciones',input:{que:'Fontanería',lugar:'Heredia'},items:[{title:'Uno Dos',href:'/profesionales/uno'},{title:'Tres Cuatro',href:'/profesionales/tres'}],vistos:['/profesionales/uno'],foco:null};
test('what was understood is checked against the words',()=>{
 const c=(a,t,m=M,antes=[],leida=true)=>comprobar(a,t,m,antes,leida);
 // «More» needs somebody asking for others: the rules leave it to the model, and the model is corrected.
 assert.equal(c({a:'mas'},'does that change anything for my neighbour?',M,[],false)?.a??null,null);
 assert.equal(c({a:'mas'},'eso cambia el trabajo?').a,'pregunta_a_todos');
 assert.equal(c({a:'mas'},'hay otros?').a,'mas');assert.equal(c({a:'detalle',n:0,tema:'telefono'},'ya los llamé, otra opción').a,'mas');
 // A day is not this moment, and one of them has its own hours.
 assert.equal(c({a:'abierto'},'que abra los sábados').a,'dia');assert.equal(c({a:'abierto'},'cual está abierto ahora').a,'abierto');assert.deepEqual(c({a:'pregunta_a_todos'},'el segundo atiende los domingos?'),{a:'detalle',n:2,tema:'horario'});
 // The ratings are on screen.
 assert.equal(c({a:'pregunta_a_todos'},'tienen reseñas?').a,'mejor');
 // The account only if it is named.
 const pub=['quiero publicar una solicitud'];
 assert.deepEqual(c({a:'sitio',tema:'eliminar_cuenta'},'y cómo la borro después',null,pub),{a:'sitio',tema:'cerrar'});
 assert.equal(c({a:'sitio',tema:'eliminar_cuenta'},'cómo borro mi cuenta',null,pub).tema,'eliminar_cuenta');
 assert.deepEqual(c({a:'fija',tema:'ccr_datos'},'where do they end up',null,['can I bookmark places I like']),{a:'sitio',tema:'favoritos'});
 assert.equal(c({a:'fija',tema:'ccr_datos'},'quién ve mi teléfono',null).tema,'ccr_datos');
});
test('the request, a video call and a day are read by their words',()=>{
 assert.equal(deSuSolicitud('la puedo quitar luego?',['publiqué lo del techo']),'cerrar');assert.equal(deSuSolicitud('cómo la edito',['voy a publicar una solicitud']),'editar_solicitud');
 for(const x of ['cómo la quito','quito la reseña'])assert.equal(deSuSolicitud(x,['busco un pintor']),null);assert.equal(deSuSolicitud('cancelar la cita',['publiqué una solicitud']),null);
 for(const x of ['presencial, nada de virtual','not online please','virtual no me sirve','en persona'])assert.equal(noQuiereVirtual(x),true,x);
 for(const x of ['virtual o presencial','mejor virtual','no importa donde, virtual'])assert.equal(noQuiereVirtual(x),false,x);
 assert.equal(pideDia('que abra el domingo'),true);assert.equal(pideDia('está abierto ahora'),false);assert.equal(pideDia('mudanza para el domingo'),false);
});
test('the district stays when only its province is said',()=>{
 assert.equal(completar('the Heredia one, not Escazú',['plumber in San Rafael'],'en'),'plumber in San Rafael, Heredia');assert.equal(completar('no, el de Poás',['pintor en San Pedro'],'es'),'pintor en San Pedro, Poás');
 assert.match(completar('la de Heredia',['dentista en Santa Bárbara'],'es'),/^en santa barbara$/i);assert.equal(completar('en Heredia',['dentista en Santa Bárbara'],'es'),'en Heredia');
});

test('nobody does it: said once, the place is kept and no price of another job',async()=>{
 elige={causa:'',trabajo:'reparar una guitarra',categorias:['Clases de música'],segura:true};
 const r=await turnos(['quien repara guitarras acústicas','en Cartago','cuánto cobran','clases de guitarra']);elige=null;
 assert.match(r[0],/No encontré en ContrataCR una categoría que haga justo eso.*Publicar una solicitud/s);assert.match(r[1],/^Anotado: Cartago\./);assert.match(r[2],/^No tengo precios publicados de ese trabajo/);assert.match(r[3],/^Clases de música en (?:todo Costa Rica|Cartago)/);
});
test('when the word of the rules does not fit, the whole list is read before saying so',async()=>{
 elige={causa:'',trabajo:'vender un piano',categorias:['Instrumentos musicales'],segura:true};
 const r=await turnos(['donde compro un piano','en San José']);elige=null;
 assert.match(r[0],/^(?:No sé si lo tienen[^\n]*\n)?Instrumentos musicales/);assert.match(r[1],/^Instrumentos musicales en San José/);
});
const CASOS=[
 ['es',['plomero en San Rafael','el de Heredia, no el de Alajuela'],/San Rafael, Heredia/],['es',['ferretería en Liberia','abre los domingos alguna?'],/^No puedo filtrar la lista por día/],
 ['en',['plumber in Escazu','any reviews?'],/★|reviews/],['es',['quiero publicar una solicitud','cómo la borro si ya no la ocupo'],/Cerrar solicitud/],
 ['en',['do I need to sign up to save a place?'],/tap "Save"/],['es',['cómo guardo un negocio','y dónde los veo'],/Mis favoritos/],['es',['pizzería sin gluten en Heredia'],/dieta|\?/],
 ['en',['dentist open on sunday in Liberia'],/by day/],
];
test('each mechanism, in other words',async()=>{for(const [l,t,re] of CASOS)assert.match((await turnos(t,l)).at(-1),re,t.join(' | '));});
