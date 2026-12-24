import test from 'node:test';
import assert from 'node:assert/strict';
import {ctxDe,pro} from './_crear-helpers.mjs';
import {conversar} from './_flujos.mjs';
const motor=await import('../../src/lib/asistente/flujos/motor.ts');
const una=async n=>(await import(`../../src/lib/asistente/flujos/documentos/${n}.ts`)).default;
const cv=await una('cv'),cotizacion=await una('cotizacion');
const {repartir,hablaDeLineas}=await import('../../src/lib/asistente/flujos/documentos/entero.ts');
const {servidorDeDocumentos}=await import('../../src/lib/asistente/flujos/documentos/servidor.ts');
const {objetivoDe}=await import('../../src/lib/asistente/objetivo.ts');
const {quoteTotals,desgloseQuote,sanitizeQuoteItems,dineroDeQuote,ivaSinEspecificar}=await import('../../src/lib/quotes.ts');
const {cotizaASuCliente}=await import('../../src/lib/asistente/interpretar.ts');
Object.assign(servidorDeDocumentos,{cuenta:async()=>({nombre:'Karla Jiménez',correo:'karla@example.com',telefono:'88887777',ubicacion:'',enlace:''}),ultimoCv:async()=>null,guardarCotizacion:async()=>{return {ok:true,id:'q1',numero:7,codigo:'abc'};}});
let llamadas=0;
const con=(...respuestas)=>{let i=0;llamadas=0;return {...ctxDe(pro),ia:async(_p,_n,validar)=>{llamadas++;return validar(respuestas[Math.min(i++,respuestas.length-1)]);}};};
const campo=(c,l)=>c.ultima.card?.fields.find(f=>f.label===l)?.value??'';
const Q=(o={})=>({accion:'seguir',lineas:[],cliente:'',quien_cotiza:'',negocio:'',telefono_propio:'',iva:'',dias:0,notas:[],descuento:{porcentaje:0,monto:0,solo_en:'',solo_nota:false},pregunta:'',...o});
const V=(o={})=>({accion:'seguir',puesto:'',da_igual_el_puesto:false,trabajos:[],estudios:[],habilidades:[],idiomas:[],nombre:'',ubicacion:'',telefono:'',correo:'',resumen:'',...o});

