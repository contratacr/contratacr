// node --test scripts/asistente/ronda_31.test.mjs — what is said about prices is what the guide shows, and four things left open in round 30. No model: its readings are repeated by hand.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
process.env.NEXT_PUBLIC_DIR_ENABLED='true';process.env.ASISTENTE_FLUJOS='';
const {rutaLocal}=await import('./_ruta-local.mjs');
let leido={},elegido={categorias:[],segura:true};
const ruta=await rutaLocal({ia:async(_m,x)=>String(x.messages?.[0]?.content??'').startsWith('Elija la categoría')?{response:JSON.stringify(elegido)}:{tool_calls:[{name:x.tools?.[0]?.function?.name??x.tools?.[0]?.name,arguments:leido}]}});
const log=console.log;console.log=(...a)=>/^\[(?:asistente|ai-assistant)\]/.test(String(a[0]))?undefined:log(...a);
const src=new URL('../../src/lib/',import.meta.url).href;
const {memoriaDelChat}=await import(src+'asistente/memoria-del-chat.ts'),{delSitio}=await import(src+'asistente/sobre-el-sitio.ts');
const {dateLabel,money,unitLabel,variesALot}=await import(src+'price-guides/format.ts'),{default:verPrecios}=await import(src+'asistente/tools/general/ver_precios.ts');
const {guides}=JSON.parse(readFileSync(new URL('price-guides/data.json',src),'utf8'));
/** Each turn: what the person writes and what the model reads in it. */
async function charla(turnos,l='es'){
 const msgs=[],salida=[];
 for(const [text,accion={accion:'otra_cosa'},cual={categorias:[],segura:true}] of turnos){
  leido=accion;elegido=cual;
  const {replies}=await (await ruta.pedir({action:'propose',text,locale:l,platform:'web',lista:memoriaDelChat(msgs),context:{surface:'asistente',contexto:'publico',path:'/asistente'},history:msgs.map(m=>({role:m.role,content:m.body}))})).json();
  msgs.push({role:'user',body:text},...replies.map(q=>({role:'assistant',body:q.text??'',items:q.items,busqueda:q.busqueda,foco:q.foco})));salida.push(replies);
 }
 return salida;
}
const precio=(servicio,trabajo,locale)=>verPrecios.propose({servicio,lugar:'',trabajo},{locale});
const fecha=(g,en)=>dateLabel(g.jobs.flatMap(j=>j.sources.map(s=>s.readOn)).sort().at(-1),en);
const fila=(j,en)=>{const o=officialInstead(j);if(o)return `• ${en?j.en:j.es}: ${officialText(o,en).toLowerCase().replace(': ',' ')} (${en?o.sourceEn:o.sourceEs})`;const m=n=>money(n,j.currency,en);return `• ${en?j.en:j.es}: ${j.low===j.high?m(j.low):en?`${m(j.low)} to ${m(j.high)}`:`de ${m(j.low)} a ${m(j.high)}`} ${unitLabel(j.unit,en)}${j.low===j.high?'':en?`; the typical price is ${m(j.typical)}`:`; el típico es ${m(j.typical)}`} (${j.count} ${en?'sources':'fuentes'})`;};

/** A job without a typical price is said as one estimate: from the lowest to the highest of ITS published prices, with VAT (owner 2026-12-28). */
const {roundPrice}=await import('../directory/service-prices/guide-rules.mjs');
// Below its official minimum a job has no estimate at all (precio_oficial.test.mjs).
const {officialInstead,officialText}=await import('../../src/lib/price-guides/guides.ts');
const montos=x=>[...x.matchAll(/[₡$]\d[\d.,]*\d/g)].map(y=>y[0]),suyosDe=(j,en)=>{const iva=(n,s)=>s.tax==='mas_iva'?n*1.13:n;return new Set([Math.min(...j.sources.map(s=>iva(s.low,s))),Math.max(...j.sources.map(s=>iva(s.high??s.low,s)))].map(n=>money(roundPrice(n,j.currency),j.currency,en)));};
const soloLoPublicado=(linea,g,en)=>{const j=g.jobs.filter(x=>x.level!=='range'&&linea.includes(en?x.en:x.es)).sort((a,b)=>b.es.length-a.es.length)[0];return !!j&&montos(linea).every(m=>suyosDe(j,en).has(m))&&!/https?:|fuente de cada|source of each/.test(linea)&&!/el típico es|the typical price is/.test(linea);};

