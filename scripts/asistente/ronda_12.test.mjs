import test from 'node:test';
import assert from 'node:assert/strict';
import {ctxDe,pro} from './_crear-helpers.mjs';
import {conversar} from './_flujos.mjs';
const motor=await import('../../src/lib/asistente/flujos/motor.ts');
const una=async n=>(await import(`../../src/lib/asistente/flujos/documentos/${n}.ts`)).default;
const cv=await una('cv'),cotizacion=await una('cotizacion'),carta=await una('carta');
const {institucion,CUANTAS}=await import('../../src/lib/asistente/flujos/documentos/instituciones.ts');
const {cvDe}=await import('../../src/lib/asistente/flujos/documentos/cv.ts');
const {servidorDeDocumentos}=await import('../../src/lib/asistente/flujos/documentos/servidor.ts');
const cuenta={nombre:'Karla Jiménez',correo:'karla@example.com',telefono:'88887777',ubicacion:'',enlace:''};
Object.assign(servidorDeDocumentos,{cuenta:async()=>cuenta,ultimoCv:async()=>null});
let llamadas=0,pedidos=[];
const con=(respuestas,o={})=>{let i=0;llamadas=0;pedidos=[];return {...ctxDe(pro),...o,ia:async(p,_n,validar)=>{llamadas++;pedidos.push(p);const r=respuestas[Math.min(i++,respuestas.length-1)];return validar(typeof r==='function'?r(p):r);}};};
const lecturas=()=>pedidos.filter(p=>/Recibe todo lo que la persona escribi/.test(p.system)).length;
const en={locale:'en'},campo=(c,l)=>c.ultima.card?.fields.find(f=>f.label===l)?.value??'';
const V=(o={})=>({accion:'seguir',puesto:'Cajera',da_igual_el_puesto:false,trabajos:[],estudios:[],habilidades:['Excel'],idiomas:['Español'],nombre:'',ubicacion:'',telefono:'',correo:'',resumen:'',...o});
const Q=(o={})=>({accion:'seguir',lineas:[],cliente:'',quien_cotiza:'',negocio:'',telefono_propio:'',iva:'',dias:0,notas:[],descuento:{porcentaje:0,monto:0,solo_en:'',solo_nota:false},pregunta:'',...o});
const caja={puesto:'Cajera',lugar:'Super Uno',fechas:'2019 a 2022',funciones:'cobraba, acomodaba góndolas'};
const ABRE='currículum de cajera, trabajé de cajera en Super Uno de 2019 a 2022, cobraba y acomodaba góndolas, sé Excel, español';
const ULACIT=/Universidad Latinoamericana de Ciencia y Tecnología \(ULACIT\)/;
const limpio=c=>{for(const f of c.ultima.card.fields)for(const l of f.value.split('\n'))assert.doesNotMatch(l,/undefined|null|,\s*$|, \(|\(\)|^\s*[-–,]|[-–]\s*$/,f.label);};

test('«ulacit» alone: the official name, then what and when, one at a time',async()=>{
 const c=conversar(motor,cv,con([V({trabajos:[caja]}),V({trabajos:[caja],estudios:['ulacit']}),V({trabajos:[caja],estudios:['Administración, ULACIT']})]));
 await c.abre(ABRE);assert.match(c.ultima.text,/Qué estudió/);
 await c.dice('ulacit');assert.match(c.ultima.text,/ULACIT.*Qué estudió ahí/s);
 await c.dice('administración');assert.match(c.ultima.text,/En qué años estudió ahí/);
 await c.dice('2015-2019');assert.equal(lecturas(),3,'years need no model');
 assert.equal(c.ultima.kind,'confirm',c.ultima.text);assert.match(campo(c,'Estudios'),/^Administración, Universidad Latinoamericana.*\(ULACIT\) \(2015 – 2019\)$/);limpio(c);
});
test('«ULACIT 2015-2019» and «la U Latina, administración» ask only what is left, also without the model',async()=>{
 for(const [dice,falta,luego,sale] of [['ULACIT 2015-2019',/Qué estudió ahí/,'derecho',/^Derecho, .*ULACIT\) \(2015 – 2019\)/],['la U Latina, administración',/En qué años/,'del 15 al 19',/^Administración, Universidad Latina de Costa Rica.*2015 – 2019/]]){
  const c=conversar(motor,cv,ctxDe(pro));await c.abre('hacer cv');await c.dice('cajera');await c.dice('omitir');await c.dice(dice);assert.match(c.ultima.text,falta,dice);
  await c.dice(luego);for(let i=0;i<8&&c.ultima.kind!=='confirm';i++)await c.dice(i?'omitir':'no');assert.equal(c.ultima.kind,'confirm',c.ultima.text);assert.match(campo(c,'Estudios'),sale);
 }
});
test('«ya le dije» is not an answer; «no me acuerdo» leaves it out neatly',async()=>{
 const r=V({trabajos:[caja],estudios:['Administración, ULACIT']}),c=conversar(motor,cv,con([r]));
 await c.abre(`${ABRE}, estudié administración en la ulacit`);assert.match(c.ultima.text,/En qué años/);
 await c.dice('ya le dije');assert.equal(c.ultima.kind,'question');assert.match(c.ultima.text,/no encuentro ese dato/);
 await c.dice('no me acuerdo');assert.equal(c.ultima.kind,'confirm',c.ultima.text);assert.match(campo(c,'Estudios'),/\(ULACIT\)$/);limpio(c);
 const d=conversar(motor,cv,con([r]));await d.abre(`${ABRE}, estudié administración en la ulacit`);await d.dice('ya le dije, del 2015 al 2019');assert.match(campo(d,'Estudios'),/2015 – 2019/);
 // Said earlier and missed by the first reading: found, not asked twice.
 const f=conversar(motor,cv,con([r,V({trabajos:[caja],estudios:['Administración, ULACIT, 2015 a 2019']})]));await f.abre(`${ABRE}, estudié administración en la ulacit, salí de ahí en 2019 y entré en 2015`);
 if(f.ultima.kind==='question')await f.dice('ya se lo dije arriba');assert.equal(f.ultima.kind,'confirm',f.ultima.text);assert.match(campo(f,'Estudios'),/2015 – 2019/);
});
test('still studying, in both languages',async()=>{
 const c=conversar(motor,cv,con([V({trabajos:[caja],estudios:['Enfermería, Hispanoamericana']})]));await c.abre(`${ABRE}, enfermería en la hispanoamericana`);
 await c.dice('todavía estudio ahí');assert.equal(c.ultima.kind,'confirm',c.ultima.text);assert.match(campo(c,'Estudios'),/Enfermería, Universidad Hispanoamericana.*(?:actual|presente)/i);
 const e=conversar(motor,cv,con([V({puesto:'Cashier',trabajos:[{puesto:'Cashier',lugar:'Super Uno',fechas:'2019 to 2022',funciones:'served customers'}],estudios:['Business, UCR'],idiomas:['English']})],en));
 await e.abre('make my resume, cashier at Super Uno from 2019 to 2022, served customers, Excel, English, business at UCR');assert.match(e.ultima.text,/Business.*What years did you study there/s);
 await e.dice("I'm still studying");assert.equal(e.ultima.kind,'confirm',e.ultima.text);assert.match(campo(e,'Education'),/Business, Universidad de Costa Rica \(UCR\).*present/i);
});
test('several studies in one message: each one keeps its parts, and only the missing one is asked',async()=>{
 const t='bachillerato en el Liceo de Atenas en 2010, administración en la ulacit 2015 a 2019 y un curso de Excel en el INA';
 const c=conversar(motor,cv,con([V({trabajos:[caja],estudios:['Bachillerato, Liceo de Atenas, 2010','Administración, ulacit, 2015 a 2019','Curso de Excel, INA']})]));
 await c.abre(`${ABRE}. ${t}`);assert.match(c.ultima.text,/Curso de Excel.*años/s);await c.dice('en el 2020');assert.equal(c.ultima.kind,'confirm',c.ultima.text);
 const l=campo(c,'Estudios').split('\n');assert.equal(l.length,3);assert.match(l[0],/Liceo de Atenas \(2010\)/);assert.match(l[1],/ULACIT.*2015 – 2019/);assert.match(l[2],/Aprendizaje \(INA\) \(2020\)/);
});
test('a job with no dates: asked again at most once, then it goes without them',async()=>{
 const sin={...caja,fechas:''},c=conversar(motor,cv,con([V({trabajos:[sin],estudios:['Noveno año']})]));
 await c.abre('currículum de cajera, trabajé de cajera en Super Uno, cobraba y acomodaba góndolas, noveno año, sé Excel, español');assert.match(c.ultima.text,/Cajera.*De qué año a qué año/s);
 await c.dice('fue hace mucho');assert.equal(c.ultima.kind,'question');assert.match(c.ultima.text,/todavía me falta ese dato/);
 await c.dice('uy ni idea la verdad');assert.equal(c.ultima.kind,'confirm',c.ultima.text);assert.match(campo(c,'Experiencia'),/^Cajera, Super Uno\n/);limpio(c);
 const d=conversar(motor,cv,con([V({trabajos:[{puesto:'',lugar:'Super Uno',fechas:'',funciones:''}]})]));await d.abre('currículum, trabajé en Super Uno');await d.dice('busco de cajera');
 assert.match(d.ultima.text,/Qué puesto tenía ahí/);
});
test('«así está bien» closes every gap at once',async()=>{
 const c=conversar(motor,cv,con([V({trabajos:[{...caja,fechas:'',funciones:''}],estudios:['ulacit','INA']})]));
 await c.abre('currículum de cajera, trabajé de cajera en Super Uno, estudié en la ulacit y en el INA, sé Excel, español');assert.equal(c.ultima.kind,'question');
 await c.dice('así está bien');assert.equal(c.ultima.kind,'confirm',c.ultima.text);limpio(c);assert.match(campo(c,'Estudios'),ULACIT);
});
test('a correction at the summary: «no, es la Latina»',async()=>{
 const c=conversar(motor,cv,con([V({trabajos:[caja],estudios:['Administración, ULACIT, 2015 a 2019']})]));await c.abre(`${ABRE}, administración en la ulacit de 2015 a 2019`);
 assert.match(campo(c,'Estudios'),ULACIT);await c.dice('no, es la Latina');assert.equal(c.ultima.kind,'confirm');assert.match(campo(c,'Estudios'),/^Administración, Universidad Latina de Costa Rica.*2015 – 2019/);assert.doesNotMatch(campo(c,'Estudios'),/ULACIT/);
 const cvs=cvDe(c.estado.datos,'es',cuenta);assert.equal(cvs.educacion?.length??cvs.estudios?.length??1,1);
});
test('an acronym of several institutions is asked, not guessed',async()=>{
 const c=conversar(motor,cv,con([V({trabajos:[caja],estudios:['Derecho, UC, 2010']})]));await c.abre(`${ABRE}, derecho en la uc en 2010`);
 assert.match(c.ultima.text,/Cuál de estas es/);await c.dice('la católica');assert.equal(c.ultima.kind,'confirm',c.ultima.text);assert.match(campo(c,'Estudios'),/Universidad Católica de Costa Rica/);
});
test('language level and contact are asked once and can be skipped',async()=>{
 const c=conversar(motor,cv,con([V({trabajos:[caja],estudios:['Noveno año'],idiomas:['Español','Inglés']})]));await c.abre(`${ABRE}, inglés, noveno año`);
 assert.match(c.ultima.text,/Qué nivel tiene de inglés/);await c.dice('intermedio');assert.equal(c.ultima.kind,'confirm',c.ultima.text);assert.match(campo(c,'Idiomas'),/Inglés \(intermedio\)/);
 servidorDeDocumentos.cuenta=async()=>({...cuenta,telefono:'',correo:''});
 try{const d=conversar(motor,cv,con([V({trabajos:[caja],estudios:['Noveno año']})]));await d.abre(`${ABRE}, noveno año`);assert.match(d.ultima.text,/teléfono/);await d.dice('8888 1234');assert.match(d.ultima.text,/correo/);await d.dice('no tengo');assert.equal(d.ultima.kind,'confirm',d.ultima.text);limpio(d);}finally{servidorDeDocumentos.cuenta=async()=>cuenta;}
});
test('institutions: variants, typos and what is not in the table',()=>{
 assert.ok(CUANTAS>=50);
 for(const [x,re] of [['ulasit',ULACIT],['tec',/Tecnológico de Costa Rica/],['University of Costa Rica',/Universidad de Costa Rica/],['la uned',/Estatal a Distancia/]])assert.match(institucion(x,true)?.nombre??'',re,x);
 for(const x of ['Universidad Nacional de Colombia','Academia Los Robles'])assert.equal(institucion(x,true)?.nombre,undefined,x);
});

