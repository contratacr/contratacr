// node --test scripts/asistente/ronda_13.test.mjs — what the conversations of round 13 left failing.
import test from 'node:test';
import assert from 'node:assert/strict';
process.env.NEXT_PUBLIC_DIR_ENABLED='true';process.env.DIR_ENABLED='true';
const {applyConfirmed,conServidor,dbFalsa,ctxDe,cliente,pro,visitante}=await import('./_crear-helpers.mjs');
import {conversar} from './_flujos.mjs';
const src='../../src/lib/asistente/',doc=src+'flujos/documentos/';
const motor=await import(src+'flujos/motor.ts'),{getFlujo}=await import(src+'flujos/registro.ts'),{decidir}=await import(src+'decidir.ts'),{accionPorReglas}=await import(src+'interpretar.ts');
const cv=(await import(doc+'cv.ts')).default,carta=(await import(doc+'carta.ts')).default,cotizacion=(await import(doc+'cotizacion.ts')).default;
const {telefonoDictado}=await import(doc+'idioma.ts'),{dondeVive,experienciaDicha}=await import(doc+'cv-entero.ts'),{lineaDeRebaja}=await import(doc+'entero.ts');
const {servidorDeDocumentos}=await import(doc+'servidor.ts');
Object.assign(servidorDeDocumentos,{cuenta:async()=>({nombre:'Karla Jiménez',correo:'karla@example.com',telefono:'88887777',ubicacion:'',enlace:''}),ultimoCv:async()=>null});
const con=(respuestas,o={})=>{let i=0;return {...ctxDe(pro),...o,ia:async(_p,_n,validar)=>validar(respuestas[Math.min(i++,respuestas.length-1)])};};
const campo=(c,l)=>c.ultima.card?.fields.find(f=>f.label===l)?.value??'';
const V=(o={})=>({accion:'seguir',puesto:'Cajera',da_igual_el_puesto:false,trabajos:[],estudios:[],habilidades:['Excel'],idiomas:['Español'],nombre:'',ubicacion:'',telefono:'',correo:'',resumen:'',...o});
const L=(o={})=>({accion:'seguir',tipo:'otra',asunto:'Reparación',firma:'',para:'',puesto:'',empresa:'',hay_contenido:true,parrafos:[],...o});
const Q=(o={})=>({accion:'seguir',lineas:[],cliente:'',quien_cotiza:'',negocio:'',telefono_propio:'',iva:'',dias:0,notas:[],descuento:{porcentaje:0,monto:0,solo_en:'',solo_nota:false},pregunta:'',...o});