test('every guide, in both languages: the same range, typical price, unit, sources and date as its page',async()=>{
 for(const g of guides.filter(g=>!g.jobs.filter(j=>j.level==='range'||j.why).every(officialInstead)))for(const locale of ['es','en']){
  const en=locale==='en',r=await precio(g.service,'',locale),rangos=g.jobs.filter(j=>j.level==='range').slice(0,3),filas=r.text.split('\n').filter(x=>x.startsWith('•'));
  assert.ok(r.text.includes(en?`Updated on ${fecha(g,true)}.`:`Actualizado el ${fecha(g,false)}.`),`${g.service} ${locale}: ${r.text}`);
  assert.match(r.href,/guias-de-precios/);
  // After the typical ones, up to three rows in all: the jobs whose prices are mostly from one site.
  if(rangos.length){assert.deepEqual(filas.slice(0,rangos.length),rangos.map(j=>fila(j,en)),g.service);assert.equal(filas.length,Math.min(3,rangos.length+g.jobs.filter(j=>j.why).length),g.service);for(const x of filas.slice(rangos.length))assert.ok(soloLoPublicado(x,g,en),`${g.service}: ${x}`);}
  else{for(const x of r.text.split('\n').filter(x=>montos(x).length))assert.ok(soloLoPublicado(x,g,en),`${g.service}: ${x}`);if(filas.length)assert.deepEqual(filas.map(x=>Number(/\((\d+) (?:precios publicados|published prices)\)/.exec(x)[1])),[...g.jobs].sort((a,b)=>Number(!!b.why)-Number(!!a.why)).map(j=>j.count),g.service);}
 }
});

test('every job asked by its name: its own figures, and never a typical price when the guide has none',async()=>{
 for(const g of guides)for(const j of g.jobs.filter(j=>!officialInstead(j)))for(const locale of ['es','en']){
  const en=locale==='en',{text}=await precio(g.service,en?j.en:j.es,locale),nombre=en?j.en:j.es;
  assert.ok(text.includes(nombre),`${j.id} ${locale}: ${text}`);
  if(j.level==='range')assert.ok(text.split('\n').includes(fila(j,en)),`${j.id} ${locale}: ${text}`);
  const suyos=new Set(g.jobs.filter(x=>x.level==='range').map(x=>fila(x,en)));
  for(const linea of text.split('\n').filter(x=>/[₡$]\d/.test(x)))assert.ok(suyos.has(linea)||soloLoPublicado(linea,g,en),`${j.id} ${locale}: ${linea}`);
 }
});

test('prices that go from one to three times or more are said to vary a lot, and the others are not',async()=>{
 for(const g of guides){const r=await precio(g.service,'','es'),mucho=g.jobs.filter(j=>j.level==='range').slice(0,3).some(variesALot);assert.equal(/varían mucho/.test(r.text),mucho,g.service);}
});

test('a service with no guide says so, without an amount',async()=>{
 for(const l of ['es','en']){const {text,href}=await precio('topografia','',l);assert.match(text,l==='en'?/do not have a published price/:/^No tengo un precio publicado/);assert.doesNotMatch(text,/[₡$]\d/);assert.ok(!href);}
});

test('correcting only the place keeps the kind of food, even if the model names restaurants in general',async()=>{
 const general=[{accion:'buscar',servicio:'restaurante',zona:'Grecia'},{categorias:['Restaurantes'],segura:true}];
 const [uno,dos]=await charla([['un restaurante de carnes en San Carlos',{accion:'buscar',servicio:'carnes y parrilla',zona:'San Carlos'},{categorias:['Restaurantes'],segura:true}],['ay no perdón, por Grecia, es que ya no vive allá',...general]]);
 assert.match(uno[0].text,/Carnes y parrilla en San Carlos/);assert.match(dos[0].text,/carnes y parrilla en Grecia/i);
 const [,otra]=await charla([['mariscos en Puntarenas'],['mejor cualquier restaurante en Grecia',...general]]);
 assert.doesNotMatch(otra[0].text,/Mariscos/);
});

