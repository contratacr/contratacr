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
