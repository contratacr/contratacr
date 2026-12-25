// node --test scripts/asistente/ronda_27.test.mjs — round 27: dictated quotes, with the readings of the model repeated by hand.
import test from 'node:test';
import assert from 'node:assert/strict';
process.env.NEXT_PUBLIC_DIR_ENABLED='true';
const {rutaLocal}=await import('./_ruta-local.mjs');
let leido={accion:'seguir'};
const ruta=await rutaLocal({ia:async(_m,x)=>({response:JSON.stringify(x.messages?.[0]?.content.includes('cotización')?leido:{accion:'seguir'})})});
const log=console.log;console.log=(...a)=>/^\[(?:asistente|ai-assistant)\]/.test(String(a[0]))?undefined:log(...a);
const charla=async(l,pasos)=>{let flujo=null,ultimo;const history=[];for(const [text,r] of pasos){if(r)leido=r;const abierto=!!flujo;const j=await(await ruta.pedir({action:'propose',text,...(flujo?{flujo}:{}),locale:l,platform:'web',context:{surface:'asistente',contexto:'publico',path:'/asistente'},history:[...history]})).json();if(!abierto)history.push({role:'user',content:text});for(const q of j.replies??[]){flujo=q.flujo?.estado??q.card?.flujo??flujo;if(!abierto&&!q.flujo&&q.text)history.push({role:'assistant',content:q.text});}if(j.finDeFlujo)flujo=null;ultimo={j,flujo,texto:(j.replies??[]).map(q=>q.text??'').join(' ')};}return ultimo;};
const linea=(trabajo,cantidad,precio)=>({trabajo,cantidad,precio,es_por_unidad:true});
const lectura=(lineas,mas={})=>({accion:'seguir',lineas,...mas});
const ABRE=['hacer una cotización',lectura([])];
const cotiza=async(l,pasos)=>(await charla(l,[[l==='es'?'hacer una cotización':'make a quote',lectura([])],...pasos])).flujo.datos;
const filas=d=>d.lineas.map(x=>[x.descripcion,Number(x.cantidad),Number(x.precio)]);
const extras=d=>JSON.parse(d.extras);

test('an amount off everything is asked with the figures, never put on a line by itself',async()=>{
 const r=lectura([linea('Pintar la fachada',1,180000),linea('Portón',1,45000)],{descuento:{monto:20000}});
 const {flujo,texto}=await charla('es',[ABRE,['pintar la fachada 180 mil y el portón 45 mil y les rebajo 20 mil en total',r]]);
 assert.equal(flujo.datos.rebaja,undefined);assert.equal(flujo.campo,'rebaja');assert.match(texto,/¿Lo hago así\?/);
});

test('an amount off a work they named is applied',async()=>{
 const d=await cotiza('es',[['pintura 180 mil y portón 45 mil, les rebajo 5 mil en el portón',lectura([linea('Pintura',1,180000),linea('Portón',1,45000)],{descuento:{monto:5000,solo_en:'Portón'}})]]);
 assert.equal(d.rebaja,'si');
});

test('a deposit in percent carries its amount',async()=>{
 const d=await cotiza('es',[['cambiar la tubería 120 mil y pido el cuarenta por ciento para empezar',lectura([linea('Cambiar la tubería',1,120000)],{notas:['Pido el cuarenta por ciento para empezar']})]]);
 assert.deepEqual([extras(d).adelanto?.tipo,extras(d).adelanto?.n,extras(d).notas],['parte',40,'']);
});

test('what goes free if they accept is not added to the total, and is said apart',async()=>{
 const d=await cotiza('es',[['el diagnóstico son quince mil pero no se le cobra si acepta el trabajo, y la recarga de gas 38 mil',lectura([linea('Diagnóstico',1,15000),linea('Recarga de gas',1,38000)])]]);
 assert.deepEqual(filas(d),[['Recarga de gas',1,38000]]);assert.match(extras(d).notas,/15.?000/);assert.equal(d.sin_aplicar,undefined);
});

test('the «mil» of an amount in dollars is not colones',async()=>{
 const d=await cotiza('es',[['el portón son mil cien dólares y la instalación ciento cincuenta dólares',lectura([linea('Portón',1,1100),linea('Instalación',1,150)])]]);
 assert.equal(d.moneda,'USD');assert.deepEqual(d.lineas.map(x=>Number(x.precio)),[1100,150]);
});

test('English hundreds: «one hundred and fifty»',async()=>{
 const d=await cotiza('en',[['painting two bedrooms at one hundred and fifty dollars each and the living room two hundred and twenty',lectura([linea('Painting bedroom',2,150),linea('Painting living room',1,220)])]]);
 assert.deepEqual(d.lineas.map(x=>Number(x.precio)),[150,220]);
});

