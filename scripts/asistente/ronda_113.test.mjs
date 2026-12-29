/**
 * Round 113 (29-Dec-2026): a receipt is written with no refusal and no model, gas for the kitchen gets its list with a model, two offers to
 * choose from are not added, and a message, the dates of a resume and a note of a quote with no model. Names and lists are invented.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {rutaLocal} from './_ruta-local.mjs';
Object.assign(process.env,{NEXT_PUBLIC_DIR_ENABLED:'true',DIR_ENABLED:'true',PRO_ENABLED:'true',ASISTENTE_COTIZACIONES:'on',ASISTENTE_FLUJOS:'',ASISTENTE_ORDEN:'1',ASISTENTE_PRIMERO_POR_MINUTO:'1000'});

const sinModelo=await rutaLocal({guiada:true});
/** The whole chat, as the browser sends it; returns the replies to each message. */
async function charla(ruta,mensajes,l='es'){
 const msgs=[],todas=[];
 for(const text of mensajes){
  const r=await ruta.pedir({action:'propose',text,locale:l,platform:'web',context:{surface:'asistente',contexto:'publico',path:'/asistente'},
   charla:msgs.map(m=>({role:m.role,content:m.body})),history:msgs.slice(-8).map(m=>({role:m.role,content:m.body,serviceId:null}))}),replies=(await r.json()).replies??[];
  msgs.push({role:'user',body:text},...replies.filter(q=>q.text).map(q=>({role:'assistant',body:q.text})));todas.push(replies);
 }
 return todas;
}
const ultimo=async(mensajes,l,ruta=sinModelo)=>(await charla(ruta,mensajes,l)).at(-1).map(x=>x.text??'').join('\n');

