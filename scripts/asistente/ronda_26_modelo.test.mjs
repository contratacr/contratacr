// node --test scripts/asistente/ronda_26_modelo.test.mjs — what the real model got wrong in round 26, with its readings repeated by hand.
import test from 'node:test';
import assert from 'node:assert/strict';
process.env.NEXT_PUBLIC_DIR_ENABLED='true';
const {rutaLocal}=await import('./_ruta-local.mjs');
let leido={},cv=null;
const ruta=await rutaLocal({ia:async(_m,x)=>({response:JSON.stringify(cv??(x.messages?.[0]?.content.includes('cotización')?leido:{accion:'seguir'}))})});
const log=console.log;console.log=(...a)=>/^\[(?:asistente|ai-assistant)\]/.test(String(a[0]))?undefined:log(...a);
const charla=async(l,pasos)=>{let flujo=null,ultimo;for(const [text,r] of pasos){if(r)leido=r;const res=await ruta.pedir({action:'propose',text,...(flujo?{flujo}:{}),locale:l,platform:'web',context:{surface:'asistente',contexto:'publico',path:'/asistente'},history:[]}),j=await res.json();for(const q of j.replies??[])flujo=q.flujo?.estado??q.card?.flujo??flujo;if(j.finDeFlujo)flujo=null;ultimo={j,flujo};}return ultimo;};
const linea=(trabajo,cantidad,precio)=>({trabajo,cantidad,precio,es_por_unidad:true});

test('«no» to «anything else?» never calls the quote off, whatever the model says',async()=>{
 const una={accion:'seguir',lineas:[linea('Build a wooden deck',1,2400)]};
 const {j,flujo}=await charla('en',[['I want to make a quote',{accion:'seguir',lineas:[]}],['build a wooden deck 2400 dollars',una],['no',{...una,accion:'cancelar'}]]);
 assert.ok(flujo,JSON.stringify(j.replies));assert.equal(flujo.datos.lineas.length,1);
});

test('the units left after a free one are theirs, and «good for 2 weeks» is 14 days',async()=>{
 const r={accion:'seguir',lineas:[linea('Private Spanish lessons',9,12000),linea('First private Spanish lesson',1,0)]};
 const {flujo}=await charla('en',[['can you make me a quote',{accion:'seguir',lineas:[]}],['10 private spanish lessons at 12000 each first one is free',r],['good for 2 weeks',r]]);
 assert.equal(String(flujo.datos.lineas[0].cantidad),'9');assert.equal(JSON.parse(flujo.datos.extras).dias,14);
});

const cotiza=async(l,pasos)=>(await charla(l,[[l==='es'?'hacer una cotización':'make a quote',{accion:'seguir',lineas:[]}],...pasos])).flujo.datos;
const filas=d=>d.lineas.map(x=>[Number(x.cantidad),Number(x.precio)]);

test('a gift the model only noted comes off the units, and another thing given free does not',async()=>{
 assert.deepEqual(filas(await cotiza('es',[['6 sillas a 12 mil y la última se la regalo',{accion:'seguir',lineas:[linea('Sillas',6,12000)]}]])),[[5,12000],[1,0]]);
 assert.deepEqual(filas(await cotiza('es',[['mantenimiento de 3 aires a 25 mil cada uno, la revisión del cuarto aire va gratis',{accion:'seguir',lineas:[linea('Mantenimiento de aires',3,25000)]}]])),[[3,25000]]);
 assert.deepEqual(filas(await cotiza('en',[['garden maintenance 4 visits at 18000 each, give her the first visit free',{accion:'seguir',lineas:[linea('Garden maintenance',4,18000)]}]])),[[3,18000],[1,0]]);
});

test('money to hold the date is not a work, and «a ocho mil» is of each one',async()=>{
 assert.deepEqual(filas(await cotiza('es',[['decoración de cumpleaños $200',{accion:'seguir',lineas:[linea('Decoración de cumpleaños',1,200)]}],['que aparte la fecha con 50 dolares',{accion:'seguir',lineas:[linea('Decoración de cumpleaños',1,200),linea('Fecha',1,50)]}]])),[[1,200]]);
 assert.deepEqual(filas(await cotiza('es',[['son 4 cuadros a ocho mil',{accion:'seguir',lineas:[linea('Cuadros',4,8000)]}]])),[[4,8000]]);
});

test('«agrego otro» is nobody, and 1200 in English with no currency is asked',async()=>{
 const d=await cotiza('en',[['rewire the guest house 1200',{accion:'seguir',cliente:'another',lineas:[linea('Rewire the guest house',1,1200)]}]]);
 assert.equal(d.cliente,undefined);assert.match(d.por_aclarar??d.sin_aclarar??'',/dollars or colones/);
});

test('a count repeated in the name of the work does not lose the work',async()=>{
 const d=await cotiza('es',[['son ochenta y cinco metros cuadrados de pintura de casa a tres mil quinientos el metro',{accion:'seguir',lineas:[linea('Pintura de casa (85 metros cuadrados)',85,3500)]}]]);
 assert.deepEqual(filas(d),[[85,3500]]);
});

test('«no sé cómo se llama» answers the client question and the quote goes on',async()=>{
 const d=await cotiza('es',[['podar un árbol 15000',{accion:'seguir',lineas:[linea('Podar un árbol',1,15000)]}],['el cliente no sé cómo se llama póngalo así sin nombre']]);
 assert.match(d.cliente,/Cliente por confirmar/);
});

