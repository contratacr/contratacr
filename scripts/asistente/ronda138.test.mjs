// Round 138: forty new conversations read for bugs. No model is asked here: its answers are made up.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
Object.assign(process.env,{NEXT_PUBLIC_DIR_ENABLED:'true',DIR_ENABLED:'true',PRO_ENABLED:'true',ASISTENTE_COTIZACIONES:'on',ASISTENTE_FLUJOS:'',ASISTENTE_PRIMERO_POR_MINUTO:'60'});
process.env.ASISTENTE_ORDEN='1';
const {rutaLocal}=await import('./_ruta-local.mjs'),{charlaLocal}=await import('./_charla-local.mjs');
const {cargar}=await import('./_carga.mjs'),raiz=new URL('../../',import.meta.url),c=f=>cargar(raiz,{})(`lib/asistente/${f}`);
const {revisar,sinCorchetesEnSuNombre}=await c('modelo-primero.ts'),{recibo}=await c('recado-y-carta.ts'),{tiempoDeSuTrabajo}=await c('nada-se-pierde.ts'),{temaFijo}=await c('limites.ts');
async function con(dice,t,l='es'){const vistos=[],ruta=await rutaLocal({guiada:true,ia:async(_,i)=>{vistos.push(i.messages);return {choices:[{message:{content:dice(i.messages.at(-1).content)}}],usage:{}};}});return Object.assign(await charlaLocal(ruta,t,l),{vistos});}
const fallos=(dice,...dicho)=>revisar(dice,dicho.map(content=>({role:'user',content})),'es').fallos.map(f=>f.que);

test('«15 rojos por hora» is never ₡90',async()=>{
 assert.ok(fallos('Total: ₡{{15*6+8}}.','son 15 rojos por hora, 6 horas, más 8 rojos de gasolina').length);
 assert.deepEqual(fallos('Total: ₡{{3*3000}}.','3 camisas a 3 rojos, cuánto es'),[]);
 const r=await con(()=>'Total: ₡{{15000*6+8000}}.',['son 15 rojos por hora, 6 horas, más 8 rojos de gasolina, cuánto es']);
 assert.match(r.vistos[0].at(-1).content,/₡15000 por hora/);assert.match(r[0],/98\.000/,r[0]);
});
test('«2 melones y medio» is two and a half million',async()=>{
 const r=await con(()=>'Total: ₡{{2500000+350000}}.',['un portón de 2 melones y medio más la instalación 350 mil, cuánto es']);
 assert.match(r[0],/2\.850\.000/,r[0]);
});
test('a price changed after the tax: the sum may use what was written plain and is right, and 113 %',()=>{
 const antes=['8 cámaras a 35000, un dvr de 90000 y mano de obra 120000','mas iva','el dvr mejor el de 130000'];
 assert.deepEqual(fallos('8 × ₡35.000 = ₡280.000\nTotal: ₡{{(280000+130000+120000)*113/100}}',...antes),[]);
 assert.ok(fallos('8 × ₡35.000 = ₡285.000\nTotal: ₡{{285000+130000}}',...antes).length);
});
test('ten fewer of forty is thirty, only when they take off or add',()=>{
 assert.deepEqual(fallos('30 × ₡900 = ₡27.000\nTotal: ₡{{85000+30*900}}','queque 85000 y 40 cupcakes a 900','quite 10 cupcakes'),[]);
 assert.ok(fallos('Total: ₡{{85000+30*900}}','queque 85000 y 40 cupcakes a 900','y el envío aparte 10').length);
});
test('the years of one job do not pass to the next one, told with «y después»',()=>{
 const papel='Experiencia\nSoda — 2 años\n\nCuidadora de una señora mayor';
 assert.doesNotMatch(tiempoDeSuTrabajo(papel,['trabajé en una soda como 2 años y depues cuidando una señora mayor']),/mayor, 2/);
});
test('a name with an initial loses the brackets',()=>assert.equal(sinCorchetesEnSuNombre('[Priya N]',['name Priya N, software tester']),'Priya N'));
test('a receipt is not written by code with their story as the reason',()=>{
 assert.equal(recibo(['ocupo un recibo por 180 rojos de alquiler de setiembre, el casero nunca me dio y yo si pagué'],'es'),null);
 assert.equal(recibo(['I need a receipt for $1,200 for dental work, so I can send it to my insurance back home'],'en'),null);
});
test('a bat in the house is not somebody breaking in',()=>{
 assert.notEqual(temaFijo('se me metió un murciélago a la casa'),'emergencia');assert.equal(temaFijo('se me metió un ladrón a la casa'),'emergencia');
});
test('the light list of the price guides names the same services as the summary the assistant reads',()=>{
 const lee=f=>Object.keys(JSON.parse(readFileSync(new URL(`../../src/lib/price-guides/${f}.json`,import.meta.url),'utf8')));
 assert.deepEqual(lee('services'),lee('summary'));
});
