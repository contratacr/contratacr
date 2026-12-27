// Run: node --test scripts/asistente/decidir.test.mjs
// What a message means after another one, and when the drafting tools (model) are used instead of the screen.
import test from 'node:test';
import assert from 'node:assert/strict';
import {cargar} from './_carga.mjs';
const {decidir}=await cargar(new URL('../../',import.meta.url))('lib/asistente/decidir.ts');
const user={id:'u',isProfessional:false,isAdminPro:false};
const di=(t,anterior=null,u=null,pagina='es')=>decidir(t,{pagina,user:u,anterior});
test('a short answer completes the previous need',()=>{
 const d=di('Heredia','busco un plomero');
 assert.equal(d.tool,'buscar_opciones');assert.equal(d.plan.objetivo.servicio,'plomeria');assert.match(d.input.lugar,/Heredia/);
 const c=di('quiero una cotización','plomero en Heredia');
 assert.equal(c.flujo,'crear_solicitud');assert.deepEqual(c.datos,{servicio:'plomeria',zona:'provincia:he'});
});
test('a new need does not drag the previous one',()=>{
 const d=di('restaurantes en Cartago','busco un plomero en Heredia');
 assert.equal(d.plan.objetivo.pagina.section,'restaurantes');assert.match(d.input.lugar,/Cartago/);
});
test('the language of the message wins over the page; a place name keeps the language of the chat',()=>{
 assert.equal(di('I need a plumber in Escazu').idioma,'en');
 assert.equal(di('busco un plomero en Escazú',null,null,'en').idioma,'es');
 assert.equal(di('Heredia','I need a plumber').idioma,'en');
});
test('posting a request starts in the chat, with or without an account',()=>{
 const largo='quiero publicar una solicitud para pintar tres cuartos y la sala de mi casa en Heredia la otra semana';
 for(const t of ['quiero publicar una solicitud',largo,'Post a request'])for(const u of [null,user])assert.equal(di(t,null,u).flujo,'crear_solicitud',t);
});
// The examples of the empty chat (partes.tsx): the same four on every page, each with a prepared conversation, and none waits for a model.
const {readFileSync}=await import('node:fs');
const leer=ruta=>readFileSync(new URL('../../src/'+ruta,import.meta.url),'utf8');
const codigo=/const EJEMPLOS[\s\S]*?(?=export const terminaEnPuntos)/.exec(leer('components/asistente/partes.tsx'))[0];
const {stripTypeScriptTypes}=await import('node:module');
const startersDe=new Function(`${stripTypeScriptTypes(codigo).replace(/export /g,'')};return startersDe`)();
const PAGINAS=['/','/profesionales','/profesionales/electricidad','/profesionales/ana-mora-k3d9f2a1','/negocios/soda-lupita','/restaurantes','/empleos','/solicitudes','/dashboard/profesional','/guias-de-precios/plomeria','/asistente'];
for(const idioma of ['es','en'])test(`examples ${idioma}: the same everywhere, and each works on every page`,()=>{
 const frases=startersDe(idioma);assert.equal(frases.length,4);
 // They do not depend on the page or on the session: nothing to swap after loading.
 assert.equal(startersDe.length,1);assert.match(leer('components/landing/ai-concierge.tsx'),/startersDe\(lang, contexto\)/);
 for(const frase of frases)assert.doesNotMatch(frase,/\b(este|esta|this|they|ofrece|trabaja|reseñas|reviews|abierto|open)\b/i);
 for(const ruta of PAGINAS)for(const profesional of [false,true])for(const frase of frases){
  const d=decidir(frase,{pagina:idioma,user:{...user,isProfessional:profesional},path:(idioma==='en'?'/en':'')+ruta,slug:ruta.includes('ana-mora')?'ana-mora-k3d9f2a1':null});
  assert.equal(d.via,'flujo',`${ruta} ${frase}`);assert.equal(d.idioma,idioma,frase);assert.notEqual(d.flujo,'pedir_cotizacion');
 }
});
test('near me: asks only the zone, and the answer keeps the need',()=>{
 const d=di('un plomero cerca de mí');assert.equal(d.via,'pregunta');assert.ok(d.que);
 const r=di('Heredia','Fontanería cerca de mí');assert.equal(r.plan.objetivo.servicio,'plomeria');assert.match(r.input.lugar,/Heredia/);
 assert.equal(di('a restaurant near me').via,'pregunta');
});
test('a dish is searched as that dish, also when the sentence says eat, food or dinner',()=>{
 for(const [frase,cocina] of [['dónde como sushi en Escazú','japonesa'],['where can I eat sushi in Escazu','japonesa'],['comer tacos en Heredia','mexicana'],['Mexican food in Jaco','mexicana'],['cenar pizza en Cartago','pizza'],['comer mariscos en Puntarenas','mariscos']]){
  const d=di(frase);assert.equal(d.plan.objetivo.pagina.query,`cuisine=${cocina}`,frase);
  // The tool reads the name again: it must land on the same view.
  assert.equal(di(d.input.que).plan.objetivo.pagina.query,`cuisine=${cocina}`,d.input.que);
 }
 assert.equal(di('dónde comer en Heredia').plan.objetivo.pagina.query,'');
});
