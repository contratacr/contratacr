// The assistant only guides (25-Dec-2026): it builds no document and fills no form. It gives the button to the manual tool, empty.
process.env.ASISTENTE_FLUJOS='';
process.env.ASISTENTE_COTIZACIONES='on';
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
const ruta=await (await import('./_ruta-local.mjs')).rutaLocal({ia:async()=>({response:'{}'})});
const base={platform:'web',context:{surface:'asistente',contexto:'publico',path:'/asistente'},history:[]};
const dice=async(text,x={})=>(await ruta.pedir({action:'propose',...base,locale:'es',text,...x})).json();
/** The address without language, query and account: there is a page for it. */
const existe=href=>{const r=href.replace(/^\/en(?=\/)/,'').split('?')[0].split('/').filter(Boolean);
 return ['',...r.slice(1).map(()=>'')].length>0&&existsSync(new URL(`../../src/app/[locale]/${r.join('/')}/page.tsx`,import.meta.url))||r.length===1&&existsSync(new URL(`../../src/app/[locale]/(lista)/${r[0]}/page.tsx`,import.meta.url))||existsSync(new URL(`../../src/app/[locale]/${r[0]}/(lista)/page.tsx`,import.meta.url))&&r.length===1;};

const CASOS=[
 ['es','Hacer una cotización','/cotizar'],
 ['es','hágame una proforma para doña Ana Mora, pintar la sala 40 mil','/cotizar'],
 ['en','Make a quote for John Smith, two doors at 25000 each','/en/cotizar'],
 ['es','Hacer mi currículum, soy Marta y cuidé a una señora tres años','/dashboard/profesional?tab=cv&nuevo=1'],
 ['en','write my resume','/en/dashboard/profesional?tab=cv&nuevo=1'],
 ['es','escríbame una carta de presentación para recepcionista','/dashboard/profesional?tab=carta&nuevo=1'],
 ['es','quiero publicar un empleo de cajera','/empleos/publicar'],
 ['es','publicar una promoción 2x1 en cortes','/promociones/publicar'],
 ['es','publicar una solicitud para pintar mi casa','/publicar-solicitud'],
];
for(const [locale,text,href] of CASOS)test(`only the button: ${text}`,async()=>{
 const j=await dice(text,{locale}),r=j.replies.at(-1);
 assert.equal(j.replies.length,1);assert.equal(r.kind,'answer');assert.equal(r.href,href);assert.ok(r.ctaLabel);assert.ok(!r.flujo&&!r.card);
 // Nothing the person said is repeated, carried in the address or filled anywhere.
 assert.doesNotMatch(r.text+r.href,/Ana|Mora|40|Smith|25|Marta|señora|recepcionista|cajera|2x1|sala/i);
 assert.ok(r.text.split(/[.:?!]\s/).length<=3,'one or two sentences');
});
test('every address given is a page of the site',async()=>{
 const {laHerramienta}=await import('../../src/lib/asistente/a-la-herramienta.ts');
 for(const id of ['hacer_cotizacion','hacer_cv','hacer_carta','redactar_cv','redactar_carta','redactar_resena','configurar_perfil','crear_solicitud','pedir_cotizacion','publicar_empleo','publicar_promocion','postularme','enviar_propuesta','cambiar_precio','agregar_servicio','cambiar_horario','cambiar_zonas','favorito','caso_soporte'])
  for(const locale of ['es','en']){const r=laHerramienta(id,{locale,user:null});assert.ok(existe(r.href),`${id}: ${r.href}`);assert.ok(r.text&&r.ctaLabel);}
});
test('a form left open in the chat is over: the message is a normal one and nothing is built',async()=>{
 const j=await dice('y transporte 15 mil',{flujo:{id:'hacer_cotizacion',datos:{},campo:'lineas',omitidos:[]}});
 assert.equal(j.finDeFlujo,true);assert.ok(j.replies.every(r=>!r.flujo&&!r.card));
 const busca=await dice('busco un plomero en Heredia',{flujo:{id:'hacer_cv',datos:{},campo:'puesto',omitidos:[]}});
 assert.equal(busca.finDeFlujo,true);assert.ok(busca.replies.some(r=>r.professionals?.length||r.href?.startsWith('/servicios')||r.items?.length));
});
test('a summary of before cannot be confirmed; it sends to the tool',async()=>{
 ruta.llamadas.length=0;globalThis.__asistente.user={id:'00000000-0000-4000-8000-000000000001'};
 try{const r=await (await ruta.pedir({action:'confirm',card:{tool:'hacer_cv',input:{datos:{}}},locale:'es',platform:'web'})).json();
  assert.equal(r.ok,false);assert.equal(r.href,'/dashboard/profesional?tab=cv&nuevo=1');
 }finally{globalThis.__asistente.user=null;}
});
test('not understood: it says so and offers three places, never a guess',()=>{
 const es=JSON.parse(readFileSync(new URL('../../messages/es.json',import.meta.url),'utf8')).asistenteApi;
 assert.match(es.noEntendiOpciones,/No le entendí/);assert.ok(es.opcionBuscar&&es.opcionSolicitud&&es.opcionSoporte);
});
test('inside the tools there is no «with the assistant» choice',async()=>{
 const lee=f=>readFileSync(new URL(`../../src/${f}`,import.meta.url),'utf8');
 assert.match(lee('lib/asistente/en-herramientas.ts'),/HACERLO_CON_EL_ASISTENTE: boolean = false/);
 for(const f of ['components/dashboard/cv-empezar.tsx','components/quotes/quotes-section.tsx','app/[locale]/cotizar/page.tsx','components/dashboard/cv-builder.tsx','components/dashboard/cv-asistente.tsx'])assert.match(lee(f),/HACERLO_CON_EL_ASISTENTE &&/,f);
});
const tras=async(mensajes,locale='es')=>{const history=[];let j;
 for(const text of mensajes){j=await dice(text,{locale,history:[...history]});history.push({role:'user',content:text},...j.replies.map(r=>({role:'assistant',content:r.text??''})));}
 return j.replies.at(-1);};
