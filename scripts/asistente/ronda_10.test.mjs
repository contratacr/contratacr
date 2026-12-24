import test from 'node:test';
import assert from 'node:assert/strict';
import {ctxDe,pro} from './_crear-helpers.mjs';
import {conversar} from './_flujos.mjs';
const motor=await import('../../src/lib/asistente/flujos/motor.ts');
const una=async n=>(await import(`../../src/lib/asistente/flujos/documentos/${n}.ts`)).default;
const cv=await una('cv'),carta=await una('carta'),cotizacion=await una('cotizacion');
const {valeEnCarta,valeTraducida,tipoDicho,lineasLeidas,conMensaje,mensajesDe}=await import('../../src/lib/asistente/flujos/documentos/entero.ts');
const {idiomaDicho}=await import('../../src/lib/asistente/flujos/documentos/idioma.ts');
const {servidorDeDocumentos}=await import('../../src/lib/asistente/flujos/documentos/servidor.ts');
const {cotizaASuCliente}=await import('../../src/lib/asistente/interpretar.ts');
const {flujoDe}=await import('../../src/lib/asistente/flujos/registro.ts');
Object.assign(servidorDeDocumentos,{cuenta:async()=>({nombre:'',correo:'',telefono:'',ubicacion:'',enlace:''}),ultimoCv:async()=>null});
/** A model that answers what the test says, whatever it is asked; what does not validate is null, as in the route. */
const con=(...respuestas)=>{let i=0;return {...ctxDe(pro),ia:async(_p,_n,validar)=>validar(respuestas[Math.min(i++,respuestas.length-1)])};};
const campo=(c,l)=>c.ultima.card?.fields.find(f=>f.label===l)?.value??'';
const C=(o={})=>({accion:'seguir',tipo:'otra',asunto:'',firma:'',para:'',puesto:'',empresa:'',hay_contenido:true,parrafos:[],...o});
const Q=(o={})=>({accion:'seguir',lineas:[],cliente:'',negocio:'',iva:'',dias:0,notas:[],descuento:{porcentaje:0,monto:0,solo_nota:false},...o});

