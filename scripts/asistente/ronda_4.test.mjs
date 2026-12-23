// Run: node --test scripts/asistente/ronda_4.test.mjs
// What failed in round 4. Invented people and data.
import test from 'node:test';
import assert from 'node:assert/strict';
import {cargar} from './_carga.mjs';
const c=cargar(new URL('../../',import.meta.url));
const {decidir}=await c('lib/asistente/decidir.ts'),{getFlujo}=await c('lib/asistente/flujos/registro.ts'),{iniciar}=await c('lib/asistente/flujos/motor.ts'),{objetivoDe}=await c('lib/asistente/objetivo.ts');
const d=(t,pagina='es')=>decidir(t,{pagina,user:null,anteriores:[],anterior:null});
const ctx=locale=>({locale,user:null,today:{date:'2026-12-23',weekday:'miércoles'}});
test('a request never takes an answer nobody gave, and its description is only the job',async()=>{
 const r=await iniciar(getFlujo('crear_solicitud'),'hola buenas, vea es que compré una casa en Poás y tengo que cambiar todo el cableado eléctrico porque es viejo, quiero publicar una solicitud',ctx('es')),x=(r.flujo?.estado??r.card.input).datos;
 assert.equal(x.servicio,'electricidad');assert.equal(x.zona,'canton:al-po');
 assert.doesNotMatch(x.detalle,/hola|solicitud/i);assert.match(x.detalle,/^Compré una casa/);
 const {leerOpcion}=await c('lib/asistente/flujos/leer.ts'),{guidedSetFor}=await c('lib/projects/guided-questions.ts');
 const op=id=>{const q=guidedSetFor('electricidad').questions.find(q=>q.id===id);return q.options.map(o=>o.es?o:{id:o.id,es:o.label.es,en:o.label.en});},t='tengo que cambiar todo el cableado eléctrico porque es viejo';
 assert.equal(leerOpcion(t,op('issue'),true),null);assert.equal(leerOpcion(t,op('materials'),true),null);
 assert.equal(leerOpcion('poner un cargador para el carro eléctrico',op('issue'),true),'ev_charger');
});
test('sayings: a baby is not a pet, a ride from the airport is not the airport',()=>{
 for(const [t,l,s] of [['quién me cuida al bebé por las tardes','es','cuidado_infantil'],['alguien que cuide a mis hijos','es','cuidado_infantil'],['ride from the airport','en','transporte_privado'],['alguien que cuide a mi perro','es','cuido_mascotas']])assert.equal(objetivoDe(t,l)?.servicio,s,t);
});
test('the price of a thing is not the price of its repair',()=>{
 for(const [t,l] of [['cuánto cuesta un iphone 15','es'],['how much is a washing machine','en']]){assert.equal(d(t,l).tema,'precios',t);assert.equal(d(t,l).producto,true,t);}
 for(const t of ['cuánto cuesta arreglar una lavadora','cuánto cuesta cambiar la pantalla de un iphone'])assert.notEqual(d(t).producto,true,t);
});
test('a quote and a job post told in one line start their conversation',()=>{
 assert.equal(d('cotización: instalar 4 lámparas a 12 mil cada una').flujo,'hacer_cotizacion');
 assert.notEqual(d('cotización para pintar mi casa de 2 pisos').flujo,'publicar_empleo');
 assert.equal(d('necesito contratar una salonera en Atenas, medio tiempo, 1500 la hora').flujo,'publicar_empleo');
 assert.notEqual(d('necesito contratar un plomero en Atenas').flujo,'publicar_empleo');
});
test('a scam and the verified mark go to their guided answer',()=>{
 for(const t of ['me estafó un profesional qué hago','qué significa que un perfil esté verificado'])assert.equal(d(t).via,'guiada',t);
 assert.equal(d('le doy mi número de tarjeta para pagar?').tema,'tarjeta');assert.notEqual(d('diseño de tarjetas de presentación en Heredia').tema,'tarjeta');
});
