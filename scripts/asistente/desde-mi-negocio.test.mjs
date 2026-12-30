// Opened on a screen of Mi negocio, the assistant of always gives the button to the screen of what they want to do.
import test from 'node:test';
import assert from 'node:assert/strict';
process.env.PRO_ENABLED='true';
const {rutaLocal}=await import('./_ruta-local.mjs');
const ruta=await rutaLocal({guiada:true,ia:async()=>{throw new Error('no model here');}});
const {temaDesdeMiNegocio:tema}=await import(new URL('../../src/lib/asistente/mi-negocio-pro.ts',import.meta.url).href);
const P='/dashboard/pro';
test('inside Mi negocio, what they want to do opens its screen',()=>{
 for(const [t,k] of [['quiero agregar un cliente','cliente'],['cómo creo una cotización','cotizacion'],['agendar una cita','cita'],['quién me debe','pagos'],['ver mis clientes','clientes'],['registrar un gasto','gastos'],['I want to add a customer','cliente'],['abrir proyectos','proyecto'],['dónde están mis archivos','archivos']])assert.equal(tema(t,P),k,t);
 assert.equal(tema('add a customer','/en/dashboard/pro'),'cliente');
});
test('elsewhere, or when they look for somebody or a price, the assistant of always answers',()=>{
 assert.equal(tema('quiero agregar un cliente','/'),null);
 assert.equal(tema('quiero agregar un cliente','/dashboard/profesional'),null);
 for(const t of ['busco un plomero','cuánto cobra un electricista','restaurantes en Heredia','quiero hacer mi currículum','publicar un empleo','quiero contratar un equipo de sonido','gracias','how much does a plumber charge'])assert.equal(tema(t,P),null,t);
});
// Round 115: many ways to say it, badly written too. Seeing is not making: «mis citas» opens Agenda, not an empty form.
test('a section by its name, a typo or a way of saying it opens its screen',()=>{
 for(const [t,k] of [['agregr un clinte','cliente'],['cliente nuevo','cliente'],['guardar un contacto','cliente'],['clientes','clientes'],['mis clientes','clientes'],['put in a new client','cliente'],
  ['hacer cotisacion','cotizacion'],['cotisar un trabajo','cotizacion'],['mandar un presupuesto','cotizacion'],['quiero hacerle precio a un cliente','cotizacion'],['send an estimate','cotizacion'],['cotizaciones','cotizaciones'],['donde estan las cotizaciones que mandé','cotizaciones'],
  ['mi agenda','agenda'],['citas de hoy','agenda'],['que citas tengo hoy','agenda'],['cancelar la cita','agenda'],['cuando tengo cita con don Luis','agenda'],['my schedule','agenda'],['agéndeme a doña Rosa el jueves','cita'],['poner una cita','cita'],
  ['cobrarle a un cliente','pagos'],['pasar la factura a la señora Vega','factura'],['me deben','pagos'],['quién no me ha pagado','pagos'],['saldos pendientes','pagos'],['cuánta plata me falta por cobrar','pagos'],['unpaid invoices','pagos'],['who hasnt paid me','pagos'],
  ['cuánto he ganado este mes','estadisticas'],['reportes','estadisticas'],['how much did i make this month','estadisticas'],['compré pintura','gastos'],['gasté 20 mil en gasolina','gastos'],['meter una factura de materiales','gastos'],['pagué 15 mil de materiales, anótelo','gastos'],
  ['pendientes','tarea'],['recordarme llamar a doña Ana','tarea'],['meter a mi ayudante','equipo'],['marcar entrada','horas'],['ya terminé el trabajo de doña Ana','proyecto'],['solicitudes','solicitudes'],['quién me escribió','avisos'],['que puedo hacer aqui','herramientas'],['price list','catalogo'],['hacer un recibo','factura'],['horas de mi empleado','horas']])assert.equal(tema(t,P),k,t);
});
test('a search, a price, a job, the account or somebody hurt is never a screen of the business',()=>{
 for(const t of ['necesito una cotizacion de un electricista','quiero una cita con el dentista','quiero agendar cita con un mecánico','quiero agendar una cita en el salón de belleza','necesito agendar un flete','ver precios de llantas','ver trabajos','quiero ver trabajos disponibles',
  'como cobro el aguinaldo','cómo hago una factura electrónica en Hacienda','donde veo mis solicitudes publicadas','se me cayó mi empleado de la escalera','veo humo en mi cocina','quiero mandar mi currículum','quiero publicar una vacante','abrir una cuenta de banco','ocupo un electricista para mi local','how much should I charge per hour','looking for a job as a driver','cambiar aceite','hacer un recibo de 20 mil a nombre de Ana','ver mi recibo de luz','recibo pagos por sinpe al 8888 8888'])assert.equal(tema(t,P),null,t);
});
test('the old address of each business screen is the same screen of the panel',async()=>{
 const {PANTALLAS_PRO}=await import(new URL('../../src/lib/asistente/mi-negocio-pro.ts',import.meta.url).href),{businessAddress}=await import(new URL('../../src/lib/pro/business-tab.ts',import.meta.url).href);
 for(const [k,{ruta}] of Object.entries(PANTALLAS_PRO)){
  const tab=new URL(ruta,'https://x').searchParams.get('tab'),nueva=businessAddress(ruta,true);
  if(['profile','photos'].includes(tab)){assert.equal(nueva,null,k);continue;}
  assert.equal(nueva,ruta.replace('/dashboard/profesional?','/dashboard/pro?').replace('tab=quotes','tab=pro_estimates'),k);
  assert.equal(businessAddress('/en'+ruta,true),'/en'+nueva,k);
 }
});
// The whole route: whatever cannot wait goes first, and a quote being dictated keeps what is said of it.
test('in the route, danger and a document in progress go before the button',async()=>{
 const N=await import('./_negocios.mjs'),{memoriaDelChat}=await import(new URL('../../src/lib/asistente/memoria-del-chat.ts',import.meta.url).href);
 const chat=turnos=>N.conNegocio('admin',async()=>{const msgs=[],caminos=[];for(const text of turnos){
  const j=await (await ruta.pedir({action:'propose',text,locale:'es',platform:'web',lista:memoriaDelChat(msgs),context:{surface:'asistente',contexto:'publico',path:P},charla:msgs.map(m=>({role:m.role,content:m.body.slice(0,900)})),history:msgs.slice(-8).map(m=>({role:m.role,content:m.body,serviceId:null}))})).json();
  msgs.push({role:'user',body:text},...(j.replies??[]).map(q=>({role:'assistant',body:q.text??'',hilo:q.hilo,items:q.items,busqueda:q.busqueda,foco:q.foco})));caminos.push(j.replies?.[0]?.href??'');}return caminos;});
 assert.match((await chat(['quiero agregar un cliente']))[0],/tab=pro_clients&nueva=1$/);
 assert.doesNotMatch((await chat(['se me está quemando la casa, abrir mis clientes']))[0],/dashboard/);
 const c=await chat(['hágame una cotización para don Luis, pintar la sala 80 mil','cambiar el precio de la sala a 90 mil','quiero agregar un cliente']);
 assert.doesNotMatch(c[1],/pro_inventory/);assert.match(c[2],/tab=pro_clients&nueva=1$/);
});

// The four examples of the window inside Mi negocio (components/asistente/partes.tsx) are read from the file: each must open its screen.
test('every example shown inside Mi negocio opens its own screen, in both languages',async()=>{
 const {readFileSync}=await import('node:fs');
 const lista=readFileSync(new URL('../../src/components/asistente/partes.tsx',import.meta.url),'utf8').split('const DE_MI_NEGOCIO')[1].split('};')[0];
 for(const l of ['es','en']){
  const textos=JSON.parse(lista.match(new RegExp(`${l}: (\\[[^\\]]+\\])`))[1]);
  assert.deepEqual(textos.map(t=>tema(t,l==='en'?'/en/dashboard/pro':P)),['cotizacion','cita','cliente','pagos'],textos.join(' | '));
 }
});