test('a receipt is written with who signs in brackets',async()=>{
 assert.match(await ultimo(['recibo por 18 mil de corte de zacate a nombre de la señora Vilma Castro']),/Recibí de la señora Vilma Castro la suma de ₡18\.000 por corte de zacate\.\nFecha: \[fecha\]\nFirma: \[su nombre\]/);
 assert.match(await ultimo(['hágame un recibo a nombre de don Gerardo por 80000 de pintura','que diga que pagó en efectivo']),/don Gerardo la suma de ₡80\.000 por pintura\.\nPagado en efectivo\./);
 assert.match(await ultimo(['I need a receipt for Peter Hall, he paid me 120 dollars for tutoring'],'en'),/Received from Peter Hall the sum of \$120 for tutoring\./);
 assert.match(await ultimo(['necesito un recibo, me pagaron 30 mil','fue doña Flor, por arreglar la llave del lavadero']),/doña Flor la suma de ₡30\.000 por arreglar la llave del lavadero/);
 assert.match(await ultimo(['recibo de alquiler de 150 mil a nombre de Kattia Ureña, mes de diciembre','son 155 mil']),/Kattia Ureña la suma de ₡155\.000 por alquiler, mes de diciembre/);
});
test('a receipt told another way, and two offers told by «one guy»',async()=>{
 assert.match(await ultimo(['haga un recibo de 100 mil, me lo pagó Ramón Ugalde por transporte de muebles']),/Recibí de Ramón Ugalde la suma de ₡100\.000 por transporte de muebles\./);
 assert.match(await ultimo(['write me a receipt for 75000 colones received from Mark Allen for tile repair'],'en'),/sum of ₡75,000 for tile repair\./);
 assert.match(await ultimo(['one guy wants 300 dollars for the roof and another one says 260 plus tax, which is better?'],'en'),/The second one costs \$6\.20 less/);
});
test('a receipt they got is not one to write, and its parts are not taken for the reason',async()=>{
 assert.doesNotMatch(await ultimo(['receipt from the mechanic says 67,800 colones iva included'],'en'),/Received from/);
 assert.match(await ultimo(['recibo por 1 millón 200 mil de un techo']),/₡1\.200\.000 por un techo\./);
 assert.match(await ultimo(['recibo por 50 mil de doña Ana']),/Recibí de doña Ana la suma de ₡50\.000/);
 assert.match(await ultimo(['hagame un recibo, me acaban de pagar 45 mil']),/por \[concepto del pago\]/);
 assert.match(await ultimo(['un recibo por 45 mil colones a nombre de Carlos Mora','me equivoqué, son 54 mil']),/₡54\.000/);
 assert.match(await ultimo(['hagame un recibo de 38 mil, me pagaron por arreglar una bicicleta','pago un señor Mauricio, en efectivo']),/señor Mauricio[^]*Pagado en efectivo/);
 assert.doesNotMatch(await ultimo(['escríbale a doña Carmen que la reparación salió en 48 mil y que ya me dio 20 mil']),/y que ya/);
});
test('«recibo» is also what they earn, and a bill of an office is not one to write',async()=>{
 for(const x of ['recibo 400 mil al mes y me quieren despedir','Recibo 300 mil por quincena, cuánto me toca de aguinaldo','recibo pagos por sinpe al 8888 8888','recibo de la muni por 45 mil','recibo del ICE de 80 mil','recibo de salario de 300 mil'])assert.doesNotMatch(await ultimo([x]),/Puede copiar este recibo/,x);
});
test('a bill of theirs is not a receipt to write',async()=>{
 for(const x of ['recibo de luz de 80 mil','el recibo del agua llegó en 30 mil'])assert.doesNotMatch(await ultimo([x]),/Recibí de/,x);
});
test('two offers are compared, never added, and their own quote is left alone',async()=>{
 assert.match(await ultimo(['uno me cobra 90 mil y el otro 75 mil más IVA por pintar el cuarto, cuál me sale mejor']),/Segunda: ₡84\.750[^]*La segunda sale ₡5\.250 menos/);
 assert.match(await ultimo(['un pintor me pide 12 mil por hora y calcula 8 horas','el segundo me cobra 85 mil todo']),/₡96\.000[^]*La segunda sale ₡11\.000 menos/);
 assert.match(await ultimo(['option A is 200000 with materials, option B is 150000 and I buy materials for 70000','which is cheaper?'],'en'),/The first one costs ₡20,000 less/);
 assert.doesNotMatch(await ultimo(['cotización para Ana Rojas: primero lavar el techo 40 mil, segundo pintarlo 90 mil']),/menos\./);
});
test('a short message with no model',async()=>{
 assert.match(await ultimo(['escríbale a don Luis preguntando si puedo llegar mañana a las 8']),/Don Luis, ¿puedo llegar mañana a las 8\?/);
 assert.match(await ultimo(['write a text to Mr. Lee asking if I can come by on Friday to measure'],'en'),/Hi Mr\. Lee,\nCould I come by on Friday to measure\?/);
});
test('the dates come out of a resume and a note goes in a quote without its order',async()=>{
 assert.match(await ultimo(['cv para Daniela Chaves, recepcionista en una clínica dental del 2021 al 2025','quite las fechas']),/Listo, sin fechas/);
 assert.doesNotMatch(await ultimo(['make a quote for Casa Sol: window cleaning 35000','add a note that it is valid 15 days'],'en'),/"Add a note/i);
});
test('the aguinaldo of who helps at home is told, model or not',async()=>{
 assert.match(await ultimo(['cuánto se le paga de aguinaldo a la muchacha que limpia dos días a la semana']),/entre 12/);
});
test('a stove that does not light is not for a chef',async()=>{
 const [r]=(await charla(sinModelo,['la cocina de gas no prende, estoy en Jacó']))[0];
 assert.match(r.href??'',/reparacion-electrodomesticos/);
});
/* Last: it puts a model in place for every route of this file. */
test('with a model, gas for the kitchen gets its list and a receipt is not asked to it',async()=>{
 let llamadas=0;const conModelo=await rutaLocal({guiada:true,ia:async()=>{llamadas++;return {response:JSON.stringify({texto:'No tengo un directorio.'})};}});
 for(const [m,l] of [['se me acabó el gas de la cocina, estoy en Quepos, quién me trae','es'],['where can I get gas for my stove in Uvita','en'],['gas para la cocina en Jacó','es']]){
  const [r]=(await charla(conModelo,[m],l))[0];assert.match(r.href??'',/servicio-gas/,m);}
 llamadas=0;
 assert.match(await ultimo(['recibo de 45 mil a nombre de Marielos Fonseca por limpieza de casa'],'es',conModelo),/Recibí de Marielos Fonseca la suma de ₡45\.000/);
 assert.equal(llamadas,0);
});
