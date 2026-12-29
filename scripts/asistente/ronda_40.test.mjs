// node --test scripts/asistente/ronda_40.test.mjs
// The price guides of round 40, asked without the model, and the phrases that round 39 left open. Any call to the model fails the test.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
process.env.NEXT_PUBLIC_DIR_ENABLED='true';process.env.DIR_ENABLED='true';process.env.PRO_ENABLED='true';process.env.ASISTENTE_COTIZACIONES='on';process.env.ASISTENTE_FLUJOS='';
const {rutaLocal}=await import('./_ruta-local.mjs');
let llamadas=0;
const ruta=await rutaLocal({guiada:true,ia:async()=>{llamadas++;throw new Error('no model in this test');}});
const log=console.log;console.log=(...a)=>/^\[(?:asistente|ai-assistant)\]/.test(String(a[0]))?undefined:log(...a);console.warn=console.error=()=>{};
const N=await import('./_negocios.mjs'),src=new URL('../../src/lib/',import.meta.url).href,{money}=await import(src+'price-guides/format.ts');
const {guides}=JSON.parse(readFileSync(new URL('price-guides/data.json',src),'utf8'));
const trabajoDe=(s,id)=>trabajo(s,id),trabajo=(s,id)=>guides.find(g=>g.service===s).jobs.find(j=>j.id===id);
const dice=(t,l='es')=>N.conNegocio('visita',()=>N.preguntar(ruta,{t,l,c:'publico'}));
const texto=async(t,l)=>{llamadas=0;const r=await dice(t,l);assert.equal(llamadas,0,`${t}: asked the model`);return r.replies[0];};
const PRECIOS=[
 ['medico_especialista','consulta-dermatologo','cuánto cobra un dermatólogo','how much is a dermatologist'],
 ['medico_especialista','consulta-ginecologo','cuánto cobra un ginecólogo','how much is a gynecologist'],
 ['medico_especialista','consulta-oftalmologo','cuánto cobra un oftalmólogo','how much is an ophthalmologist'],
 ['medico_especialista','consulta-cardiologo','cuánto cuesta un cardiólogo','how much is a cardiologist'],
 ['psiquiatria','consulta-psiquiatra','cuánto cuesta un psiquiatra','how much is a psychiatrist'],
 ['pediatria','consulta-pediatra','cuánto cobra un pediatra','how much is a pediatrician'],
 ['medicina_domicilio','consulta-medico-general','cuánto cuesta una consulta médica'],
 ['odontologia','blanqueamiento-dental','cuánto cuesta un blanqueamiento dental','how much is teeth whitening'],
 ['odontologia','cordal-cirugia','cuánto cuesta sacarse una cordal','how much does a wisdom tooth removal cost'],
 ['odontologia','corona-zirconio','cuánto cuesta una corona dental'],
 ['odontologia','nervio-muela','cuánto cuesta un tratamiento de nervio','how much is a root canal?'],
 ['ortodoncia','frenillos-metalicos','cuánto cuestan los frenillos'],
 ['unhas','pedicure-sin-gel','cuánto cuesta un pedicure','how much is a pedicure'],
 ['unhas','manicure-sin-gel','cuánto cuesta un manicure','how much is a manicure'],
 ['depilacion','cejas','cuánto cuesta sacarse las cejas'],
 ['pestanas','laminado-cejas','cuánto cuesta el laminado de cejas','how much is brow lamination'],
 ['peluqueria','corte-mujer','cuánto cuesta un corte de pelo de mujer',"how much is a women's haircut"],
 ['masajes','drenaje-linfatico','cuánto cuesta un drenaje linfático','how much is a lymphatic drainage massage'],
 ['musica','musica-mes','cuánto cobran por clases de música','how much are piano lessons?'],
];
const {officialInsteadOf}=await import(src+'price-guides/guides.ts'),oficial=(nombre,s)=>officialInsteadOf(s,nombre);
test('each new price is said without the model: the typical one, or each published one',async()=>{
 for(const [s,id,es,en] of PRECIOS)for(const [l,q] of [['es',es],['en',en]])if(q){
  const j=trabajo(s,id),{text,href}=await texto(q,l);assert.ok(text.includes(j[l]),`${q}: ${text}`);
  // Below its official minimum: only that figure and its link, nothing of the estimate.
  const o=oficial(j.es,s);if(o){assert.ok(text.includes(money(o.low,'CRC',l==='en'))&&!/fuentes\)|sources\)/.test(text.split('\n').filter(x=>x.includes(j[l])).join('')),`${q}: ${text}`);assert.match(href,/sinalevi|guias-de-precios/,q);continue;}
  assert.match(href,/guias-de-precios/,q);
  if(j.level==='range')assert.ok(text.includes(money(j.typical,j.currency,l==='en'))&&text.includes(`(${j.count} `),`${q}: ${text}`);
  else{assert.ok(text.includes(String(j.count)),`${q}: ${text}`);/* Since round 53 each published price is said, and only those: never an average nor another figure. */const dichos=[...text.split('\n').filter(x=>x.includes(j[l])).join('\n').matchAll(/[₡$]\d[\d.,]*\d/g)].map(x=>x[0]),suyos=new Set(j.sources.flatMap(x=>[x.low,x.high]).filter(Boolean).map(n=>money(n,j.currency,l==='en')));assert.ok(dichos.length&&dichos.every(x=>suyos.has(x)),`${q}: ${text}`);assert.doesNotMatch(text.split('\n').filter(x=>x.includes(j[l])).join('\n'),/el típico es|the typical price is/,q);}
 }
});
test('what has no price is never answered with a neighbour',async()=>{
 const {sinPrecio}=await import(src+'asistente/tools/general/ver_precios.ts'),{default:resumen}=await import(src+'price-guides/summary.json',{with:{type:'json'}}),de=s=>[...resumen[s].ranges,...resumen[s].others];
 assert.equal(sinPrecio('cuánto cobra un reumatólogo',de('medico_especialista'),'medico_especialista'),'reumatologo');
 assert.equal(sinPrecio('cuánto cobra un dermatólogo',de('medico_especialista'),'medico_especialista'),'');
 assert.match((await texto('cuánto cuesta sacarse una muela')).text,/sin contar cordales/);assert.doesNotMatch((await texto('cuánto cuesta sacarse una muela')).text,/con cirugía/);
 assert.doesNotMatch((await texto('cuánto cuesta sacarse una cordal')).text,/sin contar cordales/);
});
test('one profile or business counts once in each job, and every source keeps its page and its day',()=>{
 for(const [s,id] of PRECIOS){const j=trabajo(s,id);assert.equal(new Set(j.sources.map(x=>x.name)).size,j.sources.length,id);for(const x of j.sources){assert.match(x.url,/^https:/);assert.ok(x.published||x.readOn,x.name);}}
});
const dicho=r=>r.replies.map(x=>[x.text,x.href,...(x.items??[]).map(i=>i.href)].join(' ')).join(' ');
test('what round 39 left open goes where it should, with nothing filled in',async()=>{
 const EMPLEOS=/ \/(?:en\/)?empleos(?:\?| |$)/,PUBLICAR=/\/empleos\/publicar/;
 for(const [t,l,e] of [
  ['se ocupa ayudante de cocina en alguna soda?','es',EMPLEOS],['necesitan saloneros en algún restaurante?','es',EMPLEOS],['quiero entrar a una farmacia como dependiente','es',EMPLEOS],['i want to get into a hotel as a receptionist','en',EMPLEOS],
  ['vacante de panadero','es',EMPLEOS],['hay puestos de cajero?','es',EMPLEOS],['cook openings','en',EMPLEOS],
  // Theirs: the form, empty.
  ['se ocupa ayudante de cocina para mi soda','es',PUBLICAR],['tengo una vacante de panadero','es',PUBLICAR],['ocupo un cocinero en mi restaurante','es',PUBLICAR],
  ['quien le hace la página a una veterinaria','es',/desarrollo-web/],['alguien que le haga una página web a la soda','es',/desarrollo-web/],['who makes websites for hotels','en',/desarrollo-web/],
  ['venden medicina para gato','es',/\/veterinarias/],['pills for my dog','en',/\/veterinarias/],['donde venden medicina para la gripe','es',/\/farmacias/],['medicina para la alergia a los gatos','es',/^(?!.*\/veterinarias)/s],
  ['contrato de alquiler de un local','es',/profesionales\/legal/],['contrato de alquiler de un local para restaurante','es',/profesionales\/legal/],['lease agreement for a shop','en',/profesionales\/legal/],['local en alquiler para una soda','es',/no tiene una lista de locales/],
  ['no puedo llegar a la reserva','es',/\/mis-reservas/],['no puedo llegar a la reserva del restaurante','es',/\/mis-reservas/],['vamos a llegar tarde a la reservación de hoy','es',/\/mis-reservas/],['we will be late for our reservation','en',/\/mis-reservas/],
  ['no puedo llegar a la reserva Monteverde','es',/^(?!.*\/mis-reservas)/s],['how do i get to the reserve','en',/^(?!.*\/mis-reservas)/s],
  ['lights in my store keep flickering','en',/profesionales\/electricidad/],['parpadean las luces de la casa','es',/profesionales\/electricidad/],['me parpadean las luces del carro','es',/^(?!.*profesionales\/electricidad)/s],
  ['where to buy fresh fish','en',/\/mercados-y-carnicerias\?kind=seafood/],['donde compro pescado fresco','es',/\/mercados-y-carnicerias\?kind=seafood/],['dónde comer pescado frito','es',/restaurantes/],['donde comer mariscos en puntarenas','es',/\/restaurantes/],
 ])assert.match(dicho(await dice(t,l)),e,t);
});
test('a message that repeats itself, long or made to be slow, is read at once',async()=>{
 const {loQuePide}=await import(src+'asistente/lo-que-pide.ts'),{hayNegocio,pideDetalle,sinElNegocio}=await import(src+'asistente/para-un-negocio.ts');
 for(let i=0;i<20;i++){sinElNegocio(`hotel con piscina ${i}`);loQuePide(`local para poner una soda ${i}`);}
 const lentos=[];
 for(const p of ['a ','un ','para un ','tienda de a ','tiendas de ropa de ','taller de ','que de in soditas ','near tienda cambiar ','local a b c d para un ','muchacha que atienda ','reservar una ','no puedo llegar a la ','quiero entrar a una a a de ','vacante de ','barber ','kitchen of the ','hotel con ','mandar mi cv a a en ','cambiar la ','personal de la cocina de '])for(const n of [219,220,240,400,1500])for(const [k,f] of [['loQuePide',t=>loQuePide(t)],['en',t=>loQuePide(t,'en')],['hayNegocio',hayNegocio],['pideDetalle',pideDetalle],['sinElNegocio',sinElNegocio]]){
  // Another ending each time: an answer kept from before is not a measure.
  let ms=Infinity;for(let i=0;i<4&&ms>20;i++){const t=p.repeat(1500).slice(0,n-3)+` x${i}`,de=performance.now();f(t);ms=Math.min(ms,performance.now()-de);}
  // Under 20 ms on the computer where it was written; the room is for a slower one. Before, «tienda de a» did not end in 40 seconds.
  if(ms>60)lentos.push(`${k} ${n} ${p}: ${ms.toFixed(0)} ms`);
 }
 assert.deepEqual(lentos,[]);
});

