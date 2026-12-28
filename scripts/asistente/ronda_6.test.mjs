// node --test scripts/asistente/ronda_6.test.mjs — the failures of the sixth improvement round (docs/asistente/rondas.md).
// Each fix with its neighbours: phrases that look alike and must keep their own answer. Rules only: no model is called.
import test from 'node:test';
import assert from 'node:assert/strict';
import {cargar} from './_carga.mjs';
const c=cargar(new URL('../../',import.meta.url));
const {decidir}=await c('lib/asistente/decidir.ts'),{getFlujo}=await c('lib/asistente/flujos/registro.ts'),{iniciar,turno}=await c('lib/asistente/flujos/motor.ts');
const {trabajosNombrados}=await c('lib/asistente/tools/general/ver_precios.ts'),verPrecios=(await c('lib/asistente/tools/general/ver_precios.ts')).default;
const {trabajosDichos}=await c('lib/asistente/flujos/documentos/historia.ts'),{summarize}=await import('../directory/service-prices/guide-rules.mjs');
const ctx=(locale='es')=>({locale,user:null,today:{date:'2026-12-23',weekday:'miércoles'}});
/** «en|» = English page; « >> » separates what was said before. */
const di=linea=>{const en=linea.startsWith('en|'),t=(en?linea.slice(3):linea).split(' >> ');return decidir(t.at(-1),{pagina:en?'en':'es',user:null,anteriores:t.slice(0,-1),anterior:t.at(-2)??null});};
const servicio=(l,s,lugar)=>{const r=di(l);assert.equal(r.plan?.objetivo?.servicio,s,`${l}: ${JSON.stringify(r.input??r.tema??r.flujo)}`);if(lugar)assert.match(r.input.lugar,lugar,l);};
const seccion=(l,s)=>assert.equal(di(l).plan?.objetivo?.pagina?.section,s,l);
const tema=(l,x)=>assert.equal(di(l).tema,x,l);