test('a phone dictated in words; amounts, years and counts are left alone',()=>{
 for(const [dice,sale] of [['mi numero es ocho ocho ocho ocho, cuarenta y cinco, doce','mi numero es 8888 4512'],['eight eight eight eight, oh nine three four','8888 0934'],['cel 8888 cuarenta y cinco doce','cel 8888 4512'],['doble ocho doble ocho veinte treinta y uno','doble ocho doble ocho veinte treinta y uno']])
  if(dice.startsWith('doble'))assert.match(telefonoDictado(dice),/8 ?8|doble/);else assert.equal(telefonoDictado(dice),sale);
 for(const t of ['2 tomas a quince mil, tres a veinte mil','del 2019 al 2021','tres, cuatro o cinco visitas','8888 4512','one or two rooms','25 mil, 30 mil, 45 mil'])assert.equal(telefonoDictado(t),t);
});
test('where the job is is not where they live',()=>{
 const f=[{puesto:'Surf instructor',lugar:'Olas Surf Camp'}];
 assert.equal(dondeVive('Nosara',["I'm a surf instructor in Nosara, 4 seasons at Olas"],f),false);
 assert.equal(dondeVive('Tamarindo',['15 years cleaning houses in Tamarindo, self employed'],[]),false);
 assert.equal(dondeVive('Heredia',['Daniela Araya, 8888 0934, I live in Heredia'],f),true);
 assert.equal(dondeVive('Limón',['soy de Limón, 41 años'],f),true);
 assert.equal(dondeVive('Heredia',['Rosa Vega, 8888 1111, Heredia'],f),true);
});
test('years of experience said in total, never the ones a job asks for',()=>{
 assert.equal(experienciaDicha(['9 años de experiencia en total']),'9 años');assert.equal(experienciaDicha(['I have 6 years of experience']),'6 years');
 assert.equal(experienciaDicha(['piden 2 años de experiencia']),'');assert.equal(experienciaDicha(['no tengo 5 años de experiencia']),'');
});
test('résumé: total years in the summary, no invented study years, corrected years stay, «ya eso sería» ends it',async()=>{
 const abuela={puesto:'Cuidadora',lugar:'',fechas:'desde 2023',funciones:'le doy los medicamentos, la baño'};
 const c=conversar(motor,cv,con([V({puesto:'Cuidadora',trabajos:[abuela],estudios:['Quinto año, colegio nocturno, 2021 a la actualidad'],habilidades:[],resumen:'Cuido a mi abuela hace 3 años.'})]));
 await c.abre('ocupo hacer mi cv, cuido a mi abuela hace 3 años, le doy los medicamentos, la baño, estoy en quinto año del colegio nocturno, 9 años de experiencia');await c.dice('ya eso sería');
 assert.equal(c.ultima.kind,'confirm',c.ultima.text);assert.doesNotMatch(campo(c,'Estudios'),/2021|2023/);assert.match(campo(c,'Presentación'),/9 años de experiencia/);
 const surf=(fechas)=>V({puesto:'Surf instructor',trabajos:[{puesto:'Surf instructor',lugar:'Olas Surf Camp',fechas,funciones:'teaching beginners'},{puesto:'Barista',lugar:'Portland',fechas:'2 years',funciones:''}],habilidades:[],idiomas:['English'],ubicacion:'Nosara'});
 const s=conversar(motor,cv,con([surf('2020 to 2024'),surf('2020 to 2024'),surf('2021 to 2024')],{locale:'en'}));
 await s.abre("make me a resume, I'm a surf instructor in Nosara at Olas Surf Camp, 2020 to 2024, teaching beginners");await s.dice('before that I was a barista in Portland for two years');await s.dice('actually it was 2021 to 2024');await s.dice('that is all');
 assert.equal(s.ultima.kind,'confirm',s.ultima.text);assert.match(campo(s,'Experience'),/Olas Surf Camp \(2021 – 2024\)/);assert.equal(campo(s,'Lives in'),'');
});
test('résumé without the model: name, place and phone are not skills; «tercer año» is not lost',async()=>{
 const c=conversar(motor,cv,ctxDe(pro));await c.abre('hacer cv');await c.dice('cajera');for(let i=0;i<6&&!/sabe hacer bien/.test(c.ultima.text??'');i++)await c.dice('omitir');
 await c.dice('me llamo Tatiana Ugalde, vivo en San Ramón, el cel es 88887302');for(let i=0;i<8&&c.ultima.kind!=='confirm';i++)await c.dice(i?'omitir':'así está bien');
 assert.doesNotMatch(campo(c,'Habilidades'),/llamo|vivo|8888/i);
 const e=conversar(motor,cv,con([V({puesto:'Call center agent',estudios:['English teaching, UNA, present'],idiomas:['English b2']})],{locale:'en'}));await e.abre("make my resume for call center agent, I'm studying english teaching at UNA, third year, Excel, English b2");await e.dice('that is all');for(let i=0;i<3&&e.ultima.kind!=='confirm';i++)await e.dice('skip');
 assert.equal(e.ultima.kind,'confirm',e.ultima.text);assert.match(campo(e,'Education'),/third year/);assert.match(campo(e,'Languages'),/B2/);
});
test('a letter with the facts told is not asked again, and a correction keeps the rest',async()=>{
 const uno='The water heater has been broken since November 28.',dos='I told you on WhatsApp twice and nothing.';
 const c=conversar(motor,carta,con([L({parrafos:[uno]}),L({parrafos:[uno,dos]}),L({parrafos:['The water heater in apartment 4 has been broken since November 28.',dos]}),L({parrafos:['The water heater in apartment 14 has been broken since November 28.']})],{locale:'en'}));
 await c.abre('I need a letter to my landlord, the water heater has been broken since november 28');await c.dice('I told him on whatsapp twice and nothing');assert.equal(c.ultima.kind,'confirm',c.ultima.text);
 await c.dice('the apartment is number 4');await c.dice("sorry it's apartment 14");
 // The opening the code adds is not put back as if it were a fact.
 const b=conversar(motor,carta,con([L({tipo:'empleo',puesto:'bodeguero',empresa:'Almacenes Koro',parrafos:['Trabajé 5 años en bodega, manejo montacargas y hago inventarios.']}),L({tipo:'empleo',puesto:'bodeguero',empresa:'Almacenes Koro',parrafos:['Trabajé 5 años en bodega, manejo montacargas y hago inventarios.','Puedo entrar ya mismo.']})]));
 await b.abre('carta para aplicar a un puesto de bodeguero en Almacenes Koro, trabajé 5 años en bodega, manejo montacargas y hago inventarios');await b.dice('y puedo entrar ya mismo');await b.dice('me llamo Luis Barboza');
 assert.equal(campo(b,'Carta').match(/solicitar el puesto/g).length,1);
 const v=campo(c,'Letter');assert.match(v,/apartment 14/);assert.match(v,/WhatsApp twice/);assert.doesNotMatch(v,/apartment 4\b/);
});
test('a discount «en la instalación» is taken off the installation; who charges is not the client',async()=>{
 const l=['Cámara de seguridad','Instalación de cámara','Grabador'];assert.equal(lineaDeRebaja(['instalacion','camara'],l,'le hago un 10% de descuento en la instalación nada más'),1);
 assert.equal(lineaDeRebaja(['grabador'],l,''),2);assert.equal(lineaDeRebaja(['pintura'],l,''),-1);
 const lineas=[{trabajo:'Cámara de seguridad',cantidad:4,precio:38000,es_por_unidad:true},{trabajo:'Instalación de cámara',cantidad:4,precio:20000,es_por_unidad:true}],r=Q({lineas,cliente:'Panadería Doña Chela',quien_cotiza:'Marvin Céspedes',descuento:{porcentaje:10,monto:0,solo_en:'instalación de cámara',solo_nota:false}});
 const c=conversar(motor,cotizacion,con([Q({lineas}),r]));await c.abre('cotización: cada cámara de seguridad 38 mil y la instalación 20 mil por cámara, son 4 cámaras');await c.dice('es para Panadería Doña Chela, yo soy Marvin Céspedes, le hago 10% de descuento en la instalación nada más');
 assert.equal(c.ultima.kind,'confirm',c.ultima.text);assert.match(campo(c,'Trabajos'),/Cámara de seguridad: 4 × ₡38.000[\s\S]*Instalación de cámara: 4 × ₡18.000/);assert.equal(campo(c,'Cliente'),'Panadería Doña Chela');
 const campos=typeof cotizacion.campos==='function'?await cotizacion.campos({},ctxDe(pro)):cotizacion.campos;
 assert.equal(await campos.find(x=>x.clave==='cliente').leer('Panadería Doña Chela, yo soy Marvin Céspedes',ctxDe(pro),{}),'Panadería Doña Chela');
});
test('a closing with other words ends the document; with something to add it does not',async()=>{
 const caja={puesto:'Cajera',lugar:'Super Uno',fechas:'2019 a 2022',funciones:''};
 for(const [t,k] of [['ahora si, lo voy a imprimir mañana','confirm'],["sweet, thats me done",'confirm'],['ahora si, lo voy a imprimir pero falta el correo','question']]){const c=conversar(motor,cv,con([V({trabajos:[caja],habilidades:[]})]));await c.abre('currículum de cajera, trabajé de cajera en Super Uno de 2019 a 2022');await c.dice(t);assert.equal(c.ultima.kind,k,`${t}: ${c.ultima.text}`);}
});
test('the phone of who quotes does not end up as the client\'s, nor a description as the client',async()=>{
 const lineas=[{trabajo:'Poda de árboles',cantidad:4,precio:35000,es_por_unidad:true}],q=Q({lineas,cliente:'Condominio Los Cipreses',quien_cotiza:'Mainor Trejos',negocio:'Podas El Guayabo'});
 const c=conversar(motor,cotizacion,con([q,q,{...q,telefono_propio:'88887319'},{...q,cliente:'Residency client'}]));await c.abre('cotización de poda de árboles para el condominio Los Cipreses, son 4 a 35 mil cada uno');await c.dice('Podas El Guayabo, a nombre de Mainor Trejos');await c.dice('y el telefono es 8888 7319');
 assert.equal(campo(c,'Cliente'),'Condominio Los Cipreses');assert.match(campo(c,'Quien cotiza'),/8888-7319/);
 await c.dice('the client needs it for his residency');assert.equal(campo(c,'Cliente'),'Condominio Los Cipreses');
});
test('general: the lawyer is looked for, the place is corrected, and product questions are read as such',()=>{
 const o={pagina:'es',user:null,anterior:null},en={...o,pagina:'en'};
 const a=decidir('ocupo un abogado para contratar un empleado',o);assert.equal(a.tool,'buscar_opciones');assert.equal(a.plan.objetivo.servicio,'legal');
 for(const t of ['ocupo contratar un empleado','busco cocinera para contratar tiempo completo','necesito ayuda para contratar un empleado'])assert.equal(decidir(t,o).flujo,'publicar_empleo',t);
 const m={tool:'buscar_opciones',input:{que:'lavadora',lugar:'Cartago'},items:[{title:'Ana'}],vistos:[]};
 for(const [t,l] of [['perdón, Paraíso','Paraíso'],['perdón, Atenas','Atenas'],["sorry, it's Santa Ana",'Santa Ana'],['no, en Moravia','Moravia']])assert.deepEqual(accionPorReglas(t,m),{a:'buscar',servicio:'',lugar:l},t);
 assert.equal(decidir('hola, esto tiene algun costo?',o).via,'guiada');assert.equal(decidir('do i need an account to contact someone here?',en).via,'guiada');assert.equal(decidir('whats the difference between a request and a job post?',en).via,'guiada');
 assert.equal(decidir('how much is minimum wage for that?',en).tema,'salario_minimo');assert.notEqual(decidir('hola, busco un plomero en Heredia',o).via,'guiada');
 assert.equal(motor.mejorBusca('actually just looking for a babysitter for one night in Tamarindo','en'),'looking for a babysitter for one night in tamarindo');
 for(const t of ['no, busco cocinera con experiencia','actually i need someone full time','no, medio tiempo'])assert.equal(motor.mejorBusca(t,'es'),null,t);
});
test('a professional without WhatsApp: Mensajes with an account, sign in without one',async()=>{
 const p={id:'pro-9',profile_id:'u-otro',business_name:'Tubos Rojas',category_id:null,professions:['plomeria'],profiles:{full_name:'X'}},flujo=getFlujo('pedir_cotizacion');
 const abre=async u=>{const ll=conServidor({db:dbFalsa({userId:cliente.id,tablas:{professionals:p}}),recibeEnLaApp:async()=>false,ruta:path=>path==='/api/projects'?{ok:true,status:200,data:{id:'p-1',conversationId:'c-1'}}:{ok:false,status:404,data:{error:'No hay un número de WhatsApp disponible.'}}});const c=conversar(motor,flujo,ctxDe(u));await c.abre('Quiero una cotización para arreglar una fuga en el baño, para hoy',{profesional:'tubos-rojas'});if(c.ultima.kind!=='confirm')await c.dice('omitir');return {r:await c.confirma({applyConfirmed}),ll};};
 const a=await abre(cliente);assert.equal(a.r.ok,true);assert.equal(a.r.href,'/mensajes?conversation=c-1');
 const b=await abre(visitante);assert.equal(b.r.ok,false);assert.match(b.r.error,/Mensajes/);assert.match(b.r.href,/login/);assert.equal(b.ll.rutas.some(x=>x.path==='/api/projects'),false);
});
// Found by the blind reader, after its marks were in: not part of the measured result.
test('«prices dont include VAT, add it» goes on top',async()=>{
 const {ivaDicho}=await import(doc+'lineas.ts');
 for(const t of ['prices dont include VAT, add it',"the price doesn't include tax",'los precios no incluyen IVA'])assert.equal(ivaDicho(t),'mas_iva',t);
 assert.equal(ivaDicho('prices include VAT'),'incluido');
 const lineas=[{trabajo:'Sliding gate',cantidad:1,precio:1200,es_por_unidad:true}],c=conversar(motor,cotizacion,con([Q({lineas,cliente:'Linda Carmichael'}),Q({lineas,cliente:'Linda Carmichael',iva:'aparte'})],{locale:'en'}));
 await c.abre('quote for Linda Carmichael: sliding gate $1,200');await c.dice('prices dont include VAT, add it');assert.equal(c.ultima.kind,'confirm',c.ultima.text);assert.match(JSON.stringify(c.ultima.card.fields),/1,356/);
});
test('the end of a period said loosely is kept',async()=>{
 const {periodoEn}=await import(doc+'historia.ts');
 for(const [t,f] of [['de febrero 2016 a mediados de 2020','02/2016 – 2020'],['from 2014 till the end of 2019','2014 – 2019'],['de 2018 a finales del 2021','2018 – 2021'],['since early 2022','2022 – Present'],['de 2019 a 2022','2019 – 2022']])assert.equal(periodoEn(t).fechas,f,t);
});
test('whose phone it is, and a name is not a job',async()=>{
 const {telefonoPropio}=await import(doc+'entero.ts');
 assert.equal(telefonoPropio('his phone is 8888 6029 and mine is 8888 6030'),'88886030');assert.equal(telefonoPropio('mi número es 8888 6030, el de él es 8888 6029'),'88886030');
 assert.equal(telefonoPropio('Josue Cascante, 8888 9472'),'88889472');assert.equal(telefonoPropio('su teléfono es 8888 6029'),'');
 const nombre={puesto:'',lugar:'Kwame Mensah',fechas:'',funciones:''},c=conversar(motor,cv,con([V({puesto:'Driver',nombre:'Kwame Mensah',trabajos:[nombre]}),V({puesto:'Driver',nombre:'Kwame Mensah',trabajos:[{puesto:'Shuttle driver',lugar:'Sol y Sabana',fechas:'since 2023',funciones:'drove tourists'}]})],{locale:'en'}));
 await c.abre('resume please, i am a driver, Kwame Mensah, Liberia');await c.dice('shuttle driver for Sol y Sabana since 2023, drove tourists');await c.dice('done, cheers');
 assert.equal(c.ultima.kind,'confirm',c.ultima.text);assert.doesNotMatch(campo(c,'Experience'),/Kwame/);
});
test('a price not cleared up is not asked again: it goes with its amount, and the summary says how it was read',async()=>{
 const dj=(p)=>[{trabajo:'Horas de dj con equipo',cantidad:5,precio:p,es_por_unidad:true}],c=conversar(motor,cotizacion,con([Q({lineas:dj(175000),cliente:'Asociación Irazú'}),Q({lineas:dj(0),cliente:'Asociación Irazú'})]));
 await c.abre('cotización para Asociación Irazú: 5 horas de dj con equipo 175 mil');assert.match(c.ultima.text,/175.000/);
 await c.dice('la fiesta es el sabado en Tres Rios');assert.equal(c.ultima.kind,'confirm',c.ultima.text);assert.match(campo(c,'Total'),/175.000/);assert.match(campo(c,'Revise esto'),/175.000.*5 unidades/);
});
test('questions about one\'s own profile are not searches',()=>{
 const o={pagina:'en',user:null,anterior:null};
 for(const t of ['do i need to make a profile to apply','i posted my profile yesterday and typed my phone wrong, how do i fix it','and who can leave reviews, anyone?'])assert.equal(decidir(t,o).via,'guiada',t);
});