test('still dictating after the button: the button again, never a search',async()=>{
 for(const [mensajes,href,locale] of [
  [['ocupo una proforma para la señora Xinia Mora','pintura de sala 120 mil y resane 30 mil','le hago un descuento del 10 por ciento por ser clienta frecuente'],'/cotizar'],
  [['quiero hacer mi hoja de vida','soy Alexander Rojas, he sido peon de construccion del 2019 al 2022 y tengo noveno año'],'/dashboard/profesional?tab=cv&nuevo=1'],
 ]){const r=await tras(mensajes,locale);assert.equal(r.href,href,mensajes.at(-1));assert.ok(!r.items?.length&&!r.professionals?.length);assert.doesNotMatch(r.text,/Xinia|Alexander/);
  /* Since round 56: clear amounts are added up, and nothing is written for them. */if(href==='/cotizar')assert.match(r.text,/₡120\.000 \+ ₡30\.000 = ₡150\.000[^]*₡135\.000/);
  /* Since round 64 the second message is added up too, so the note goes there and is not repeated in the answer right after it. */if(href==='/cotizar'){const dos=await tras(mensajes.slice(0,2),locale);assert.equal(dos.href,href);assert.match(dos.text,/₡120\.000 \+ ₡30\.000 = ₡150\.000[^]*aquí no los anoto/);}}
 // A new need after the button is a new need.
 assert.ok((await tras(['quiero hacer mi hoja de vida','ocupo un plomero en Heredia'])).href.startsWith('/profesionales/'));
});
test('a charge told after a greeting is asked whose it is, not searched',async()=>{
 const r=await tras(['hola buenas tardes','apunteme ahi chapia del lote de doña Flor Quesada 28000']);
 assert.equal(r.kind,'question');assert.equal(r.chips.length,2);
});
test('«me cobraron tanto por…» asks about the price, with the published ones and no other amount',async()=>{
 const r=(await dice('un mae me cobro 60000 por destaquear un fregadero sera que me vio la cara')).replies.at(-1);
 assert.match(r.href??'',/^\/guias-de-precios/);assert.doesNotMatch(r.text,/abogado|60/);
});
test('an adverb is not the thing whose price is asked',async()=>{
 const r=(await dice('how much does a house cleaning usually cost in Costa Rica?',{locale:'en'})).replies.at(-1);
 assert.doesNotMatch(r.text,/usually/);
});
test('a need said right after the button is a need, not more of the document',async()=>{
 for(const [locale,abre,textos] of [
  ['es','Hacer mi currículum',['tengo una fuga en el baño','tengo 50 mil para pintar la casa','se me daño la refri']],
  ['es','Hacer una cotización',['tengo 50 mil para pintar la casa','tengo una fuga en el baño']],
  ['en','write a cover letter',['I have a leaking pipe','I have 50000 to paint my house']],
  ['en','make a quote',['I have 50000 to paint my house','my fridge broke']],
 ])for(const t of textos){const r=await tras([abre,t],locale);assert.doesNotMatch(r.href??'',/cotizar|tab=(cv|carta)/,`${abre} -> ${t}`);}
});
test('details with «como 65 mil» and the details of a job post stay with their tool',async()=>{
 assert.equal((await tras(['necesito hacerle una cotización a una doña','son 2 cuartos, mano de obra 180 mil y la pintura como 65 mil, ella se llama Marta'])).href,'/cotizar');
 assert.equal((await tras(['I want to post a job opening, I need a part time gardener','weekends only, in Atenas, paying 2500 colones an hour'],'en')).href,'/en/empleos/publicar');
});
test('«cómo hago para cambiar mi horario» is the same request',async()=>{
 assert.match((await dice('mae como hago para cambiar el horario de mi negocio?')).replies.at(-1).href??'',/focus=hours/);
});
test('the new hours said after the button stay with the button',async()=>{
 assert.match((await tras(['como hago para cambiar el horario de mi negocio?','ahora los sábados abrimos de 8 a 12 nada más'])).href??'',/focus=hours/);
});
