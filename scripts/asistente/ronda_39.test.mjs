// Run: node --test scripts/asistente/ronda_39.test.mjs
// A kind of business is named and something else is wanted: the service for it, premises, a job, a table. No model, no database.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
process.env.NEXT_PUBLIC_DIR_ENABLED='true';process.env.DIR_ENABLED='true';process.env.PRO_ENABLED='true';process.env.ASISTENTE_COTIZACIONES='on';process.env.ASISTENTE_FLUJOS='';
const {rutaLocal}=await import('./_ruta-local.mjs');
const ruta=await rutaLocal({guiada:true,ia:async()=>{ruta.contadas++;throw new Error('no model here');}});ruta.contadas=0;
const N=await import('./_negocios.mjs'),{cargar}=await import('./_carga.mjs');
const log=console.log;console.log=(...a)=>/^\[(?:asistente|ai-assistant)\]/.test(String(a[0]))?undefined:log(...a);console.warn=console.error=()=>{};
const dice=(q,t,l='es')=>N.conNegocio(q,()=>N.preguntar(ruta,{t,l,c:'publico'}));
const {preguntas}=JSON.parse(readFileSync(new URL('preguntas/ronda39-negocios.json',import.meta.url),'utf8'));
// Categories approved after the list in the code: without a database they are not there.
const SOLO_EN_LA_BASE=/^(?:rotulos|signs|refrigeracion|refrigeration repair|uniformes \/ costura|equipo refrigeracion|muebles.*|equipo de gimnasio|cafe \/ proveedor|electricista \/ ingeniero|equipo de barberia|barber equipment|cortinas|asesoria de negocios|salones de eventos)$/;
const llano=t=>t.normalize('NFD').replace(/\p{M}/gu,'');
const dicho=r=>r.replies.map(x=>[x.text,x.href,...(x.items??[]).map(i=>`${i.title}→${i.href}`)].join(' ')).join(' ');

test('155 mensajes que nombran un negocio y quieren otra cosa: lo que piden, sin una pantalla equivocada',async()=>{
 const mal=[];
 for(const {t,l,g,e} of preguntas){
  if(SOLO_EN_LA_BASE.test(llano(g)))continue;
  const r=await dice('visita',t,l);assert.equal(r.estado,200,t);
  if(!new RegExp(e,'i').test(dicho(r)))mal.push(`${t} (${g}) => ${dicho(r).slice(0,120)}`);
 }
 assert.deepEqual(mal,[]);
});
test('lo que no existe se dice, y nunca abre algo ya escrito',async()=>{
 for(const [t,l] of [['local para poner una barbería','es'],['commercial space to open a cafe','en']])assert.match(dicho(await dice('visita',t,l)),/no tiene una lista de locales|has no list of premises/,t);
 for(const [t,l] of [['traspaso de una pulperia','es'],['buy an existing bar business','en']])assert.match(dicho(await dice('visita',t,l)),/negocios en venta|businesses for sale/,t);
 assert.match(dicho(await dice('visita','un horno para pizzeria')),/no tiene una categoría de equipo/);
 const r=await dice('visita','busco muchacha que atienda la pulpería');assert.match(JSON.stringify(r.replies),/"\/empleos\/publicar"/);
});
test('un pariente que administra el negocio va a soporte; quien busca una soda la recibe',async()=>{
 for(const q of ['visita','soda'])assert.match(dicho(await dice(q,'quiero que mi hermano pueda administrar la soda')),/\/soporte/,q);
 assert.match(dicho(await dice('soda','busco una soda en Grecia')),/\/restaurantes\?/);
});
test('lo que se parece y no es: sigue siendo la búsqueda de siempre',async()=>{
 for(const [t,l,va] of [['hotel para trabajar remoto unos dias','es',/\/hospedaje/],['carpintero que haga una mesa para 6 personas','es',/carpinteria/],['contrato de alquiler para un local, abogado','es',/legal/],['remodelar mi casa para poner una soda','es',/remodelacion/],
  ['quiero registrar mi soda','es',/registro\/profesional/],['help me clean my shop','en',/limpieza/],['restaurant near a hotel in tamarindo','en',/\/restaurantes/],['necesito una enfermera para mi mama','es',/enfermeria/],['equipo de sonido para un bar','es',/dj-sonido/]])assert.match(dicho(await dice('visita',t,l)),va,t);
});
test('lo que se cuenta para un currículum o un cliente conserva el negocio',async()=>{
 const {sinElNegocio}=await cargar(new URL('../../',import.meta.url),{})('lib/asistente/para-un-negocio.ts');
 for(const t of ['es para la carnicería de don Álvaro, limpieza','trabajé de pintor en un hotel','en la optica fueron 2 años','restaurantes en Heredia','fotos de restaurantes','comer en un hotel'])assert.equal(sinElNegocio(t),t);
 assert.equal(sinElNegocio('contador para una ferretería'),'contador');assert.equal(sinElNegocio('the sink in my cafe is leaking'),'the sink is leaking');
});