test('changing the own number goes to the account; a phone to repair and the number of another person do not',()=>{
 for(const l of ['me cambiaron el cel, dónde pongo el número nuevo','cambiar mi número de teléfono','quiero actualizar mi whatsapp','en|I got a new phone number, how do I update it'])tema(l,'telefono');
 servicio('cambiar la pantalla de mi celular','reparacion_celulares');servicio('cambiar la batería del teléfono','reparacion_celulares');tema('el teléfono de mi prima','privado');
});
test('gas, septic tank and water tank reach who does it, not who sells pumps',()=>{
 servicio('en|I ran out of propane, any delivery in Atenas?','servicio_gas',/Atenas/);servicio('quién llena cilindros de gas','servicio_gas');
 /* Round 79: with the whole catalogue it has its own category. */servicio('se rebalsó el tanque séptico, vivo en San Ramón','limpieza_de_tanques_septicos',/San Ramón/);servicio('en|septic pumping in Nosara','limpieza_de_tanques_septicos');
 servicio('me lavan el tanque de agua en Atenas?','plomeria',/Atenas/);servicio('bomba de agua en Heredia','bombas_agua');servicio('tanque de agua caliente no sirve','calentadores');
 seccion('cuánto vale la gasolina','gasolineras');
});
test('several small repairs: asks which is the main one and keeps the zone; a named repair is searched at once',()=>{
 tema('un mil usos en Heredia','varios');tema('en|need a handyman for small repairs in Escazu','varios');
 servicio('un mil usos en Heredia >> plomería','plomeria',/Heredia/);servicio('en|need a handyman for small repairs in Escazu >> Painting','pintura',/Escazú/);
 servicio('handyman que me arregle la refri en Heredia','reparacion_electrodomesticos',/Heredia/);
});
test('the problem, not the room or the piece of furniture named with it',()=>{
 servicio('se me tapó la pila de la cocina','plomeria');servicio('remodelar la cocina en Heredia','remodelacion');servicio('mueble de cocina en Heredia','carpinteria');
 servicio('limpieza de sillones en Heredia','lavado_muebles');servicio('tapizar un sillón','tapiceria');
 seccion('comprar pintura en Heredia','ferreterias');servicio('me pinten la casa en Heredia','pintura');
 servicio('se quebró el vidrio de la ventana','vidrieria');servicio('polarizar los vidrios del carro','polarizado');
 servicio('en|my tooth crown fell off','odontologia');servicio('en|my crown molding is broken','carpinteria');
 servicio('paseo de perritos en Heredia','cuido_mascotas');
});
test('a price without a guide is said plainly, with who does it; with a guide, the guide answers',async()=>{
 for(const l of ['cuánto cobra un carpintero en Heredia','en|how much is a welder per day'])assert.equal(di(l).input.sin_precio,'sí',l);
 for(const l of ['un carpintero en Heredia','cuánto cuesta un hotel en Jacó'])assert.ok(!di(l).input.sin_precio,l);
 for(const l of ['cuanto me cobran por un electricista','en|what are the fees for a notary'])assert.equal(di(l).tool,'ver_precios',l);
 const r=await verPrecios.propose({servicio:'carpinteria',lugar:'',trabajo:''},ctx());assert.match(r.text,/no tengo un precio publicado de carpintería/i);assert.doesNotMatch(r.text,/₡|\d/);assert.ok(!r.href);
});
test('a job with few published prices: one estimate, never a typical one and never who published them',async()=>{
 const trabajo=(id,level,count)=>({es:id,en:id,unit:'trabajo',currency:'CRC',level,count,low:1000,high:2000,sources:[{readOn:'2026-12-24',low:2000,tax:'mas_iva',from:true},{readOn:'2026-12-24',low:1000,high:3000,tax:'incluido'}]});
 const {x}=summarize({guides:[{service:'x',official:[],jobs:[{id:'ia',...trabajo('a','range',6)},{id:'ib',...trabajo('b','reference',3)}]}]});
 assert.deepEqual(x.others,[{id:'ib',es:'b',en:'b',unit:'trabajo',currency:'CRC',count:3,low:1000,high:3000}]);assert.equal(x.ranges.length,1);
 const r=await verPrecios.propose({servicio:'plomeria',lugar:'',trabajo:'cuánto vale reparar una fuga de agua'},ctx());assert.match(r.text,/fuga de agua/);assert.match(r.text,/precios publicados/);assert.match(r.text,/₡\d/);assert.match(r.text,/Son pocos para hablar de un precio típico/);assert.doesNotMatch(r.text,/el típico es/);assert.match(r.href,/guias-de-precios\/plomeria/);assert.match(r.text,/precio estimado/i);assert.doesNotMatch(r.text,/fuente|https?:/);
 const jobs=[{es:'Limpieza de un tanque séptico',en:'Septic tank cleaning'},{es:'Destaqueo de una tubería',en:'Unclogging a pipe'}];
 assert.deepEqual(trabajosNombrados('vaciar el tanque séptico',jobs,'Fontanería Plumbing'),[jobs[0]]);assert.deepEqual(trabajosNombrados('cuánto cobra un plomero',jobs,'Fontanería Plumbing'),[]);
});
test('a narrower view of the same section keeps the place',()=>{
 assert.match(di('restaurante en Heredia >> pero que sea vegetariano').input.lugar,/Heredia/);assert.match(di('ferretería en Heredia >> y un supermercado').input.lugar,/Heredia/);
});
test('nobody answered: help with that; wanting to post is still posting',()=>{
 tema('publiqué una solicitud y nadie me contesta','sin_respuesta');assert.equal(di('quiero publicar una solicitud porque nadie me ayuda').flujo,'crear_solicitud');
});
test('hiring is a vacancy; an assistant for a job at home is a service',()=>{
 assert.equal(di('ando buscando un ayudante de electricista para contratar, Atenas, tiempo completo').flujo,'publicar_empleo');assert.equal(di('en|I need to hire a helper for my shop, full time').flujo,'publicar_empleo');
 servicio('ocupo un ayudante para mudanza','mudanzas');
});
test('two jobs in one sentence are two rows, and only what is missing is asked',async()=>{
 assert.deepEqual(trabajosDichos('trabajé 3 años en un call center y 2 en una soda').map(x=>[x.lugar,x.fechas]),[['Call center','3 años'],['Soda','2 años']]);
 assert.equal(trabajosDichos('trabajé en un call center y atendía clientes').length,1);
 const cv=getFlujo('hacer_cv');let r=await iniciar(cv,'ocupo un curriculum, trabajé 3 años en un call center y 2 en una soda',ctx());
 assert.equal(r.flujo.estado.datos.trabajos.length,2);
 r=(await turno(cv,r.flujo.estado,'cajero',ctx())).result;assert.match(r.text,/Call center.*puesto/);
});
test('cancelling in other words; the position said with the cover letter',async()=>{
 const f=getFlujo('hacer_cv'),r=await iniciar(f,'hacer mi currículum',ctx());
 for(const t of ['ya no, mejor lo dejo','ya no lo ocupo'])assert.match((await turno(f,r.flujo.estado,t,ctx())).result.text,/no se guardó nada/i,t);
 assert.match((await iniciar(getFlujo('hacer_carta'),'need a cover letter, applying as a barista',ctx('en'))).flujo.estado.datos.puesto,/barista/i);
});
