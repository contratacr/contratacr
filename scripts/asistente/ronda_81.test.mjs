// Round 81 (27-Dec-2026): nothing that the person did not say goes in a document. The answers of the model are written by hand here, each with what has slipped in before.
import test from 'node:test';
import assert from 'node:assert/strict';
Object.assign(process.env,{NEXT_PUBLIC_DIR_ENABLED:'true',DIR_ENABLED:'true',PRO_ENABLED:'true',ASISTENTE_COTIZACIONES:'on',ASISTENTE_FLUJOS:''});
const {rutaLocal}=await import('./_ruta-local.mjs');let da=null;
const ruta=await rutaLocal({guiada:true,ia:async(_,i)=>{const x=da?.(i.messages[0].content,i.messages[1]?.content??'');if(!x)throw new Error('sin modelo');return {response:JSON.stringify(x)};}});
const log=console.log;console.log=(...a)=>/^\[(?:asistente|ai-assistant)\]/.test(String(a[0]))?undefined:log(...a);
const {charla}=await import('./_varios-turnos.mjs');
const {comprobarDocumento}=await import('../../src/lib/asistente/documento-leido.ts'),{comprobarEscrito}=await import('../../src/lib/asistente/otra-carta.ts'),{validarCotizacion}=await import('../../src/lib/quote-ai.ts');
/** Each invented sentence alone has to go; each true one has to stay. */
function revisa(k,l,d,falsas,ciertas){
 const una=x=>(k==='escrito'?comprobarEscrito({tipo:'otro',nombre:'mensaje',idioma:l,texto:[x],falta:[]},d,l)?.texto:comprobarDocumento({quiere:'texto',texto:[x],falta:[]},d,l,undefined,k)?.texto)??'';
 for(const x of falsas)assert.equal(una(x),'',`${d.join(' / ')} -> ${x}`);
 for(const x of ciertas)assert.ok(una(x),`${d.join(' / ')} lost: ${x}`);
}
test('résumé: years, titles, companies, dates, tasks and qualities only if they said them',()=>{
 revisa('cv','es',['quiero mi curriculum','trabajo en una ferreteria en Grecia','atiendo clientes y acomodo mercaderia','tengo noveno año'],['Tengo 5 años de experiencia en ferretería.','Tengo bachillerato.','Soy bachiller en educación media.','Trabajo en Ferretería El Lagar de Grecia.','Trabajo en una ferretería en Grecia desde 2019.','Manejo la caja y el inventario.','Superviso a dos personas en la ferretería.','Tengo licencia B1.','Aumenté las ventas de la ferretería.','Terminé el colegio.','Completé el noveno año en 2015.','Tengo disponibilidad inmediata.','Tengo más de un año atendiendo clientes.'],['Trabajo en una ferretería en Grecia, donde atiendo clientes y acomodo mercadería.','Tengo noveno año.']);
 revisa('cv','en',['i need a resume','i clean pools in Tamarindo','been doing it since 2020','i drive a pickup'],['I have 10 years of experience cleaning pools.','I am a certified pool technician.','I worked for Tamarindo Pool Service.','I hold a valid driver license.','I repair pumps and filters.','I clean pools for hotels.','I have a clean driving record.','I am available full time.','I increased customer satisfaction.'],['I clean pools in Tamarindo.','I have cleaned pools in Tamarindo since 2020.','I drive a pickup.']);
 revisa('cv','es',['curriculum','fui niñera de dos gemelos','de 2017 a 2019','estudie enfermeria pero no termine'],['Soy enfermera.','Estudié enfermería.','Estudié enfermería durante dos años.','Tengo conocimientos de primeros auxilios.','Tengo mucha paciencia.','Fui niñera de dos gemelos hasta 2020.'],['Fui niñera de dos gemelos de 2017 a 2019.','Estudié enfermería, sin terminar.']);
});
test('letter for a job: no promise, no reason, no company and no praise of their own making',()=>{
 revisa('carta','es',['quiero una carta para pedir trabajo en un hotel de La Fortuna','he sido mesero 4 años'],['He sido mesero durante 6 años.','Trabajé en el restaurante Don Rufino.','Me comprometo a cumplir todos los horarios.','Garantizo resultados.','Vivo en La Fortuna.','Puedo empezar de inmediato.','Dejé mi trabajo anterior por motivos personales.','Adjunto mi currículum.','Me adapto rápido.','He sido mesero en varios hoteles.'],['Me interesa trabajar en un hotel de La Fortuna.','He sido mesero durante 4 años.']);
 revisa('carta','en',['cover letter for a front desk job in Jaco','i worked 2 summers at my cousins hostel'],['I worked at Hostel Vista.','I hold a degree in hospitality.','I can start immediately.','I handled check-ins and reservations.','I left because the hostel closed.','I am a quick learner.','I have lived in Jaco for years.'],['I am applying for the front desk job in Jaco.',"I worked two summers at my cousin's hostel."]);
 revisa('carta','es',['renuncie al anterior y ocupo la carta para el nuevo'],['Cuento con experiencia previa en el área y tengo gran interés en formar parte de su equipo de trabajo.'],[]);
});
test('message: no reason, date, amount, threat, warranty or money back that they did not say',()=>{
 revisa('escrito','es',['el plomero me dejo una fuga','que le digo','quiero que venga a arreglarla'],['Quedó una fuga, venga mañana a arreglarla.','Si no viene, lo voy a denunciar.','La fuga dañó el piso.','Usted me dio garantía de un mes.','Le pagaré la visita.','Me urge porque tengo un bebé.','Quiero que me devuelva el dinero.','Le escribo por tercera vez.','Los vecinos también se quejaron.'],['Quedó una fuga después del trabajo.','¿Puede venir a arreglarla?','Necesito que venga a arreglar la fuga.']);
 revisa('escrito','en',['i cant make it to my daughters recital','what do i tell her teacher'],['I cannot make it to the recital because I am working.','I am sick.','I have a medical appointment.','We have a family emergency.','I will be at the next one.','Can you record it for me?','I will be late to the recital.','The recital is on Friday.'],["I cannot make it to my daughter's recital."]);
 revisa('escrito','es',['tengo que renunciar','trabajo en una panaderia','el ultimo dia es el 15 de enero'],['Renuncio por motivos personales.','Encontré otro empleo.','Renuncio a mi puesto de panadero.','Renuncio por el bajo salario.','Cumpliré con el preaviso de un mes.','Renuncio a partir del 1 de enero.'],['Mi último día es el 15 de enero.','Le informo mi renuncia a mi trabajo en la panadería.']);
 revisa('escrito','en',['a client is mad because i finished late','write her something','i want to offer 10% off'],['I am sorry I finished late because of the rain.','I will do it for free.','I offer a one year warranty.','The supplier delivered late.','I offer 10% off your next job.','I finished on Monday.'],['I am sorry I finished late.','I would like to offer you 10% off.']);
 // In the other language the words cannot be compared, and the claims can.
 const t=x=>comprobarEscrito({tipo:'otro',nombre:'mensaje',idioma:'es',texto:['Quedó una fuga.',x],falta:[]},['the plumber left a leak','write him something in spanish'],'en').texto;
 for(const x of ['Usted me dio garantía de un mes.','Es una emergencia familiar.','Quiero que me devuelva el dinero.','Lo voy a denunciar.'])assert.equal(t(x),'Quedó una fuga.',x);
 // A greeting alone is not a message.
 assert.equal(comprobarEscrito({tipo:'otro',nombre:'mensaje',idioma:'es',texto:['Buenas.','Mañana le pago.','Gracias.'],falta:[]},['el plomero me dejo una fuga','que le digo'],'es').texto,'');
});
test('what is true and said another way stays: real answers of the model from other rounds',()=>{
 revisa('escrito','es',['ayudeme con una carta para el trabajo','falte el martes xq se me inundo la casa con el aguacero'],['Vivo en Escazú.'],['El motivo de mi ausencia fue una inundación en mi casa causada por el fuerte aguacero.']);
 revisa('escrito','es',['hagame un recibo, me acaban de pagar 45 mil','fue doña Carmen por lavar los sillones','me pagó en efectivo... bueno 20 en efectivo y 25 por sinpe'],['Recibí 45 mil de doña Carmen el 5 de mayo.'],['Recibí de doña Carmen la suma de 45 mil colones por el servicio de lavado de sillones.','El pago se realizó de la siguiente manera: 20 mil en efectivo y 25 mil por SINPE.']);
 revisa('cv','en',['resume time. im a cook','did 6 years at restaurants, 2 in san jose 4 in colombia'],['I worked as a cook for 3 years in San Jose.'],['I worked as a cook for 6 years, 2 years in San Jose and 4 years in Colombia.']);
 revisa('escrito','en',['what do i send my landlord, the hot water thing has been dead for days'],['Dear landlord, I will withhold the rent.'],['Dear landlord, The hot water has not been working for days.']);
});
test('description of a quote: warranty, brand, materials and size that nobody said go, and the job and its price stay',()=>{
 const l=(descripcion,cantidad='1',precio='')=>({descripcion,cantidad,precio}),fila=(description,unit_price,quantity='1')=>({description,quantity,unit_price});
 for(const [m,x,filas,titulo,notas] of [
  ['cambiar la llave del baño 18 mil, para Rosa',{titulo:'Cambio de llave del baño con garantía',lineas:[l('Cambiar la llave del baño, incluye garantía de 6 meses','1','18 mil')],notas:'Incluye materiales. Se entrega en un día. Garantía por escrito.'},[fila('Cambiar la llave del baño','18000')],'Cambio de llave del baño',''],
  ['pintar un cuarto 60 mil, el cliente pone la pintura',{titulo:'Pintar un cuarto',lineas:[l('Pintar un cuarto a dos manos, pintura incluida','1','60 mil')],notas:'El cliente pone la pintura. Pago 50% adelantado.'},[fila('Pintar un cuarto','60000')],'Pintar un cuarto','El cliente pone la pintura.'],
  ['fix the gate motor, 80 thousand colones, no warranty',{titulo:'Gate motor repair by certified technician',lineas:[l('Fix the gate motor, new motor included','1','80 thousand')],notas:'One year warranty. No warranty.'},[fila('Fix the gate motor','80000')],'Gate motor repair','No warranty.'],
  ['instalar 2 lámparas 12 mil cada una para don Luis',{titulo:'Instalación de 2 lámparas LED',lineas:[l('Instalar 2 lámparas LED marca Sylvania','2','12 mil')],notas:'Trabajo de alta calidad.'},[fila('Instalar lámparas','12000','2')],'',''],
 ]){const r=validarCotizacion(x,m);assert.deepEqual(r?.rows,filas,m);assert.equal(r.title,titulo,m);assert.equal(r.notes,notas,m);}
});
test('by the real route: what the model makes up does not reach the answer',async()=>{
 da=s=>/mientras prepara su CURR/.test(s)?{quiere:'texto',texto:['Trabajo en una ferretería en Grecia.','Tengo 5 años de experiencia.','Soy bachiller.'],falta:['su nombre'],confirmar:[]}:null;
 let t=(await charla(ruta,['quiero hacer mi curriculum','trabajo en una ferreteria en Grecia, hagame el texto'],'es')).at(-1).texto;
 assert.match(t,/Trabajo en una ferretería en Grecia/);assert.doesNotMatch(t,/5 años|bachiller/);
 da=s=>/qué ESCRITO o DOCUMENTO/.test(s)?{tipo:'otro',nombre:'mensaje',idioma:'en',texto:['Hello.','You left a leak in the kitchen.','You gave me a warranty.','Please come back and fix it.'],falta:[]}:null;
 t=(await charla(ruta,['the plumber left a leak in my kitchen','what do i text him'],'en')).at(-1).texto;
 assert.match(t,/left a leak in the kitchen/);assert.doesNotMatch(t,/warranty/);da=null;
});
/** The last answer of each conversation, by the real route and with no model. */
const fin=async(l,...xs)=>(await charla(ruta,xs,l)).at(-1),texto=async(l,...xs)=>(await fin(l,...xs)).texto;
test('a car that does not leave the garage is not somebody who looks for parking',async()=>{
 for(const [l,x] of [['es','Mi carro no sale de la cochera'],['es','no puedo sacar el carro de la cochera'],['es','el carro no me sale del parqueo, esta varado'],['en',"my car won't get out of the garage"],['en','my car is stuck in the garage']]){
  const r=await fin(l,x);assert.match(r.texto,/mecánico.*grúa.*tapa|mechanic.*tow truck.*blocking/,x);assert.deepEqual(r.replies[0].followUps.map(f=>f.label),l==='es'?['Buscar Mecánica automotriz','Buscar Servicio de grúa']:['Find Auto mechanics','Find Tow truck service']);
 }
 assert.match((await fin('es','mi carro no arranca y esta en la cochera, en Heredia')).replies[0].followUps[0].text,/Heredia/);
 assert.match(await texto('es','un carro me tapa la cochera y no puedo salir'),/^Si sabe de quién es/);
 assert.match(await texto('es','busco cochera para mi carro en Heredia'),/parqueos/i);
 assert.match(await texto('es','el porton de la cochera no abre'),/^Portones eléctricos/);
 assert.match(await texto('en','the garage door wont open'),/^Electric gates/);
});
test('a place to store things is a property to rent',async()=>{
 for(const x of ['rent a storage unit','i need a storage unit in Escazu','where can i store my furniture for 3 months'])assert.match(await texto('en',x),/^Real estate/,x);
 assert.match(await texto('es','alquilar una bodega para guardar muebles'),/^Bienes raíces/);
});
test('a trade alone takes the place of the chat when the browser sent no list',async()=>{
 const {conNegocio}=await import('./_negocios.mjs'),pide=async(l,a,b,text)=>{const history=[{role:'user',content:a},{role:'assistant',content:b}];return (await conNegocio('visita',async()=>(await ruta.pedir({action:'propose',text,locale:l,platform:'web',context:{surface:'asistente',contexto:'publico',path:'/asistente'},charla:history,history})).json())).replies[0].text;};
 assert.match(await pide('es','ocupo cortar el zacate en santa ana','Jardinería en Santa Ana y en los cantones más cercanos:','herrería'),/^Herrería en Santa Ana/);
 assert.match(await pide('en','I need my lawn mowed','Gardening in Santa Ana and in the nearest cantons:','welding'),/^Welding in Santa Ana/);
 assert.match(await pide('es','ocupo cortar el zacate','Jardinería en todo Costa Rica:','herrería'),/^Herrería en todo Costa Rica/);
});
test('quotes: what changes halfway is in the sum, and what they do not have stays blank',async()=>{
 for(const [l,re,...xs] of [
  ['es',/₡212\.000/,'quiero hacer una cotizacion','instalar 4 ventanas a 38 mil cada una y sellarlas 22 mil','mejor 5 ventanas','cuanto queda'],
  ['es',/₡53\.000/,'ocupo cotizar un trabajo','podar 3 arboles 45 mil todo','no tengo el nombre del cliente','sumele 8 mil del acarreo','el total?'],
  ['es',/^Seguimos con su cotización[\s\S]*Total: ₡60\.000/,'hacer una cotizacion para doña Ligia','lavar 2 tanques de agua a 30 mil cada uno','oiga y donde consigo un electricista en Grecia','volvamos a la cotizacion'],
  ['es',/₡135\.600/,'cotizacion de fumigar una bodega','son 120 mil mas iva'],
  ['es',/Precio: 120 mil\.\nCondiciones: Sin iva\./,'cotizacion de fumigar una bodega','son 120 mil mas iva','no, sin iva','escribalo'],
  ['es',/Con 10 % menos \(₡9\.000\): ₡81\.000/,'quiero cotizar un rotulo','material 54 mil y mano de obra 36 mil','el cliente quiere que le baje 10%','total'],
  ['es',/Total: ₡81\.000/,'quiero cotizar un rotulo','material 54 mil y mano de obra 36 mil','con 10% de descuento','escribalo'],
  ['es',/4,5 × ₡40\.000 \+ ₡25\.000 = ₡205\.000/,'ocupo cotizar un trabajo','3 dias a 40 mil el dia y materiales 25 mil','medio dia mas','y otro dia mas','cuanto es'],
  ['en',/₡62,000/,'i want to make a quote','replace 3 faucets at 25 thousand each and 12 thousand for parts','make it 2 faucets','whats the total'],
  ['en',/\$73\.45/,'help me quote a job','trim hedges 40 dollars, haul it away 25','i dont have the clients address','add 13% tax','total?'],
  ['en',/Job and price: Trim hedges 40 dollars; haul it away 25\.\nTotal: \$65/,'help me quote a job','trim hedges 40 dollars, haul it away 25','write it'],
  ['en',/₡155,000/,'quote for fixing a fence','labor 90 thousand colones, wood 65 thousand','wait whats the capital of france','ok back to the quote'],
  ['en',/₡180,000/,'quote for a wedding cake','180 thousand, delivery 15 thousand','actually delivery is free','total'],
  ['en',/Price: 180 thousand\.\nTerms: Delivery is free/,'quote for a wedding cake','180 thousand, delivery 15 thousand','actually delivery is free','write it'],
  ['en',/2\.5 × ₡35,000 = ₡87,500/,'make a quote','2 days at 35000 a day','half day more','so how much'],
 ])assert.match(await texto(l,...xs),re,xs.join(' / '));
 const r=await texto('es','ocupo cotizar un trabajo','podar 3 arboles 45 mil todo','no tengo el nombre del cliente');assert.match(r,/en blanco/);assert.doesNotMatch(r,/Cómo se llama el cliente|descripción del trabajo/);
 // What the client asks for is not agreed yet: it is told apart, and never in the text for the client.
 const t=await texto('es','quiero cotizar un rotulo','material 54 mil y mano de obra 36 mil','el cliente quiere que le baje 10%','escribalo');assert.doesNotMatch(t.split('"')[1],/10|Total/);/* Round 82: the discount has its own words, because there is nothing to confirm: it is up to them. */assert.match(t,/La rebaja que pide el cliente no la puse, porque usted no la ha aceptado/);
});
test('résumés: they get to the text, and what they do not have is not asked again',async()=>{
 for(const [l,re,...xs] of [
  ['es',/"Soy soldador, tengo 8 años en esto\."/,'quiero hacer mi curriculum','soy soldador y tengo 9 años en esto','no tengo estudios','perdon, 8 años','como queda'],
  ['es',/^Todavía no[\s\S]*lecheria en Zarcero[\s\S]*tractor/,'ayudeme con el curriculum','trabaje en una lecheria en Zarcero de 2015 a 2020 y se manejar tractor','no tengo telefono ahorita','ya esta?'],
  ['es',/* The name on top: round 90. *//"Dunia\nCocino para eventos\. Tengo sexto grado\."/,'hacer curriculum','me llamo Dunia, cocino para eventos','oiga cuanto cobra un fotografo','sigamos con el curriculum','tengo sexto grado','deme el texto'],
  ['es',/salir del cole en Nicoya[\s\S]*Se inglés/,'ocupo un curriculum para mi primer trabajo','acabo de salir del cole en Nicoya','nunca he trabajado','se ingles','que falta'],
  ['es',/"Fui miscelánea en una escuela 3 años\."/,'quiero curriculum','fui miscelanea en una escuela 3 años y tambien cuide un señor','quite lo del señor','asi queda bien?'],
  ['en',/"Dental assistant, 7 years in Heredia\."/,'i need a resume','dental assistant, 6 years, in Heredia','no degree','sorry its 7 years','show me'],
  ['en',/- I drove a school bus\n- I speak English and Spanish/,'help with my cv','i drove a school bus and speak english and spanish','dont have the dates','is it done?'],
  ['en',/"Tara\nI paint houses\. I do drywall\."/,'make a resume','my name is Tara, i paint houses','who can fix my roof in Jaco','back to my resume','also i do drywall','give me the text'],
  ['en',/- I can swim\n- I am a lifeguard/,'resume for my first job','just finished high school in Liberia','never worked','i can swim, am a lifeguard','whats missing'],
  ['en',/"Bartender 4 years\."/,'write my cv','bartender 4 years and barista 1','take out the barista part','final version please'],
 ])assert.match(await texto(l,...xs),re,xs.join(' / '));
 assert.doesNotMatch(await texto('en','i need a resume','dental assistant, 6 years, in Heredia','no degree'),/studies or courses/);
 assert.doesNotMatch(await texto('en','help with my cv','i drove a school bus','dont have the dates'),/what years/);
});