test('a correction of the place needs no model, and a question or another need is not one',async()=>{
 const nada={accion:'no_claro'},[,dos]=await charla([['mariscos en Puntarenas'],['ay no perdón, por Grecia, es que ya no vive allá',nada]]);
 assert.match(dos[0].text,/mariscos en Grecia/i);
 const [,en]=await charla([['sushi in Heredia'],['oh sorry, in Escazu, she moved last year',nada]],'en');assert.match(en[0].text,/sushi in Escazú/i);
 const {accionPorReglas}=await import(src+'asistente/interpretar.ts'),m={tool:'buscar_opciones',input:{que:'Mariscos',lugar:'Puntarenas'},items:[{title:'Uno',href:'/negocios/uno'},{title:'Dos',href:'/negocios/dos'}],vistos:['/negocios/uno'],foco:''};
 for(const t of ['perdón, un plomero en Grecia','perdón, el de Grecia no contesta','disculpe, ¿el segundo queda en Grecia?'])assert.notEqual(accionPorReglas(t,m)?.lugar,'Grecia',t);
});

test('a price asked in other words, and a position without the rest of the sentence',async()=>{
 for(const t of ['cuanto me puede cobrar un contador por mes','cuánto podría costar un contador al mes'])assert.match((await charla([[t]]))[0][0].text,/Contabilidad mensual.*\(2 precios publicados\)/,t);
 for(const [t,l,x] of [["any place hiring cooks around heredia? that's what i do",'en','jobs for "cook" in Heredia'],['contratan cocineros en Heredia? es lo que hago','es','empleos de "cocineros" en Heredia']])assert.ok((await charla([[t]],l))[0][0].text.includes(x),t);
});

test('someone uses what is mine: report it or write to support, never the answer of a lost account',async()=>{
 for(const [t,l] of [['alguien usa mis fotos','es'],['hay un tipo ahí en la página q puso fotos de trabajos míos como si los hubiera hecho él','es'],['otro perfil tiene mi logo','es'],['alguien se hace pasar por mí','es'],['someone is using my photos','en'],['another profile stole my pictures','en']]){
  const [[r]]=await charla([[t,{accion:'pregunta_contratacr',sobre:'entrar'}]],l);
  assert.match(r.text,l==='en'?/"Report"/:/"Reportar"/,t);assert.match(r.href,/\/soporte$/,t);
 }
 for(const t of ['ocupo alguien que me edite mis fotos','cómo cambio mis fotos','busco alguien que use mis fotos para un álbum','alguien que tome fotos de mi negocio','me robaron las fotos del celular','el fotógrafo tiene mis fotos y no me las entrega','I need someone to take my photos','someone took photos of my wedding'])assert.ok(!delSitio(t).temas.includes('usa_lo_mio'),t);
});

test('one more detail and nothing else is said back before asking where',async()=>{
 for(const [a,b,l,x] of [['necesito un carpintero','es de madera','es','Anotado: "es de madera". ¿En qué provincia o cantón es?'],['I need a carpenter','it is made of wood','en','Noted: "it is made of wood". In which province or canton?']]){
  const [,[r]]=await charla([[a],[b,{accion:'agrega_detalle'}]],l);assert.equal(r.text,x);assert.ok(r.chips.length>=7);
 }
 // Asked once: the second detail does not ask for the place again.
 const [,,[r]]=await charla([['necesito un carpintero'],['es de madera',{accion:'agrega_detalle'}],['mide dos metros',{accion:'agrega_detalle'}]]);
 assert.doesNotMatch(r.text,/provincia/);
});

test('in English the position is said in English, in whichever language the model named it',async()=>{
 for(const [t,puesto,dice] of [['any place hiring cooks, that is what I do','cocinero','cook'],['I want to work waiting tables','salonero','waiter'],['looking for work watching a building at night','guarda de seguridad','security guard']]){
  const [[r]]=await charla([[t,{accion:'buscar_empleo',servicio:puesto}]],'en');
  assert.match(r.text,new RegExp(`jobs for "${dice}"`),t);assert.doesNotMatch(r.text,new RegExp(puesto),t);
 }
 const [[r]]=await charla([['busco trabajo de cocinera',{accion:'buscar_empleo',servicio:'cocinera'}]]);assert.match(r.text,/empleos de "cocinera"/);
});