// ------------------------------------------------------------------ the quote, dictated
const {clienteDictado,trabajoDictado}=await import('../../src/lib/asistente/flujos/documentos/cotizacion.ts');
const {idiomaDicho,sinCedula,dictado,valeLaTraduccion}=await import('../../src/lib/asistente/flujos/documentos/idioma.ts');
const {sanitizeQuoteItems,idiomaDeQuote}=await import('../../src/lib/quotes.ts');
let guardadas=[];
Object.assign(servidorDeDocumentos,{guardarCotizacion:async b=>{guardadas.push(b);return {ok:true,id:b.documentId,numero:'0001',archivo:'Q.pdf'};},guardarDocumento:async o=>{guardadas.push(o);return {ok:true};}});
const crea=async(f,c)=>f.execute(c.estado.datos,c.ctx??ctxDe(pro));
const DICTADA='Necesito cambiar tres tomas, la cédula es 1-0000-0000, el nombre es Carlos Mora, WhatsApp es 88888888, correo cliente arroba ejemplo.com';
test('the dictated quote: client, WhatsApp and e-mail are taken, and only the price is asked',async()=>{
 for(const modelo of [true,false]){
  const linea={trabajo:'Cambiar tomas',cantidad:3,precio:null,es_por_unidad:true},c=conversar(motor,cotizacion,modelo?con([Q(),Q({lineas:[linea]}),Q({lineas:[{...linea,precio:15000}]})]):ctxDe(pro));
  await c.abre('Hacer una cotización');assert.equal(c.ultima.kind,'question');await c.dice(DICTADA.replace('tomas','somas'));
  assert.match(c.ultima.text,/[Cc]uánto cobra/,JSON.stringify(c.ultima).slice(0,400));assert.match(c.ultima.text,/tomas/);
  const e=JSON.stringify(c.estado.datos.lineas)+String(c.estado.datos.charla??'');assert.doesNotMatch(e,/0000|88888888|arroba|ejemplo/);
  if(modelo)assert.doesNotMatch(JSON.stringify(pedidos),/0000-?0000|88888888|ejemplo\.com/,'private data does not go to the model');
  await c.dice('15 mil cada una');for(let i=0;i<4&&c.ultima.kind==='question';i++)await c.dice(/IVA/.test(c.ultima.text)?'sin iva':'omitir');
  assert.equal(c.ultima.kind,'confirm',c.ultima.text);assert.match(campo(c,'Cliente'),/Carlos Mora\n8888-8888\ncliente@ejemplo\.com/);assert.match(campo(c,'Cédula del cliente'),/1-0000-0000/);assert.match(campo(c,'Total')||campo(c,'Total, sin IVA'),/45/);
  guardadas=[];const r=await crea(cotizacion,c);assert.ok(r.ok,r.error);const b=guardadas[0];assert.equal(b.clientCedula,'100000000');assert.equal(b.clientEmail,'cliente@ejemplo.com');assert.equal(b.clientPhone,'88888888');assert.equal(b.documentLang,'es');assert.doesNotMatch(JSON.stringify([b.items,b.notes]),/0000|Carlos/);
 }
});
test('in English, and what each rule takes and leaves',()=>{
 const e=dictado('I need to change three outlets, the name is John Smith, phone number is 8888 8888, email john dot smith at example dot com'),c=clienteDictado(e);
 assert.deepEqual([c.nombre,c.telefono,c.correo],['John Smith','88888888','john.smith@example.com']);assert.equal(trabajoDictado(c.resto),'Change 3 outlets');
 assert.equal(dictado('ana punto mora arroba gmail punto com'),'ana.mora@gmail.com');assert.equal(dictado('meet me at the shop, work at Super Uno'),'meet me at the shop, work at Super Uno');
 assert.deepEqual(sinCedula('pintar un cuarto, cédula 2 0345 0678, a 40 mil'),{texto:'pintar un cuarto, a 40 mil',cedula:'203450678'});assert.equal(sinCedula('3 puertas a 45000 y 1 portón a 210000').cedula,'');
 for(const x of ['soy Esteban, de Refrigeración Jiménez, WhatsApp 8888-3349','mi correo es ana@example.com'])assert.deepEqual([clienteDictado(x).telefono,clienteDictado(x).correo],['',''],x);
 for(const x of ['el cliente es de Heredia','mi negocio se llama Taller Zúñiga','el cliente es una empresa'])assert.equal(clienteDictado(x).nombre,'',x);
 assert.equal(clienteDictado('la clienta se llama rosa mora y son dos puertas').nombre,'Rosa Mora');assert.equal(trabajoDictado('pintar dos cuartos por treinta y cinco mil'),'pintar 2 cuartos por treinta y cinco mil');assert.equal(trabajoDictado('necesito cotizar dos puertas'),'necesito cotizar 2 puertas');
});
test('the quote asks one thing at a time: the work, its price, who it is for',async()=>{
 const l={trabajo:'Pintar cuarto',cantidad:1,precio:null,es_por_unidad:true},c=conversar(motor,cotizacion,con([Q(),Q({lineas:[l]}),Q({lineas:[{...l,precio:60000}]}),Q({lineas:[{...l,precio:60000}],cliente:'Ana Mora'})]));
 await c.abre('hacer una cotización');assert.match(c.ultima.text,/Qué trabajo/);await c.dice('pintar un cuarto');assert.match(c.ultima.text,/Cuánto cobra/);await c.dice('60 mil');assert.match(c.ultima.text,/Para quién/);
 await c.dice('Ana Mora');assert.equal(c.ultima.kind,'confirm',c.ultima.text);assert.match(campo(c,'Puede agregar'),/WhatsApp.*IVA.*garantía/);
});

