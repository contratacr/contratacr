// Round 137: the 136 read blind with forty new conversations, and what it got wrong. No model is asked here: its answers are made up.
import test from 'node:test';
import assert from 'node:assert/strict';
Object.assign(process.env,{NEXT_PUBLIC_DIR_ENABLED:'true',DIR_ENABLED:'true',PRO_ENABLED:'true',ASISTENTE_COTIZACIONES:'on',ASISTENTE_FLUJOS:'',ASISTENTE_PRIMERO_POR_MINUTO:'60'});
process.env.ASISTENTE_ORDEN='1';
const {rutaLocal}=await import('./_ruta-local.mjs'),{charlaLocal}=await import('./_charla-local.mjs');
const {cargar}=await import('./_carga.mjs'),raiz=new URL('../../',import.meta.url),c=f=>cargar(raiz,{})(`lib/asistente/${f}`);
const {revisar}=await c('modelo-primero.ts'),{recibo}=await c('recado-y-carta.ts');
async function con(dice,t,l='es'){const vistos=[],ruta=await rutaLocal({guiada:true,ia:async(_,i)=>{vistos.push(i.messages);return {choices:[{message:{content:dice(i.messages.at(-1).content)}}],usage:{}};}});return Object.assign(await charlaLocal(ruta,t,l),{vistos});}
const fallos=(dice,...dicho)=>revisar(dice,dicho.map(content=>({role:'user',content})),'es').fallos.map(f=>f.que);

test('«rojos» written as a number times a thousand, and a bare figure next to them',()=>{
 assert.deepEqual(fallos('Total: ₡{{22500+10*1000}}.','carne 22500 y birras 10 rojos, cuánto es'),[]);
 assert.deepEqual(fallos('Quedan ₡{{(90000-20000)/2}} cada uno.\n[[suma: 20000+2*((90000-20000)/2) = 90000]]','materiales por 90 rojos, Marco solo pone 20 y el resto a medias entre Luis y yo'),[]);
});
test('the model is told what «tejas» are worth',async()=>{
 const r=await con(()=>'Son ₡{{2*1500}}.',['2 cafés a 15 tejas, cuánto es']);
 assert.match(r.vistos[0].at(-1).content,/₡1500/);assert.match(r[0],/3\.000/,r[0]);
});
test('beside «tejas», the «rojos» are written out too: it had multiplied one by the other',async()=>{
 const r=await con(()=>'Total ₡{{10000+3500}}.',['birras 10 rojos y carbón 35 tejas, cuánto es']);
 assert.match(r.vistos[0].at(-1).content,/birras ₡10000 y carbón ₡3500/);assert.match(r[0],/13\.500/,r[0]);
});
test('a split by nights counts nights, not people',()=>{
 assert.deepEqual(revisar('You pay {{2*(210000/5)}}, Ben {{2*(210000/5)}}, Lisa {{210000/5}}.\n[[suma: 2*(210000/5)+2*(210000/5)+210000/5 = 210000]]',[{role:'user',content:'3 of us rented a house, 210000 total. I stayed 2 nights, Ben 2, Lisa 1. split it by nights'}],'en').fallos,[]);
});
test('a change with no old figure goes to the model, and its new total is shown',async()=>{
 const r=await con(x=>/mejor la mitad/.test(x)?'La mitad de ₡180.000 es ₡{{180000/2}}.':'El 40 % de ₡180.000 es ₡{{180000*40/100}}.',['el trabajo es de 180 mil, pido 40% de adelanto cuánto es','mejor la mitad']);
 assert.match(r[1],/90\.000/,r[1]);
});
test('after something is taken off, what is added is still of the model',async()=>{
 const r=await con(x=>/transporte/.test(x)?'Total: ₡{{60000+8000}}.':/quite/.test(x)?'Total: ₡{{95000-35000}}.':'Total: ₡{{60000+35000}}.',['mano de obra 60000 y materiales 35000, cuánto es','quite los materiales','agréguele 8 rojos de transporte']);
 assert.match(r[2],/68\.000/,r[2]);
});
test('a change answered with the old total is not shown',async()=>{
 for(const cambio of ['se me olvidó, falta contar 3 mil del uber','quite el acarreo']){
  const r=await con(()=>'Total: ₡{{80000+10000}}.',['verja 80 mil y acarreo 10 mil, cuánto es',cambio]);
  assert.doesNotMatch(r[1],/90\.000/,r[1]);
 }
});
test('one thing taken off changes one line of the sum, not two',async()=>{
 const r=await con(x=>/quite/.test(x)?'2 × ₡3.500 + 1 × ₡1.800 = ₡{{2*3500+1800}}.':'3 × ₡3.500 + 2 × ₡1.800 = ₡{{3*3500+2*1800}}.',['3 casados a 3500 y 2 frescos a 1800, cuánto es','quite un fresco']);
 assert.doesNotMatch(r[1],/8\.800/,r[1]);
});
test('«es solo la mitad» under a receipt: the amount is what came in, and the total is twice it',async()=>{
 const r=await con(()=>'Recibí ₡{{75000/2}}.',['hágame un recibo de 75000 que me pagó Carlos por pintar la sala','es solo la mitad']);
 assert.match(r[1],/suma de ₡75\.000/,r[1]);assert.match(r[1],/total es ₡150\.000/i,r[1]);assert.doesNotMatch(r[1],/37\.500/);
});
test('the date and who signs are not the reason of a receipt',()=>{
 const r=recibo(['hagame un recibo, Don Carlos Mora me pago 45000 por arreglar la cañeria hoy 30 de diciembre, yo soy Jose Rojas'],'es');
 assert.match(r,/por arreglar la cañeria\./,r);assert.match(r,/Fecha: 30 de diciembre\nFirma: Jose Rojas/,r);
});
test('roof tiles are not money, nor are half a «rojo» five thousand',async()=>{
 let vistos=0;
 for(const t of ['50 tejas a 3000 cada una, cuánto es','hay que cambiar 20 tejas del techo a 5 mil, cuánto es','4,5 rojos y 3 tejas, cuánto es']){
  const r=await con(()=>'Listo.',[t]);vistos+=r.vistos.length;
  for(const m of r.vistos)assert.doesNotMatch(m.at(-1).content,/₡5000 a|₡2000 del|4,₡/);
 }
 assert.ok(vistos);
});
test('a change in how many they are keeps the total, and its answer is shown',async()=>{
 const r=await con(x=>/somos 9/.test(x)?'Total: ₡36.000. Entre 9, cada uno ₡{{36000/9}}.':'Total: ₡36.000. Entre 8, cada uno ₡{{36000/8}}.',['carne 36000 entre 8, cuánto cada uno','perdón, somos 9, no 8']);
 assert.match(r[1],/4\.000/,r[1]);
});
test('«actually I told her 55» is of the model, and its new total is shown',async()=>{
 const r=await con(x=>/told her/.test(x)?'3 rooms × $55 = ${{3*55}}.':'3 rooms × $50 = ${{3*50}}.',['3 rooms at $50 per room, how much','actually I told her 55 per room'],'en');
 assert.match(r[1],/165/,r[1]);
});
