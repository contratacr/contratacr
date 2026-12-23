// Run: node --test scripts/asistente/guiados.test.mjs
// The prepared conversations: one question at a time, every tapped answer read by rules, and a result at the end. The model is never called.
import test from 'node:test';
import assert from 'node:assert/strict';
import {cargar} from './_carga.mjs';
const c=cargar(new URL('../../',import.meta.url));
const {GUIADOS}=await c('lib/asistente/flujos/guiados.ts'),{iniciar,turno}=await c('lib/asistente/flujos/motor.ts'),{decidir}=await c('lib/asistente/decidir.ts');
const {getFlujo}=await c('lib/asistente/flujos/registro.ts'),{temaDeFicha}=await c('lib/asistente/tools/general/ver_ficha.ts'),{fichaAbierta}=await c('lib/asistente/pagina.ts');
const ctx=locale=>({locale,user:null,today:{date:'2026-12-23',weekday:'miércoles'},ia:async()=>{throw new Error('model called');}});
const sinModelo=async()=>{throw new Error('model called');};
/** Runs a flow with its result replaced by the facts it gathered. */
async function hasta(id,locale,primera,elegir){
 const real=getFlujo(id);let datos=null;const f={...real,resultado:async d=>{datos=d;return {kind:'answer',text:'ok'};}};
 let r=await iniciar(f,primera,ctx(locale),{extraer:sinModelo});const preguntas=[];
 for(let n=0;n<8&&r.kind==='question';n++){
  preguntas.push(r);const dice=elegir(r,n);
  r=(await turno(f,r.flujo.estado,dice,ctx(locale),{extraer:sinModelo})).result;
 }
 return {datos,preguntas,r};
}
const EMPIEZA={encontrar:['Encontrar un profesional','Find a professional'],encontrar_tienda:['Encontrar una tienda','Find a store'],encontrar_lugar:['Encontrar un lugar','Find a place'],donde_comer:['Dónde comer','Where to eat'],buscar_trabajo:['Buscar empleo','Find a job'],buscar_clientes:['Buscar clientes','Find clients'],buscar_ofertas:['Ver promociones','See promotions'],consultar_precio:['Cuánto cuesta un servicio','How much does a service cost']};
for(const f of GUIADOS)for(const [i,locale] of ['es','en'].entries())test(`${f.id} ${locale}: tapping any first answer reaches the result`,async()=>{
 const frase=EMPIEZA[f.id][i];assert.equal(decidir(frase,{pagina:locale,user:null}).flujo,f.id);
 const {preguntas}=await hasta(f.id,locale,frase,r=>r.chips[0].text);
 for(let k=0;k<preguntas[0].chips.length;k++){
  const x=await hasta(f.id,locale,frase,(r,n)=>r.chips[Math.min(n?k%r.chips.length:k,r.chips.length-1)].text);
  assert.equal(x.r.kind,'answer',`${preguntas[0].chips[k].text}: ${x.r.text}`);assert.ok(x.preguntas.length<=4);
  for(const p of x.preguntas){assert.ok(p.chips.length>1);if(locale==='en')assert.doesNotMatch(p.text+p.chips.map(y=>y.label).join(' '),/[¿¡]|todo el|cualquiera/i);}
 }
});
test('what was already said is not asked again, and free text works at every step',async()=>{
 const a=await hasta('encontrar','es','Encontrar una ferretería',(r,n)=>['en Grecia','sí, que esté abierto ahora'][n]);
 assert.equal(a.datos.que,'Ferreterías');assert.match(a.datos.zona,/al-gr/);assert.equal(a.datos.abierto,'si');
 const b=await hasta('encontrar','es','Encontrar un profesional',(r,n)=>['se me dañó la lavadora','Todo el país'][n]);
 assert.match(b.datos.que,/electrodom/i);assert.equal(b.datos.zona,undefined);
 const d=await hasta('buscar_trabajo','en','Find a job',(r,n)=>['waitress','Heredia','either'][n]);
 assert.match(d.datos.puesto,/waitress/i);assert.match(d.datos.zona,/he/);assert.equal(d.datos.jornada,'any');
});
test('a question on an open page is about that business or professional',()=>{
 assert.deepEqual(fichaAbierta('/en/negocios/soda-lupita'),{tipo:'negocio',slug:'soda-lupita'});assert.equal(fichaAbierta('/negocios'),null);
 const d=(t,path,pagina='es')=>decidir(t,{pagina,user:null,path});
 for(const [t,tema] of [['¿Está abierto ahora?','horario'],['¿Cuál es el teléfono?','telefono'],['¿Cómo llego?','direccion'],['¿Qué dicen las reseñas?','resenas']]){assert.equal(d(t,'/negocios/soda-lupita').input?.tema,tema,t);assert.equal(temaDeFicha(t),tema);}
 assert.equal(d('How much do they charge?','/en/profesionales/ana-mora','en').input.tema,'precio');
 // Another need, or another page, is a search as always.
 assert.equal(d('busco un plomero en Heredia','/negocios/soda-lupita').tool,'buscar_opciones');assert.notEqual(d('¿Está abierto ahora?','/restaurantes').tool,'ver_ficha');
});