test('a quote in dollars finishes in dollars, with cents, and is never converted',async()=>{
 const l=[{trabajo:'Instalación de lámparas',cantidad:3,precio:42.5,es_por_unidad:true},{trabajo:'Visita',cantidad:1,precio:30}];
 const c=conversar(motor,cotizacion,con(Q({lineas:l,cliente:'Laura Vega'})));
 await c.abre('cotización para Laura Vega: instalación de 3 lámparas a $42.50 cada una y la visita $30');
 assert.equal(c.ultima.kind,'confirm',JSON.stringify(c.ultima).slice(0,300));assert.equal(campo(c,'Total'),'$157.50');assert.doesNotMatch(JSON.stringify(c.ultima.card),/₡/);
});
test('the saved quote keeps the currency and the cents',()=>{
 const items=sanitizeQuoteItems([{description:'Lámpara',quantity:3,unit_price:42.5,currency:'USD',otra:1}]);
 assert.deepEqual(items,[{description:'Lámpara',quantity:3,unit_price:42.5,currency:'USD'}]);
 const t=quoteTotals(items,'mas_iva');assert.deepEqual(t,{subtotal:127.5,tax_amount:16.58,total:144.08});
 assert.equal(desgloseQuote({subtotal:128,tax_amount:17,total:144,tax_mode:'mas_iva',items}).total,144.08);
 assert.equal(dineroDeQuote({items},1250),'$1,250');
 assert.deepEqual(sanitizeQuoteItems([{description:'X',quantity:1,unit_price:10.6,currency:'EUR'}]),[{description:'X',quantity:1,unit_price:11}]);
});
test('a tax nobody mentioned is not decided: the document says so',async()=>{
 const c=conversar(motor,cotizacion,con(Q({lineas:[{trabajo:'Cambio de malla',cantidad:1,precio:85000}],cliente:'Rosa Mora',iva:'sin'})));
 await c.abre('cotización para Rosa Mora, cambio de malla 85 mil');
 assert.equal(c.ultima.kind,'confirm');assert.match(campo(c,'IVA'),/No especificado/);assert.equal(campo(c,'Total, sin IVA'),'');
 const items=sanitizeQuoteItems([{description:'Malla',quantity:1,unit_price:85000,tax_unspecified:true}]);
 assert.ok(ivaSinEspecificar({items,tax_mode:'exento'}));assert.ok(!ivaSinEspecificar({items:[{description:'Malla',quantity:1,unit_price:85000}],tax_mode:'exento'}));
});
test('one of the two is smaller: the units do not grow',()=>{
 const antes=[{descripcion:'Baño de perros grandes',cantidad:2,precio:18000},{descripcion:'Corte de uñas',cantidad:2,precio:4000}];
 const mal=[...antes,{descripcion:'Baño de perro pequeño',cantidad:1,precio:12000}];
 const r=repartir(antes,mal,'ah, uno de los dos es pequeño, ese a 12 mil');
 assert.equal(r.reduce((n,x)=>n+x.cantidad*x.precio,0),38000);
 assert.deepEqual(repartir(antes,mal,'agregue también un baño de perro pequeño a 12 mil'),mal);
});
test('a message about something else leaves the lines as they were',()=>{
 const hay=[{descripcion:'Lavado de sillón',cantidad:2,precio:15000}];
 assert.ok(!hablaDeLineas('mi negocio es Limpio Total, 8888 6614, incluye IVA',hay));
 for(const x of ['son 3','el lavado mejor a 20 mil','quite lo segundo','algunos son más pequeños'])assert.ok(hablaDeLineas(x,hay),x);
});
test('a correction that can be read two ways gets one question, once',async()=>{
 const l=[{trabajo:'Limpieza de ventanas',cantidad:6,precio:5000,es_por_unidad:true}],q={lineas:l,cliente:'Rosa Mora'};
 const c=conversar(motor,cotizacion,con(Q(q),Q({...q,pregunta:'¿Cuántas ventanas son más pequeñas y a qué precio?'}),Q({...q,pregunta:'¿Cuántas?'})));
 await c.abre('cotización para Rosa Mora, limpieza de 6 ventanas a 5000 cada una');assert.equal(c.ultima.kind,'confirm');
 await c.dice('algunas son más pequeñas');assert.equal(c.ultima.kind,'question');assert.match(c.ultima.text,/Cuántas ventanas/);
 await c.dice('no, déjelas igual');assert.equal(c.ultima.kind,'confirm',JSON.stringify(c.ultima).slice(0,200));
});
test('who charges goes in the document and is not the client',async()=>{
 const c=conversar(motor,cotizacion,con(Q({lineas:[{trabajo:'Lavado de sillón',cantidad:1,precio:35000}],cliente:'Laura Vega',quien_cotiza:'Esteban Ruiz',negocio:'Limpio Total',telefono_propio:'8888-6614'})));
 await c.abre('cotización para Laura Vega, lavado de sillón 35 mil. soy Esteban Ruiz de Limpio Total, mi número es 8888 6614');
 assert.match(campo(c,'Quien cotiza'),/Esteban Ruiz, Limpio Total, tel\. 8888-6614/);assert.doesNotMatch(campo(c,'Cliente'),/8888|Esteban/);
});
test('«la pintada de mi casa» is somebody looking for a painter',()=>{
 for(const x of ['me cotiza la pintada de mi casa?','cuánto me cobra por la pintada de la casa'])assert.equal(objetivoDe(x,'es')?.servicio,'pintura',x);
});

