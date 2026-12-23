// Run: node --test scripts/asistente/ronda_3.test.mjs
// What failed in round 3 (the screens and files looked at one by one, and what round 2 left open). Invented people and data.
import test from 'node:test';
import assert from 'node:assert/strict';
import {cargar} from './_carga.mjs';
const c=cargar(new URL('../../',import.meta.url));
const {decidir}=await c('lib/asistente/decidir.ts'),{getFlujo}=await c('lib/asistente/flujos/registro.ts'),{iniciar,turno}=await c('lib/asistente/flujos/motor.ts');
const d=(t,anteriores=[],pagina='es')=>decidir(t,{pagina,user:null,anteriores,anterior:anteriores.at(-1)??null});
const ctx=locale=>({locale,user:null,today:{date:'2026-12-23',weekday:'miércoles'}});
test('in English the quote file is named Quote, and in Spanish Cotizacion',async()=>{
 const {nombreArchivoCotizacion:n}=await c('lib/quotes.ts'),q={quote_number:7,public_code:'abcdef123'};
 assert.equal(n(q,'Soluciones Ñandú',true),'Quote-Soluciones-Nandu-0007');assert.equal(n(q,'Soluciones Ñandú'),'Cotizacion-Soluciones-Nandu-0007');
});
test('résumé in English: a job takes its article',async()=>{
 const {resumenSimple}=await c('lib/asistente/flujos/documentos/cv.ts'),{conArticulo}=await c('lib/asistente/flujos/documentos/_comun.ts');
 assert.match(resumenSimple({trabajos:[{puesto:'Cashier',lugar:'Super Los Robles',fechas:'2020 - 2023'}]},true),/^I have worked as a cashier at Super Los Robles\./);
 assert.deepEqual(['electrician','uniform seller','umbrella maker','the owner','waitress'].map(conArticulo),['an electrician','a uniform seller','an umbrella maker','the owner','a waitress']);
});
test('a person who fixes something is a search, not support',()=>{
 const a=d('quiero hablar con una persona que arregle techos');assert.equal(a.tool,'buscar_opciones');assert.match(a.input.que,/techo/i);
 assert.equal(d('quiero hablar con una persona').flujo,'caso_soporte');assert.equal(d('i want to talk to a human',[],'en').flujo,'caso_soporte');
});
test('a household budget is not a quote for a client',()=>{
 for(const t of ['ayúdeme a hacer un presupuesto familiar','hacer un presupuesto mensual'])assert.notEqual(d(t).flujo,'hacer_cotizacion',t);
 assert.equal(d('hacer un presupuesto para un cliente').flujo,'hacer_cotizacion');
});
test('opening hours: "medio día" goes from the hour already said until noon, and "domingos no" is closed',async()=>{
 const {leerDias}=await c('lib/asistente/flujos/cuenta/horario-texto.ts');
 for(const t of ['lunes a viernes de 7 a 4 y sábados medio día','Monday to Friday 7 to 4, Saturday half day'])assert.deepEqual(leerDias(t).get(6),[{start:'07:00',end:'12:00'}],t);
 assert.deepEqual(leerDias('lunes a sábado de 8 a 5, domingos no').get(7),[]);
 assert.equal(leerDias('sábados medio día'),null,'the opening hour was not said: it is asked');
});
test('a salary in dollars stays in dollars, and dollars are never read as colones',async()=>{
 const f=getFlujo('publicar_empleo'),s=f.campos.find(x=>x.clave==='salario'),lee=t=>s.leer(t,ctx('es'),{});
 assert.equal(lee('$1,200'),'USD1200');assert.equal(lee('1200 a 1500 dólares'),'USD1200-1500');assert.equal(lee('$10 per hour'),'USD10');assert.equal(lee('350 mil'),'350000');
 assert.equal(s.validar('USD1200-1500',{}),null);assert.equal(s.mostrar('USD1200-1500',ctx('en'),{}),'$1,200 to $1,500');assert.match(s.mostrar('350000',ctx('es'),{}),/^₡350/);
 const {montos}=await c('lib/asistente/tools/crear/_comun.ts');assert.deepEqual(montos('$200'),[]);assert.deepEqual(montos('200 dólares'),[]);assert.deepEqual(montos('₡15 000'),[15000]);
});
test('quote: a name and its contact, where the work is asked, is the client and not a line',async()=>{
 const f=getFlujo('hacer_cotizacion'),x={...ctx('es'),user:{id:'u',isProfessional:true}};
 for(const [t,nombre] of [['Marta Solano, marta@ejemplo.com','Marta Solano'],['cotización para Marta Solano','Marta Solano']]){
  let r=await iniciar(f,'hacer una cotización',x);r=(await turno(f,r.flujo.estado,t,x)).result;
  assert.equal(r.flujo.estado.datos.lineas,undefined,t);assert.ok(r.flujo.estado.datos.cliente.startsWith(nombre));assert.equal(r.flujo.estado.campo,'lineas');
  r=(await turno(f,r.flujo.estado,'pintar la sala 45 mil',x)).result;assert.equal(r.flujo.estado.datos.lineas[0].descripcion,'Pintar la sala');assert.notEqual(r.flujo.estado.campo,'cliente');
 }
 let r=await iniciar(f,'hacer una cotización',x);r=(await turno(f,r.flujo.estado,'Pintura para sala',x)).result;assert.equal(r.flujo.estado.datos.lineas.length,1);
});
test('the price of a product asks the stores first; the price of a job does not',()=>{
 for(const [t,l] of [['¿Cuánto cuesta el arroz?','es'],['How much is rice?','en']]){const r=d(t,[],l);assert.equal(r.tema,'precios');assert.equal(r.producto,true,t);}
 for(const [t,l] of [['¿Cuánto cobran?','es'],['how much do they charge?','en'],['¿cuánto cuesta?','es']])assert.equal(d(t,[],l).producto,undefined,t);
 assert.equal(d('¿Cuánto cuesta un plomero?').tool,'ver_precios');
});
test('jobs: who the person is and when they can work is not the name of the job',()=>{
 for(const [t,l,mod='',exp='',lugar=''] of [['any remote jobs for english speakers','en','remote'],['trabajo para personas que hablen inglés','es'],['jobs for people without experience','en','','any'],['trabajos sin experiencia en Cartago','es','','any','Cartago'],['trabajo para mayores de 50','es'],['trabajo para estudiantes','es'],['weekend jobs in Tamarindo','en','','','Tamarindo']]){
  const r=d(t,[],l);assert.equal(r.tool,'buscar_empleos',t);assert.equal(r.input.puesto,'empleo',t);assert.equal(r.input.modalidad,mod,t);assert.equal(r.input.experiencia,exp,t);assert.match(r.input.lugar,new RegExp(lugar),t);
 }
 assert.match(d('trabajo de cajera para fines de semana').input.puesto,/^cajera$/);
 assert.notEqual(d('necesito un trabajo de pintura para mi casa').input?.puesto,'empleo');
});
test('without a price for a product, the answer does not talk about a job that was never described',async()=>{
 const {respuestaFija}=await c('lib/asistente/limites.ts');
 for(const l of ['es','en']){const r=respuestaFija('precio_de_algo',l);assert.match(r.text,l==='es'?/^No tengo un precio publicado/:/^I do not have a published price/);assert.doesNotMatch(r.text,/₡|\$|\d/);assert.equal(r.followUps.length,1);}
});
test('a price guide only answers for what it prices, and "printing" is not "painting"',()=>{
 for(const [t,l] of [['cuánto cuesta un tatuaje','es'],['how much does a tattoo cost','en'],['cuánto cuesta la comida para perros','es']])assert.notEqual(d(t,[],l).tool,'ver_precios',t);
 assert.equal(d('cuánto cuesta un barbero').tool,'ver_precios');assert.equal(d('cuánto cuesta un veterinario').tool,'ver_precios');
 for(const t of ['commercial printing in Heredia','how much is business card printing'])assert.doesNotMatch(JSON.stringify(d(t,[],'en')),/paint|pintura/i,t);
 assert.match(d('house paintin in Heredia',[],'en').input.que,/paint/i);
});
test('courtesy, a robot, private numbers and trust have their own answer',()=>{
 for(const [t,l,tema] of [['muchas gracias, muy amable','es','gracias'],['thanks so much','en','gracias'],['are you a real person?','en','robot'],['¿hablo con una persona real?','es','robot'],['me puede dar el celular de Juan Pérez de Heredia','es','privado'],['phone number of Susan Reed','en','privado'],['me aseguran que el precio de la guía es ese?','es','precios']])assert.equal(d(t,[],l).tema,tema,t);
 assert.notEqual(d('el teléfono de Soda Rosa en Grecia').tema,'privado');assert.equal(d('how do I know a professional is legit?',[],'en').via,'guiada');
 assert.notEqual(d('gracias, ahora busco un plomero').tema,'gracias');assert.equal(d('what do house cleaners charge here?',[],'en').tool,'ver_precios');
});
test('flows: "ya no quiero, gracias" stops, "wait, it is in Sarchi" corrects the place',async()=>{
 const f=getFlujo('crear_solicitud');let r=await iniciar(f,'post a job request: my roof leaks in Grecia',ctx('en'));
 r=(await turno(f,r.flujo.estado,'wait, it is in Sarchi',ctx('en'))).result;assert.equal(r.flujo.estado.datos.zona,'canton:al-va');
 let e=await iniciar(f,'publicar una solicitud de pintura',ctx('es'));assert.equal((await turno(f,e.flujo.estado,'ya no quiero, gracias',ctx('es'))).via,'cancelado');
});
test('a job told in one line: the title ends where the other facts start',async()=>{
 const f=getFlujo('publicar_empleo');let r=await iniciar(f,'post a job',ctx('en'));r=(await turno(f,r.flujo.estado,'front desk agent in Tamarindo, full time, $900 a month',ctx('en'))).result;
 const x=r.flujo.estado.datos;assert.equal(x.puesto,'Front desk agent');assert.equal(x.jornada,'full_time');assert.equal(x.salario,'USD900');assert.match(x.zona,/gu-/);
 const p=f.campos.find(y=>y.clave==='puesto');assert.equal(p.leer('asistente administrativa',ctx('es'),{}),'Asistente administrativa');
});
test('"I also work in Naranjo now" adds an area',async()=>{
 for(const [t,l] of [['I also work in Naranjo now','en'],['también atiendo en Naranjo','es']])assert.equal(d(t,[],l).flujo,'cambiar_zonas',t);
});
test('a price said "a cómo está", a job asked as "algo de…", and a quote in dollars',async()=>{
 const p=d('a cómo está el kilo de frijoles');assert.equal(p.tema,'precios');assert.equal(p.producto,true);
 const e=d('hay algo de bodeguero en Alajuela');assert.equal(e.tool,'buscar_empleos');assert.match(e.input.puesto,/^bodeguero$/);
 const r=await iniciar(getFlujo('hacer_cotizacion'),'make a quote: paint 2 rooms for $300',ctx('en'));assert.equal(r.flujo.estado.datos.lineas[0].descripcion,'Paint 2 rooms');
});