test('a name stops where the name stops, and the rest is still read',async()=>{
 const d=await cotiza('en',[['client is Trevor Nakamura in Escazu um rewiring the outdoor lights 110000 colones',lectura([linea('Rewiring the outdoor lights',1,110000)])]]);
 assert.equal(d.cliente,'Trevor Nakamura');assert.equal(d.lineas.length,1);
 const u=await cotiza('en',[['his name is uh Santiago Ferrell',lectura([])]]);
 assert.equal(u.cliente,'Santiago Ferrell');
 const e=await cotiza('es',[['ah el nombre es doña Flor Umaña se me olvidaba',lectura([])]]);
 assert.equal(e.cliente,'Doña Flor Umaña');
});

test('a tax is never a work, and a search in the middle is not the client',async()=>{
 const r=lectura([linea('Timer switch',1,18000),linea('IVA on everything',1,null)],{iva:'aparte'});
 const d=await cotiza('en',[['timer switch 18000 and add IVA on everything',r]]);
 assert.equal(d.lineas.length,1);assert.equal(d.iva,'mas_iva');
 const {flujo}=await charla('es',[ABRE,['arreglar el techo 90 mil',lectura([linea('Arreglar el techo',1,90000)])],['ah, necesito un plomero en Heredia',lectura([linea('Arreglar el techo',1,90000)],{cliente:'un plomero en Heredia'})]]);
 assert.equal(flujo.datos.cliente,undefined);
});

test('«I need a quote» asks whose it is, and the answer goes on from there',async()=>{
 for(const [l,text] of [['es','necesito una cotización'],['en','I need an estimate']]){
  const {flujo,j}=await charla(l,[[text]]);
  assert.equal(flujo,null);assert.equal(j.replies[0].chips.length,2);
  const suya=await charla(l,[[text],[j.replies[0].chips[0].text,lectura([])]]);
  assert.equal(suya.flujo?.id,'hacer_cotizacion');
  const pide=await charla(l,[[text],[j.replies[0].chips[1].text]]);
  assert.equal(pide.flujo?.id,'crear_solicitud');
 }
 const dictada=await charla('es',[['es para don Gerardo cambiar el tablero 95 mil y el tablero nuevo 68 mil'],['es para un cliente mío',lectura([linea('Cambiar el tablero',1,95000),linea('Tablero nuevo',1,68000)])]]);
 assert.equal(dictada.flujo?.datos.lineas?.length,2);
});

test('a job started first, with another one «since», is not «to date»',async()=>{
 const {numerosDichos}=await (await import('./_carga.mjs')).cargar(new URL('../../',import.meta.url))('lib/asistente/flujos/documentos/numeros.ts');
 assert.deepEqual(numerosDichos('a hundred and twenty')[0].valores,[120]);
});

test('a dictation goes on even when the question about whose quote it is goes unanswered',async()=>{
 const r=lectura([linea('Levantar tapia',12,40000),linea('Repello',1,110000)]);
 const {flujo}=await charla('es',[['levantar tapia doce metros a cuarenta mil el metro, repello ciento diez mil'],['los materiales van aparte, es pura mano de obra',r]]);
 assert.equal(flujo?.id,'hacer_cotizacion');assert.equal(flujo.datos.lineas.length,2);
});

test('«waived if they buy the package» is not added, and their condition is kept',async()=>{
 const d=await cotiza('en',[['8 sessions at 30 dollars a session and one home evaluation 45 dollars, waived if they buy the package',lectura([linea('Sessions',8,30),linea('Home evaluation',1,45)])]]);
 assert.deepEqual(filas(d),[['Sessions',8,30]]);assert.match(extras(d).notas,/buy/);
});

test('the discount said again while it is being asked is not «without a discount», and it stays asked',async()=>{
 const r=lectura([linea('Pintar la fachada',1,180000),linea('Portón',1,45000)],{descuento:{monto:20000}});
 const {flujo}=await charla('es',[ABRE,['pintar la fachada 180 mil y el portón 45 mil y les rebajo 20 mil',r],['les hago veinte mil de descuento',r],['listo'],['listo']]);
 // The engine leaves it for the end; it is never dropped nor taken for a «no».
 assert.equal(flujo.datos.rebaja,undefined);assert.equal(flujo.datos.rebaja_de,'20000');assert.ok(!flujo.omitidos.includes('rebaja'));assert.ok(flujo.campo);
});

test('a surname in small letters stays with the name',async()=>{
 const d=await cotiza('es',[['el cliente es Juan perez, pintar 90 mil',lectura([linea('Pintar',1,90000)])]]);
 assert.equal(d.cliente,'Juan Perez');
});