const caja={puesto:'Cajera',lugar:'Super Uno',fechas:'2019 a 2022',funciones:'cobraba, acomodaba góndolas'};
test('the résumé is read whole, with one call and nothing nobody said',async()=>{
 const c=conversar(motor,cv,con(V({puesto:'Cajera',trabajos:[caja,{puesto:'Gerente',lugar:'Banco Central',fechas:'2010 a 2015',funciones:'dirigía'}],estudios:['Bachillerato, Liceo de Atenas, 2015','Maestría en Finanzas'],habilidades:['Excel','Liderazgo','Cédula 1 1234 5678'],idiomas:['Español','Mandarín'],resumen:'Trabajé como cajera en Super Uno de 2019 a 2022. Soy una líder extraordinaria.'})));
 await c.abre('hágame el currículum, busco de cajera. trabajé de cajera en Super Uno de 2019 a 2022, cobraba y acomodaba góndolas. saqué bachillerato en el Liceo de Atenas en 2015, sé Excel, hablo español. mi cédula es 1 1234 5678');
 assert.equal(llamadas,1);assert.equal(c.ultima.kind,'confirm',JSON.stringify(c.ultima).slice(0,300));
 const f=JSON.stringify(c.ultima.card.fields);assert.match(f,/Super Uno/);assert.match(f,/Liceo de Atenas/);assert.match(f,/Excel/);
 assert.doesNotMatch(f,/Banco|Maestr|Liderazgo|Mandar|líder|1234/);assert.match(campo(c,'Presentación'),/cajera en Super Uno/);
});
test('years of experience in all are not the dates of one job, and dates stay with their job',async()=>{
 const c=conversar(motor,cv,con(V({puesto:'Chofer',trabajos:[{puesto:'Chofer',lugar:'Dos Pinos',fechas:'8 años',funciones:'repartía leche'}],estudios:['Noveno año'],habilidades:['Licencia B1'],idiomas:['Español']})));
 await c.abre('currículum de chofer, tengo 8 años de experiencia. fui chofer en Dos Pinos, repartía leche. noveno año, licencia B1, español');
 assert.equal(c.ultima.kind,'question');assert.match(c.ultima.text,/de qué año a qué año/i);assert.doesNotMatch(c.ultima.text,/dónde fue/);
 await c.dice('no me acuerdo');assert.equal(c.ultima.kind,'confirm',JSON.stringify(c.ultima).slice(0,200));assert.doesNotMatch(campo(c,'Experiencia'),/8 años/);
});
test('what is missing is asked once each, and «no» or «eso es todo» finish it',async()=>{
 const r=V({puesto:'Cajera',trabajos:[caja]});
 const c=conversar(motor,cv,con(r));await c.abre('hágame un currículum de cajera, trabajé de cajera en Super Uno de 2019 a 2022, cobraba y acomodaba góndolas');
 assert.match(c.ultima.text,/estudió/);await c.dice('no');assert.match(c.ultima.text,/sabe hacer/);await c.dice('eso es todo');assert.equal(c.ultima.kind,'confirm',JSON.stringify(c.ultima).slice(0,200));
});
test('units left over after dividing a line are counted, and a quantity nobody said is asked',async()=>{
 const c=conversar(motor,cotizacion,con(Q({lineas:[{trabajo:'Cámaras',cantidad:5,precio:120,es_por_unidad:true}],cliente:'Mark Dunn'}),Q({lineas:[{trabajo:'Cámaras',cantidad:3,precio:120,es_por_unidad:true},{trabajo:'Cámaras sencillas',cantidad:2,precio:85,es_por_unidad:true}],cliente:'Mark Dunn'})));
 await c.abre('cotización en dólares para Mark Dunn, 5 cámaras a $120 cada una');await c.dice('dos de las cámaras son sencillas, esas a 85');assert.equal(campo(c,'Total'),'$530');
 const r=conversar(motor,cotizacion,con(Q({lineas:[{trabajo:'Visita semanal',cantidad:4,precio:20000,es_por_unidad:true}],cliente:'Rosa Mora'})));
 await r.abre('cotización para Rosa Mora, visita semanal a 20 mil por visita');assert.equal(r.ultima.kind,'question');assert.match(r.ultima.text,/Cuántas unidades/);
});
test('what was noted is not lost between readings, and contact taken out stays out',async()=>{
 const base={puesto:'Cajera',trabajos:[caja],estudios:['Noveno año'],idiomas:['Español']};
 const c=conversar(motor,cv,con(V({...base,habilidades:['Excel'],correo:'k@example.com'}),V(base)));
 await c.abre('currículum de cajera, trabajé de cajera en Super Uno de 2019 a 2022, cobraba y acomodaba góndolas. noveno año, sé Excel, español. k@example.com');
 assert.match(campo(c,'Correo'),/k@example/);await c.dice('vivo en Grecia');assert.match(campo(c,'Habilidades'),/Excel/);
 await c.dice('quíteme el correo');assert.equal(campo(c,'Correo'),'');
 await c.dice('¿cuánto cuesta esto?');assert.match(c.ultima.text,/gratis/i);await c.dice('listo, termínelo por favor');assert.equal(c.ultima.kind,'confirm');
});
test('what could not be read is read before closing, and an unanswered doubt stays in sight',async()=>{
 const a={trabajo:'Instalar abanicos',cantidad:5,precio:40,es_por_unidad:true},b={trabajo:'Abanicos altos',cantidad:2,precio:65,es_por_unidad:true};
 const c=conversar(motor,cotizacion,con(Q({lineas:[a],cliente:'Rosa Mora'}),null,Q({lineas:[a,b],cliente:'Rosa Mora',notas:['La mitad por adelantado']})));
 await c.abre('cotización para Rosa Mora: instalar 5 abanicos a $40 cada uno');await c.dice('quiere 2 abanicos altos más, a $65 cada uno');await c.dice('la mitad por adelantado');assert.equal(campo(c,'Total'),'$330');
 const q={lineas:[{trabajo:'Paneles',cantidad:10,precio:210,es_por_unidad:true}],cliente:'Rosa Mora'};
 const d=conversar(motor,cotizacion,con(Q(q),Q({...q,pregunta:'¿Cuántos paneles son de $260?'}),Q({...q,notas:['Garantía de 2 años']})));
 await d.abre('cotización para Rosa Mora: 10 paneles a $210 cada uno');await d.dice('algunos paneles son de $260');await d.dice('garantía de 2 años');
 assert.match(campo(d,'Falta aclarar'),/Cuántos paneles/);await d.dice('listo');assert.match(campo(d,'Falta aclarar'),/Cuántos paneles/);
});
test('the dates they do not want are taken out even after a reading that failed',async()=>{
 const t={puesto:'Camarera',lugar:'Hotel Colinas',fechas:'2014 a 2017',funciones:'limpiaba cuartos'},v={puesto:'Camarera',trabajos:[t],estudios:['Noveno año'],habilidades:['Orden'],idiomas:['Español']};
 const c=conversar(motor,cv,con(V(v),null,V({...v,trabajos:[{...t,fechas:''}]})));
 await c.abre('currículum: busco de camarera. fui camarera en Hotel Colinas de 2014 a 2017, limpiaba cuartos. noveno año, orden, español');
 await c.dice('lo del hotel mejor no lo ponga con las fechas exactas, solo que trabajé ahí');await c.dice('así déjelo');assert.doesNotMatch(campo(c,'Experiencia'),/2014/);
});
test('a quote in dollars is asked for by who charges',()=>{
 for(const x of ['hola, cotización en dólares porfa','need a quote in dollars'])assert.ok(cotizaASuCliente(x),x);assert.ok(!cotizaASuCliente('me cotiza en dólares la pintada de mi casa'));
});
test('«déjelo así nomás» keeps the quote, and «40 plates at 7500» is the price of each one',async()=>{
 const c=conversar(motor,cotizacion,con(Q({lineas:[{trabajo:'Platos',cantidad:40,precio:7500,es_por_unidad:false}],cliente:'Rosa Mora'})));
 await c.abre('cotización para Rosa Mora, 40 platos a 7500');assert.match(campo(c,'Total'),/300/);
 for(const x of ['dejelo así nomás','déjelo así entonces']){await c.dice(x);assert.equal(c.ultima.kind,'confirm',x);}
});
test('what was corrected does not come back: not in the letter nor in the résumé',async()=>{
 const carta=await una('carta'),L=p=>({accion:'seguir',tipo:'otra',asunto:'Hueco en la calle',firma:'Xinia Alpízar',para:'Municipalidad de Poás',puesto:'',empresa:'',hay_contenido:true,parrafos:p});
 const c=conversar(motor,carta,con(L(['Frente a mi casa hay un hueco.','Ya se cayeron dos motos.','Le agradezco su atención.']),L(['Frente a mi casa hay un hueco.','Ya se cayeron tres motos.','Le agradezco su atención.'])));
 await c.abre('ocupo una carta para la municipalidad de Poás, soy Xinia Alpízar, frente a mi casa hay un hueco y ya se cayeron dos motos');await c.dice('fueron tres motos, me dijo mi vecino');
 assert.match(JSON.stringify(c.ultima),/tres motos/);assert.doesNotMatch(JSON.stringify(c.ultima.card?.fields??c.ultima),/dos motos/);
 const v={puesto:'Chofer',trabajos:[caja],estudios:['Sexto grado'],idiomas:['Español']},d=conversar(motor,cv,con(V({...v,habilidades:['Licencia B1','Montacargas']}),V({...v,habilidades:['Licencia B2','Montacargas']})));
 await d.abre('currículum, busco de chofer. cajera en Super Uno de 2019 a 2022, cobraba, acomodaba góndolas. sexto grado, licencia B1, montacargas, español');await d.dice('ah y la licencia es B2, no B1');
 assert.match(campo(d,'Habilidades'),/B2/);assert.doesNotMatch(campo(d,'Habilidades'),/B1/);
});
test('a discount already taken off stays when a later message talks about something else',async()=>{
 const l=[{trabajo:'Baño perro grande',cantidad:1,precio:22000,es_por_unidad:true},{trabajo:'Baño perro pequeño',cantidad:1,precio:15000,es_por_unidad:true}],de=(solo_nota,porcentaje=10)=>({porcentaje,monto:0,solo_en:'',solo_nota}),b={lineas:l,cliente:'Rosa Mora'};
 const c=conversar(motor,cotizacion,con(Q(b),Q({...b,descuento:de(false)}),Q({...b,negocio:'Patitas Felices',iva:'incluido',descuento:de(true),notas:['10% de descuento sobre el total']}),Q({...b,negocio:'Patitas Felices',iva:'incluido'})));
 await c.abre('cotización para Rosa Mora, baño perro grande 22000 y baño perro pequeño 15000');await c.dice('hágale 10% de descuento');assert.match(campo(c,'Total'),/33.300/);
 await c.dice('mi negocio es Patitas Felices, los precios ya incluyen IVA');assert.match(campo(c,'Total'),/33.300/);
 await c.dice('mejor sin el descuento');assert.match(campo(c,'Total'),/37.000/);
});
test('a client name is never a way out, even if the model reads it so',async()=>{
 const c=conversar(motor,cotizacion,con(Q(),Q({accion:'cancelar',cliente:'Ana Lucía Brenes'})));
 await c.abre('necesito hacer una cotización para una clienta');await c.dice('doña Ana Lucía Brenes, en Curridabat');
 assert.equal(c.ultima.kind,'question');assert.ok(c.ultima.flujo);
 await c.dice('listo');assert.equal(c.ultima.kind,'question','no document without a single work');
});
test('«10% off» with no condition is taken off even if the model leaves it as a note; with a condition it is only a note',async()=>{
 const b={lineas:[{trabajo:'Baño de perro',cantidad:1,precio:20000,es_por_unidad:true}],cliente:'Rosa Mora'};
 for(const [dice,total] of [['hágale 10% de descuento por ser la primera vez',/18.000/],['10% de descuento si paga de contado',/20.000/]]){
  const c=conversar(motor,cotizacion,con(Q(b),Q({...b,notas:[dice],descuento:{porcentaje:10,monto:0,solo_en:'',solo_nota:true}})));
  await c.abre('cotización para Rosa Mora, baño de perro 20000');await c.dice(dice);assert.match(campo(c,'Total'),total,dice);
 }
});
