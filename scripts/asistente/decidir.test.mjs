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
 assert.equal(c.input.pantalla,'solicitud');assert.equal(c.plan.categoria.id,'plomeria');assert.match(c.input.lugar,/Heredia/);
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
test('a short request opens the form; one with its details goes to the filled card, only when signed in',()=>{
 const largo='quiero publicar una solicitud para pintar tres cuartos y la sala de mi casa en Heredia la otra semana';
 assert.equal(di('quiero publicar una solicitud',null,user).tool,'abrir_herramienta');
 assert.equal(di(largo).tool,'abrir_herramienta');
 assert.deepEqual([di(largo,null,user).via,di(largo,null,user).grupo],['modelo','crear']);
});
// The examples of the empty conversation (partes.tsx): 4 at most, each with a real answer or a real screen, never a question back.
const {readFileSync}=await import('node:fs');
const partes=readFileSync(new URL('../../src/components/asistente/partes.tsx',import.meta.url),'utf8');
const ejemplos=new Function(`return (${/const EJEMPLOS[^=]*= (\{[\s\S]*?\n\});/.exec(partes)[1]})`)();
for(const [idioma,grupos] of Object.entries(ejemplos))for(const [grupo,frases] of Object.entries(grupos))test(`examples ${idioma} ${grupo}`,()=>{
 assert.ok(frases.length<=4);
 for(const frase of frases){
  const d=di(frase,null,{...user,isProfessional:grupo==='panelProfesional'},idioma);
  assert.equal(d.via,'herramienta',`${frase}: ${d.via}`);assert.equal(d.confianza,'alta',frase);assert.equal(d.idioma,idioma,frase);
 }
});
test('near me: asks only the zone, and the answer keeps the need',()=>{
 const d=di('un plomero cerca de mí');assert.equal(d.via,'pregunta');assert.ok(d.que);
 const r=di('Heredia','Plomería cerca de mí');assert.equal(r.plan.objetivo.servicio,'plomeria');assert.match(r.input.lugar,/Heredia/);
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