test('«así déjelo» finishes the résumé; «ya no quiero» still drops it',async()=>{
 for(const [dice,queda] of [['así déjelo',true],['ok así déjelo gracias',true],['ya no quiero, déjelo así',false]]){
  const c=conversar(motor,cv,ctxDe(pro));await c.abre('Hacer mi currículum');await c.dice('cajera');await c.dice('cajera en el Mega Super de Alajuela de 2019 a 2021, atendía la caja');await c.dice('no, solo ese');
  await c.dice(dice);assert.equal(!!c.ultima&&c.ultima.kind!=='answer'&&!/cancel|dej[eé] /i.test(c.ultima.text??''),queda,`${dice} → ${JSON.stringify(c.ultima).slice(0,200)}`);
 }
});
test('a resignation is a resignation, without what nobody said',async()=>{
 const pide='necesito una carta de renuncia. soy Karla Jiménez, trabajo de dependiente en Panadería El Trigal y mi último día es el 15 de enero';
 const c=conversar(motor,carta,con(C({tipo:'empleo',firma:'Karla Jiménez',para:'Marta Solano',puesto:'dependiente',empresa:'Panadería El Trigal',parrafos:['Le presento mi renuncia al puesto de dependiente en Panadería El Trigal.','Mi último día será el 15 de enero de 2027.','Mi último día será el 15 de enero.','Agradezco el excelente ambiente y el crecimiento profesional.']})));
 await c.abre(pide);
 assert.equal(c.ultima.kind,'confirm',JSON.stringify(c.ultima).slice(0,300));assert.equal(campo(c,'Asunto'),'Renuncia');assert.equal(campo(c,'Nombre'),'Karla Jiménez');assert.equal(campo(c,'Dirigida a'),'');
 const texto=campo(c,'Carta');assert.match(texto,/15 de enero\./);assert.doesNotMatch(texto,/2027|excelente|crecimiento/);
});
test('what a letter may say',()=>{
 const f='ocupo una carta para el dueño de la casa\npago 250 mil y me quiere cobrar 320 mil desde febrero\nquisiera proponerle 270';
 for(const x of ['Le escribo por la propuesta de aumento del alquiler.','Actualmente pago 250 mil y me quiere cobrar 320 mil desde febrero.','Quisiera proponerle 270 mil.'])assert.ok(valeEnCarta(x,f),x);
 for(const x of ['Quisiera proponerle 280 mil.','Siempre he sido un inquilino responsable.','Pago desde marzo.','Vivo con mi esposa Laura.'])assert.ok(!valeEnCarta(x,f),x);
 assert.equal(tipoDicho('quiero renunciar'),'renuncia');assert.equal(tipoDicho('una carta para el dueño de la casa'),null);
});
test('the painting quote finishes, and its sum is done here',async()=>{
 const c=conversar(motor,cotizacion,con(Q({lineas:[{trabajo:'Pintar una casa',cantidad:1,precio:null},{trabajo:'Mano de obra',cantidad:1,precio:180000},{trabajo:'Materiales',cantidad:1,precio:95000}],cliente:'Jorge Salas',negocio:'Pinturas Mata',iva:'sin'})));
 await c.abre('cotización para pintar una casa, mano de obra 180000 y materiales 95000, el cliente es Jorge Salas, soy Pinturas Mata, sin iva');
 assert.equal(c.ultima.kind,'confirm',JSON.stringify(c.ultima).slice(0,300));assert.match(JSON.stringify(c.ultima.card.fields),/275/);assert.equal(campo(c,'Cliente'),'Jorge Salas');
});
test('a discount only to be noted is not taken off',async()=>{
 const c=conversar(motor,cotizacion,con(Q({lineas:[{trabajo:'Portones',cantidad:3,precio:210000,es_por_unidad:true}],cliente:'Condominio Las Brisas',iva:'aparte',notas:['10% de descuento si pagan de contado'],descuento:{porcentaje:10,monto:0,solo_nota:false}})));
 await c.abre('cotización de 3 portones a 210 mil cada uno para Condominio Las Brisas más IVA, con 10% de descuento si pagan de contado, eso nada más anótelo');
 const t=JSON.stringify(c.ultima.card?.fields);assert.match(t,/630/);assert.match(t,/711/);assert.match(t,/10% de descuento si pagan de contado/);
});
test('a price nobody said is never written',()=>{
 const l=lineasLeidas([{trabajo:'Lavado de sillones',cantidad:2,precio:35000,es_por_unidad:true},{trabajo:'Transporte',cantidad:1,precio:5000}],['lavado de 2 sillones y transporte']);
 assert.deepEqual(l.map(x=>x.precio),[null,null]);
 assert.equal(lineasLeidas([{trabajo:'Láminas',cantidad:5,precio:70000,es_por_unidad:false}],['5 láminas, 70 mil'])[0].duda,70000);
 assert.deepEqual(lineasLeidas([{trabajo:'Láminas',cantidad:5,precio:70000,es_por_unidad:true}],['5 láminas a 70 mil cada una']),[{descripcion:'Láminas',cantidad:5,precio:70000}]);
});
test('who makes the quote and who asks for one',()=>{
 for(const t of ['buenas, cotizacion para Soda La Esquina','necesito hacerle una cotización a un cliente','I need a quote for a client, I do pool maintenance','tengo que pasarle un precio a una clienta por arreglarle el techo'])assert.ok(cotizaASuCliente(t),t);
 assert.ok(cotizaASuCliente('corta de zacate 25 mil por visita y poda a 8 mil cada uno',['cotización de jardinería']));
 for(const t of ['cotización para San José centro','me cotiza la pintada de mi casa?','quiero una cotización para pintar mi casa','necesito que me coticen un techo','quiero cotizaciones de varios pintores','I need a quote for painting my house'])assert.ok(!cotizaASuCliente(t),t);
 for(const t of ['necesito recomendar a una muchacha que cuidó a mi mamá','ocupo una carta de renuncia','quiero escribirle una carta al dueño de la casa','I need to write a letter to my landlord'])assert.equal(flujoDe(t)?.id,'hacer_carta',t);
 assert.equal(flujoDe('quiero ver la carta del restaurante')?.id==='hacer_carta',false);
});
test('the conversation keeps the first message and the last ones',()=>{
 let v='';v=conMensaje(v,'carta de renuncia','');for(let i=0;i<60;i++)v=conMensaje(v,`dato ${i} ${'x'.repeat(100)}`,'');
 const m=mensajesDe(v);assert.equal(m[0],'carta de renuncia');assert.match(m.at(-1),/^dato 59/);assert.ok(v.length<=4600);
});
test('«that\'s all» does not choose «all together»',async()=>{
 const linea={trabajo:'Trimming palm trees',cantidad:7,precio:7000,es_por_unidad:false};
 const c=conversar(motor,cotizacion,{...con(Q({lineas:[linea],cliente:'David Keller',iva:'sin'})),locale:'en'});
 await c.abre('quote for a customer, David Keller: trimming 7 palm trees, 7000, no tax');assert.match(c.ultima.text,/each one or for all 7/);
 const o=conversar(motor,cotizacion,{...con(Q({lineas:[linea],cliente:'David Keller',iva:'sin'})),locale:'en'});await o.abre('quote for a customer, David Keller: trimming 7 palm trees, 7000, no tax');await o.dice('each one');assert.match(JSON.stringify(o.ultima.card.fields),/49/);
 // They are done: it goes as they gave it, and the summary says how it was read (round 14).
 await c.dice("that's all, thanks");assert.equal(c.ultima.kind,'confirm');assert.match(JSON.stringify(c.ultima.card.fields),/Please check.*all 7/);
 assert.equal(lineasLeidas([{...linea}],['trimming 7 palm trees, 7000 per tree'])[0].precio,null);
 assert.equal(lineasLeidas([{...linea,es_por_unidad:true}],['trimming 7 palm trees, 7000 per tree'])[0].precio,7000);
});
test('a fact is not taken for another matter, and the phone of who charges is not the client\'s',async()=>{
 const l=[{trabajo:'Mantenimiento de aires',cantidad:3,precio:30000,es_por_unidad:true},{trabajo:'Recarga de gas',cantidad:1,precio:22000}];
 const c=conversar(motor,cotizacion,con(Q(),Q({accion:'otra_cosa',cliente:'Ana Lucía Brenes'}),Q({lineas:l,cliente:'Ana Lucía Brenes',iva:'sin'}),Q({lineas:l,cliente:'Ana Lucía Brenes',iva:'sin',descuento:{porcentaje:10,monto:0,solo_en:'mantenimiento',solo_nota:false}})));
 await c.abre('necesito una cotización para una clienta');const t=await c.dice('doña Ana Lucía Brenes, en Curridabat');assert.equal(t.via,'flujo');
 await c.dice('mantenimiento de 3 aires a 30000 c/u y recarga de gas 22000, sin iva');await c.dice('Refrigeración Jiménez, Esteban 8888-3349, y 10% de descuento en el mantenimiento');
 assert.match(campo(c,'Quien cotiza')??'',/^$|Jiménez/);
 const f=JSON.stringify(c.ultima.card.fields);assert.match(f,/103/);assert.doesNotMatch(campo(c,'Cliente'),/8888/);
});
test('a letter in the other language keeps numbers, names and dates',()=>{
 const f="they charged me an annual fee, 35,000 colones, on December 3\nthe bank is Banco del Valle Verde\ncan you write it in Spanish?";
 assert.equal(idiomaDicho('can you write it in Spanish?')?.idioma,'es');assert.equal(idiomaDicho('hablo inglés bien y atiendo en inglés'),null);
 assert.ok(valeTraducida('El 3 de diciembre me cobraron una anualidad de 35 000 colones.',f));
 for(const x of ['El 4 de diciembre me cobraron.','Me cobraron en enero.','La señora Marta Solís me lo dijo.','Siempre he sido una clienta responsable.'])assert.ok(!valeTraducida(x,f),x);
});
test('the IVA is not decided by a message about something else',async()=>{
 const linea={trabajo:'Cubetas de pintura',cantidad:3,precio:48000,es_por_unidad:true};
 const c=conversar(motor,cotizacion,con(Q({lineas:[linea],cliente:'Ana Brenes'}),Q({lineas:[{...linea,cantidad:4}],cliente:'Ana Brenes',iva:'aparte'})));
 await c.abre('cotización para una clienta, Ana Brenes, 3 cubetas de pintura a 48000 cada una');assert.equal(c.ultima.kind,'confirm');
 await c.dice('ah no, son 4 cubetas');assert.equal(c.ultima.kind,'confirm');assert.match(campo(c,'IVA'),/No especificado/);assert.match(campo(c,'Total'),/192/);
 await c.dice('ya, gracias');assert.equal(c.ultima.kind,'confirm');
});
test('what the model did not read is read before closing',async()=>{
 const linea={trabajo:'Portones',cantidad:3,precio:210000,es_por_unidad:true},todo={lineas:[linea],cliente:'Ana Brenes',iva:'sin'};
 const c=conversar(motor,cotizacion,con(Q(todo),{},Q({...todo,notas:['garantía de 3 meses']})));
 await c.abre('cotización para una clienta, Ana Brenes, 3 portones a 210 mil cada uno sin iva');assert.equal(c.ultima.kind,'confirm');
 await c.dice('garantía de 3 meses');await c.dice('listo, gracias');
 assert.equal(c.ultima.kind,'confirm');assert.match(JSON.stringify(c.ultima.card.fields),/arantía de 3 meses/);assert.equal(c.estado.datos.sin_leer,undefined);
 const l=C({firma:'Mauricio Vindas',parrafos:['Pago 250 mil y me quiere cobrar 320 mil desde febrero.']});
 const k=conversar(motor,carta,con(l,{},{...l,parrafos:[...l.parrafos,'Quisiera proponerle 270 mil.']}));
 await k.abre('una carta para el dueño de la casa, pago 250 mil y me quiere cobrar 320 mil desde febrero, soy Mauricio Vindas');
 await k.dice('quisiera proponerle 270');await k.dice('así déjela');assert.match(campo(k,'Carta'),/270/);
});