// ------------------------------------------------------------------ the language of the document
const TR=m=>p=>({t:JSON.parse(p.user.split('\n').at(-1)).map(x=>m[x]??x)});
const lineaT={trabajo:'Cambiar 3 tomas',cantidad:1,precio:45000,es_por_unidad:true},TQ={'Cambiar 3 tomas':'Replace 3 outlets','Garantía de 3 meses.':'3-month warranty.'};
test('what asks for the document in another language, and what is a fact',()=>{
 for(const [x,l] of [['en inglés','en'],['hágalo en inglés por favor','en'],['in Spanish please','es'],['can you do it in English?','en'],['ahora páselo al español','es'],['tradúzcalo al inglés','en'],['y también en inglés','en'],['quiero el currículum en inglés','en']])assert.equal(idiomaDicho(x)?.idioma,l,x);
 for(const x of ['hago traducciones en inglés','atiendo llamadas en inglés','I make calls in English','clases de inglés','hablo inglés','doy clases en inglés','textos en español'])assert.equal(idiomaDicho(x),null,x);
 const d=idiomaDicho('hágame un currículum en inglés, soy cajera en Super Uno');assert.equal(d.idioma,'en');assert.match(d.resto,/currículum, soy cajera/);assert.equal(idiomaDicho('inglés',true)?.idioma,'en');assert.equal(idiomaDicho('inglés'),null);
});
test('the translation says the same: numbers, names, no praise',()=>{
 assert.ok(valeLaTraduccion('Cambiar 3 tomas en la casa de Heredia','Replace 3 outlets at the house in Heredia','en'));
 for(const x of ['Replace 4 outlets at the house in Heredia','Replace 3 outlets at the house','Cambiar 3 tomas en la casa de Heredia','Excellent replacement of 3 outlets at the house in Heredia',''])assert.ok(!valeLaTraduccion('Cambiar 3 tomas en la casa de Heredia',x,'en'),x);
});
test('a quote starts in the language of the app, not of the chat, and changes when asked',async()=>{
 const a={lineas:[lineaT],cliente:'Ana Mora',iva:'sin',notas:['garantía de 3 meses']},pide='cotización para una clienta, Ana Mora, cambiar 3 tomas 45 mil, sin iva, garantía de 3 meses';
 const c=conversar(motor,cotizacion,con([Q(a),TR(TQ)],{idiomaApp:'en'}));await c.abre(pide);assert.equal(c.ultima.kind,'confirm',c.ultima.text);
 assert.match(campo(c,'Idioma del documento'),/Inglés/);assert.match(campo(c,'En inglés'),/Replace 3 outlets\n3-month warranty/);guardadas=[];assert.ok((await crea(cotizacion,c)).ok);
 assert.equal(guardadas[0].documentLang,'en');assert.equal(guardadas[0].items[0].description,'Replace 3 outlets');assert.match(guardadas[0].notes,/3-month warranty/);assert.equal(guardadas[0].clientName,'Ana Mora');
 const uno=guardadas[0].documentId;await c.dice('en español');assert.equal(c.ultima.kind,'confirm');assert.match(campo(c,'Idioma del documento'),/Español/);assert.equal(campo(c,'En inglés'),'');
 guardadas=[];assert.ok((await crea(cotizacion,c)).ok);assert.equal(guardadas[0].items[0].description,'Cambiar 3 tomas');assert.equal(guardadas[0].documentId,uno,'not delivered yet: it is the same one');
 // And the other way round: English chat, document in Spanish.
 const e=conversar(motor,cotizacion,con([Q({lineas:[{...lineaT,trabajo:'Replace 3 outlets'}],cliente:'John Smith',iva:'sin'}),TR({'Replace 3 outlets':'Cambiar 3 tomas'})],{locale:'en',idiomaApp:'en'}));
 await e.abre('quote for a customer, John Smith, replace 3 outlets 45,000, no tax');assert.equal(e.ultima.kind,'confirm',e.ultima.text);await e.dice('in Spanish please');assert.match(campo(e,'Document language'),/Spanish/);assert.match(campo(e,'In Spanish'),/Cambiar 3 tomas/);
});
test('without the model it says so, and no half-translated document is made',async()=>{
 const c=conversar(motor,cotizacion,con([Q({lineas:[lineaT],cliente:'Ana Mora',iva:'sin'}),{}],{idiomaApp:'en'}));await c.abre('cotización para una clienta, Ana Mora, cambiar 3 tomas 45 mil, sin iva');
 assert.equal(c.ultima.kind,'confirm',c.ultima.text);assert.match(campo(c,'En inglés'),/Todavía no está traducido/);guardadas=[];const r=await crea(cotizacion,c);assert.equal(r.ok,false);assert.match(r.error,/no lo entrego a medias/);assert.deepEqual(r.campos,['idioma']);assert.equal(guardadas.length,0);
});
test('the résumé in the other language: places and institutions stay, and «inglés» is not a spoken language',async()=>{
 const m={Cajera:'Cashier','Cobraba':'Handled payments','Acomodaba góndolas':'Stocked shelves','Administración':'Business administration','Español':'Spanish','Excel':'Excel','Cobraba, acomodaba góndolas':'Handled payments, stocked shelves'};
 const c=conversar(motor,cv,{...con([]),ia:async(p,_n,v)=>v(/translate the pieces/.test(p.system)?{t:JSON.parse(p.user.split('\n').at(-1)).map(x=>m[x]??(/^Tengo experiencia/.test(x)?'I have experience as a cashier at Super Uno. My skills include Excel.':x))}:/Recibe todo lo que/.test(p.system)?V({trabajos:[caja],estudios:['Administración, ULACIT, 2015 a 2019']}):{})});
 await c.abre(`hágame un currículum en inglés, soy cajera. ${ABRE}, administración en la ulacit de 2015 a 2019`);assert.equal(c.ultima.kind,'confirm',c.ultima.text);
 assert.match(campo(c,'Idioma del documento'),/Inglés/);assert.doesNotMatch(campo(c,'Idiomas'),/Ingl/);guardadas=[];const r=await crea(cv,c);assert.ok(r.ok,`${r.error} ${campo(c,'En inglés')}`);
 const d=guardadas[0].cv;assert.equal(d.idioma,'en');assert.equal(d.experiencia[0].title,'Cashier');assert.equal(d.experiencia[0].organization,'Super Uno');assert.match(JSON.stringify(d.educacion),/Business administration.*Universidad Latinoamericana de Ciencia y Tecnología/);
 assert.equal((await crea(cv,c)).ok,true);await c.dice('en español');assert.equal(c.ultima.kind,'confirm');guardadas=[];await crea(cv,c);assert.equal(guardadas[0].cv.idioma,'es');assert.equal(guardadas[0].cv.experiencia[0].title,'Cajera');
});
test('the letter changes language after it is written, and goes back without translating twice',async()=>{
 const L={accion:'seguir',tipo:'otra',asunto:'Hueco en la calle',firma:'Xinia Alpízar',para:'Municipalidad de Poás',puesto:'',empresa:'',hay_contenido:true,parrafos:['Frente a mi casa hay un hueco grande en la calle.','Ya se cayeron dos motos.']};
 let t=0;const c=conversar(motor,carta,{...ctxDe(pro),ia:async(p,_n,v)=>{if(/translate the pieces/.test(p.system)){t++;return v(TR({'Hueco en la calle':'Pothole in the street','Frente a mi casa hay un hueco grande en la calle.':'There is a big pothole in the street in front of my house.','Ya se cayeron dos motos.':'Two motorcycles have already fallen.'})(p));}return v(L);}});
 await c.abre('ocupo una carta para la municipalidad de Poás, soy Xinia Alpízar, frente a mi casa hay un hueco grande en la calle y ya se cayeron dos motos');assert.equal(c.ultima.kind,'confirm',c.ultima.text);
 await c.dice('en inglés');assert.equal(c.ultima.kind,'confirm');assert.match(campo(c,'Carta'),/big pothole[\s\S]*Two motorcycles/);assert.equal(campo(c,'Asunto'),'Pothole in the street');assert.equal(t,1);
 guardadas=[];const r=await crea(carta,c);assert.ok(r.ok,r.error);assert.equal(guardadas[0].cv.idioma,'en');await c.dice('mejor en español');assert.match(campo(c,'Carta'),/hueco grande/);assert.equal(t,1);
});
test('a letter that would come out incomplete asks for what is missing, once',async()=>{
 const L={accion:'seguir',tipo:'renuncia',asunto:'',firma:'Karla Jiménez',para:'',puesto:'cajera',empresa:'',hay_contenido:true,parrafos:['Por este medio presento mi renuncia al puesto de cajera.','Agradezco la oportunidad que me dieron durante este tiempo.']};
 const c=conversar(motor,carta,con([L]));await c.abre('carta de renuncia, soy Karla Jiménez, cajera, agradezco la oportunidad que me dieron durante este tiempo');
 assert.match(c.ultima.text,/último día/);await c.dice('omitir');assert.match(c.ultima.text,/empresa o lugar/);await c.dice('no sé');assert.equal(c.ultima.kind,'confirm',c.ultima.text);
 const e=conversar(motor,carta,con([L]));await e.abre('carta de renuncia, soy Karla Jiménez, cajera, agradezco la oportunidad que me dieron durante este tiempo');await e.dice('el 15 de enero');assert.match(e.ultima.text,/empresa o lugar/);await e.dice('Super Las Palmas');assert.equal(e.ultima.kind,'confirm',e.ultima.text);assert.equal(e.estado.datos.empresa,'Super Las Palmas');
});
test('the quote keeps the language it was made in; without it, the one of who looks at it',()=>{
 const i=sanitizeQuoteItems([{description:'X',quantity:1,unit_price:10,lang:'en'},{description:'Y',quantity:1,unit_price:10}]);assert.ok(i.every(x=>x.lang==='en'));assert.equal(idiomaDeQuote({items:i},'es'),'en');
 const s=sanitizeQuoteItems([{description:'X',quantity:1,unit_price:10,lang:'fr'}]);assert.ok(!('lang' in s[0]));assert.equal(idiomaDeQuote({items:s},'en'),'en');assert.equal(idiomaDeQuote({items:null},'es'),'es');
});
test('a job post without a schedule asks for it once, and it can be left out',async()=>{
 const empleo=(await import('../../src/lib/asistente/flujos/publicar_empleo.ts')).default,f=(await motor.camposDe?.(empleo,{descripcion:'Atender mesas y cobrar, con buena actitud.'},ctxDe(pro)))??empleo.campos,h=(Array.isArray(f)?f:[]).find(x=>x.clave==='horario_falta');
 assert.equal(h.obligatorio,false);assert.equal(h.aplica({descripcion:'Atender mesas y cobrar, con buena actitud.'},ctxDe(pro)),true);
 for(const d of [{descripcion:'Atender mesas de lunes a viernes.'},{descripcion:'Atender mesas de 8 am a 5 pm.'},{descripcion:'Atender mesas.',horario:'Fines de semana'},{}])assert.equal(h.aplica(d,ctxDe(pro)),false,JSON.stringify(d));
});