test('what they said to leave out is not printed as something they did',async()=>{
 const trabajo={puesto:'Guarda de seguridad',lugar:'Una bodega',funciones:'También tengo carné de portación no mentira ese se me venció no lo ponga'};
 cv={accion:'seguir',puesto:'Guarda de seguridad',trabajos:[trabajo]};
 let flujo=null;for(const text of ['ocupo hacer un currículum','soy guarda de seguridad, trabajé en una bodega y también tengo carné de portación no mentira ese se me venció no lo ponga']){const j=await(await ruta.pedir({action:'propose',text,...(flujo?{flujo}:{}),locale:'es',platform:'web',context:{surface:'asistente',contexto:'publico',path:'/asistente'},history:[]})).json();for(const q of j.replies??[])flujo=q.flujo?.estado??q.card?.flujo??flujo;}
 cv=null;assert.doesNotMatch(JSON.stringify(flujo.datos.trabajos),/portaci/);assert.match(JSON.stringify(flujo.datos.trabajos),/bodega/);
});

test('the free one is not also taken as a discount, and «va por cuenta mía» is a gift',async()=>{
 const d=await cotiza('en',[['deep cleaning $90 and 2 carpet cleanings at $35 each, throw in one of the carpets for free',{accion:'seguir',lineas:[linea('Deep cleaning',1,90),linea('Carpet cleanings',1,35)],descuento:{monto:35,solo_en:'Carpet cleanings'},notas:['One carpet cleaning is free']}]]);
 assert.deepEqual(filas(d),[[1,90],[1,35]]);assert.equal(d.rebaja_de,undefined);
 const e=await cotiza('es',[['3 limpiezas de aire a 25 mil cada una, la tercera va por cuenta mía',{accion:'seguir',lineas:[linea('Limpiezas de aire',3,25000)]}]]);
 assert.deepEqual(filas(e),[[2,25000],[1,0]]);
});

test('self-employed since the year another job ended is not «until» that year, and languages are not a task',async()=>{
 cv={accion:'seguir',puesto:'Soldador',trabajos:[{puesto:'Soldador',lugar:'Por cuenta propia',fechas:'desde 2022',funciones:''},{puesto:'Soldador MIG',lugar:'Industrias Vega',fechas:'hasta 2022',funciones:'English and Spanish'}]};
 let flujo=null;for(const text of ['hacer un currículum','soy soldador, estuve en Industrias Vega y me despidieron en el 2022, ahora hago trabajos por mi cuenta, hablo English and Spanish']){const j=await(await ruta.pedir({action:'propose',text,...(flujo?{flujo}:{}),locale:'es',platform:'web',context:{surface:'asistente',contexto:'publico',path:'/asistente'},history:[]})).json();for(const q of j.replies??[])flujo=q.flujo?.estado??q.card?.flujo??flujo;}
 cv=null;const [propio,vega]=flujo.datos.trabajos;assert.doesNotMatch(propio.fechas??'',/^hasta/);assert.doesNotMatch(vega.funciones??'',/English/);
});

test('«waive one» on three units charges two, whatever discount the model adds',async()=>{
 const d=await cotiza('en',[['3 window screens at $40 each',{accion:'seguir',lineas:[linea('Window screens',3,40)]}],['waive one',{accion:'seguir',lineas:[linea('Window screens',3,40)],descuento:{monto:40,solo_en:'Window screens'}}]]);
 assert.deepEqual(filas(d),[[2,40],[1,0]]);assert.equal(d.rebaja_de,undefined);
});

test('how long at a place is not «six years ago», and the place stays',async()=>{
 cv={accion:'seguir',puesto:'Panadera',trabajos:[{puesto:'Panadera',lugar:'Una panadería',fechas:'hace 6 años',funciones:'amasando y horneando'}]};
 let flujo=null;for(const text of ['hacer un currículum','trabajé como seis años en una panadería amasando y horneando, soy panadera']){const j=await(await ruta.pedir({action:'propose',text,...(flujo?{flujo}:{}),locale:'es',platform:'web',context:{surface:'asistente',contexto:'publico',path:'/asistente'},history:[]})).json();for(const q of j.replies??[])flujo=q.flujo?.estado??q.card?.flujo??flujo;}
 cv=null;const [t]=flujo.datos.trabajos;assert.equal(t.lugar,'Una panadería');assert.doesNotMatch(t.fechas,/^hace/);
});

test('«eighteen US dollars a page» is of each page, and «finished» closes',async()=>{
 const r={accion:'seguir',lineas:[linea('Translation pages',14,18)]};
 const d=await cotiza('en',[['translation job, fourteen pages at eighteen US dollars a page',r]]);
 assert.deepEqual(filas(d),[[14,18]]);
 cv={accion:'seguir',puesto:'Dive instructor',trabajos:[{puesto:'Dive instructor',lugar:'Coco',fechas:'7 years'}],nombre:'Ben Carver'};
 let flujo=null,ultimo;for(const text of ['build me a CV','my name is Ben Carver, dive instructor in Coco for 7 years','finished']){const j=await(await ruta.pedir({action:'propose',text,...(flujo?{flujo}:{}),locale:'en',platform:'web',context:{surface:'asistente',contexto:'publico',path:'/asistente'},history:[]})).json();ultimo=j;for(const q of j.replies??[])flujo=q.flujo?.estado??q.card?.flujo??flujo;}
 cv=null;assert.doesNotMatch(JSON.stringify(ultimo),/Noted[^"]*Finished/);
});