test('a specialty that is a category of its own takes its price from the guide of specialists',async()=>{
 const {default:tool,todoEnLaGuia}=await import(src+'asistente/tools/general/ver_precios.ts');
 for(const [servicio,id,dicho] of [['dermatologia','consulta-dermatologo','cuanto cuesta una consulta con un dermatologo'],['ginecologia','consulta-ginecologo','cuanto cobra una ginecologa'],['oftalmologia','consulta-oftalmologo','how much is an eye doctor'],['cardiologia','consulta-cardiologo','precio de un cardiologo']])for(const trabajo of ['',dicho]){
  const r=await tool.propose({servicio,lugar:'',trabajo},{locale:'es'}),j=trabajoDe('medico_especialista',id);
  assert.match(r.text,new RegExp(j.es),`${servicio}: ${r.text}`);assert.ok((r.text.match(/•/g)??[]).length<=1,r.text);assert.doesNotMatch(r.text.replace(j.es,''),/Consulta con/);assert.match(r.href,/medico-especialista$/);
 }
 assert.equal(todoEnLaGuia('cuanto cuesta una consulta con un dermatologo','dermatologia'),true);
 assert.match((await tool.propose({servicio:'dermatologia',lugar:'',trabajo:'cuanto cuesta una biopsia de piel'},{locale:'es'})).text,/^No tengo un precio publicado de "biopsia/);
});
