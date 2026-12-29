// Round 109 (28-Dec-2026): what was handed over, told as what was missing; and «nvm» told as not understood.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {rutaLocal} from './_ruta-local.mjs';
// As the site runs: only guiding (without this the harness brings the old flows back).
process.env.ASISTENTE_FLUJOS='';
const ruta=await rutaLocal({guiada:true,ia:async()=>{throw Error('sin cupo');}});
const {memoriaDelChat}=await import('../../src/lib/asistente/memoria-del-chat.ts');
/** Every answer of a conversation, sent as the site sends each message. */
async function charlar(t,l='es',modelo=true){
 if(modelo)process.env.ASISTENTE_ORDEN='modelo';else delete process.env.ASISTENTE_ORDEN;
 const msgs=[],out=[];
 for(const text of t){const j=await(await ruta.pedir({action:'propose',text,lista:memoriaDelChat(msgs),locale:l,platform:'web',context:{surface:'asistente',contexto:'publico',path:'/asistente'},
   charla:msgs.map(m=>({role:m.role,content:m.body.slice(0,900)})).filter(m=>m.content.trim()),history:msgs.slice(-8).map(m=>({role:m.role,content:m.body,serviceId:null})).filter(m=>m.content.trim())})).json();
  msgs.push({role:'user',body:text});for(const q of j.replies??[])msgs.push({role:'assistant',body:q.text??'',items:q.items,busqueda:q.busqueda,foco:q.foco});
  out.push((j.replies??[]).map(q=>q.text).join('\n'));}
 return out;
}
const ultima=async(...a)=>(await charlar(...a)).at(-1);
const TRATO='el trabajo vale medio millon y pide un adelanto del 40%';

test('lo entregado se resta de lo pactado, con modelo primero y sin él',async()=>{
 for(const modelo of [true,false])for(const dado of ['me dio 150 mil nada mas, cuanto falta','solo abonó 150 mil, cuánto debe','me pagó 150 mil, cuanto falta','solo me abonó 150 mil, cuánto falta','apenas me dieron 150, cuánto queda debiendo','me ha dado 150 mil, cuánto falta','le di 150 mil, cuánto me falta']){
  const r=await ultima([TRATO,'cuanto queda pendiente',dado],'es',modelo);
  assert.match(r,/₡200\.000 − ₡150\.000 = ₡50\.000/,`${dado} => ${r}`);assert.match(r,/₡500\.000 − ₡150\.000 = ₡350\.000/,dado);assert.doesNotMatch(r,/Faltan ₡150/);
 }
 for(const dado of ['he only paid 150, how much is left','they only gave me 150 dollars, how much is missing','i only got 150, how much does he owe']){
  const r=await ultima(['the job is 500 dollars and i asked for a 40% deposit',dado],'en');assert.match(r,/\$200 − \$150 = \$50/,`${dado} => ${r}`);assert.match(r,/\$500 − \$150 = \$350/,dado);
 }
 assert.match(await ultima([TRATO,'me dio 150 mil nada mas','y cuanto falta']),/= ₡50\.000/);
});
test('sin «me»: «pagó», «el cliente abonó»; «el pago» y «cuánto pago» no son plata entregada',async()=>{
 const {loDadoContraLoPactado:f}=await import('../../src/lib/asistente/del-hilo.ts');
 for(const t of ['el cliente abonó 150 mil, cuánto debe','pagó 150 mil, cuánto falta','depositó 150 mil, cuánto queda','el cliente abono 150 mil, cuanto debe'])assert.match(f(t,[TRATO],[],'es')??'',/= ₡50\.000/,t);
 for(const t of ['el pago es de 150 mil, cuanto queda','si pago 150 mil, cuanto queda','cuánto pago si son 150 mil, falta algo'])assert.equal(f(t,[TRATO],[],'es'),null,t);
});
test('con solo el total, o solo el adelanto, se resta de eso',async()=>{
 assert.match(await ultima(['el trabajo vale 500 mil','me dio 150 mil nada mas, cuanto falta']),/₡500\.000 − ₡150\.000 = ₡350\.000/);
 assert.match(await ultima(['quedamos en 200 mil de adelanto','solo me dio 150 mil, cuanto falta']),/adelanto: ₡200\.000 − ₡150\.000 = ₡50\.000/);
 assert.match(await ultima(['i charged 500 dollars','she only paid me 150, how much is left'],'en'),/\$500 − \$150 = \$350/);
});
test('sin monto pactado en la charla, se pregunta',async()=>{
 for(const [l,t,si] of [['es','me dio 150 mil nada más, cuánto falta',/acordado.*₡150\.000/],['es','solo abonó 150 mil, cuánto debe',/acordado/],['en','he only paid 150 dollars, how much does he still owe',/agreed.*\$150/]]){
  const r=await ultima([t],l);assert.match(r,si,`${t} => ${r}`);
 }
});
test('cuando la cifra sí es lo que falta, o no está claro, no se resta',async()=>{
 const {loDadoContraLoPactado:f,delAdelanto}=await import('../../src/lib/asistente/del-hilo.ts');
 for(const t of ['me faltan 150 mil, cuanto me dio','me debe 150 mil, cuanto falta','me quedó debiendo 150 mil, cuanto debe','me dio todo menos 150 mil, cuanto falta','me dio 150 mil de menos, cuanto falta','solo me dio el adelanto, faltan 150 mil, cuanto es','me dio 20 mil de vuelto, cuanto falta','me dio 150 mil de descuento, cuanto queda','i paid all but 150, how much is left','he still owes me 150, how much did he pay']){
  assert.equal(f(t,[TRATO],[],'es'),null,t);assert.equal(delAdelanto(t,[TRATO],'es'),null,t);
 }
 // A second payment: the second one alone is not all that was paid.
 assert.equal(f('me dio 20 mil, cuanto falta',[TRATO,'me dio 150 mil'],[],'es'),null);
 // Two sums, or a count before: the model reads it.
 assert.equal(f('me dio 150 mil, cuanto falta',['son 12 ventanas a 7500 cada una'],[],'es'),null);
 assert.equal(f('me dio 150 mil, cuanto falta',['el trabajo vale 500 mil','mas 15 mil de transporte'],[],'es'),null);
 // Exactly half: what is missing is the same figure, and it is right.
 assert.match(f('me dio 100 mil, cuanto falta',[TRATO],[],'es'),/₡200\.000 − ₡100\.000 = ₡100\.000/);
});
test('el modelo que dice que falta lo que ya le dieron no sale así',async()=>{
 const {revisar}=await import('../../src/lib/asistente/modelo-primero.ts');
 const charla=[{role:'user',content:TRATO},{role:'assistant',content:'El adelanto sería de ₡200.000 y el resto, ₡300.000.'},{role:'user',content:'me soltó 150 mil, cuanto falta'}];
 const malo=revisar('Faltan ₡150.000 del adelanto: 40% de ₡500.000 = ₡{{500000*40/100}}, menos ₡150.000 = ₡{{500000*40/100-150000}}.',charla,'es');
 assert.ok(malo.fallos.some(x=>/ya le dieron/.test(x.que)),JSON.stringify(malo.fallos));
 const bueno=revisar('Faltan ₡50.000 del adelanto: ₡200.000, menos ₡150.000 = ₡{{500000*40/100-150000}}.',charla,'es');
 assert.ok(!bueno.fallos.some(x=>/ya le dieron/.test(x.que)),JSON.stringify(bueno.fallos));
});
test('«nvm» cierra, no es un «no le entendí»',async()=>{
 for(const l of ['en','es'])for(const antes of [[],['i need a plumber'],['asdfgh']])for(const modelo of [true,false]){
  const r=await ultima([...antes,'nvm'],l,modelo);assert.doesNotMatch(r,/No le entendí|did not quite|Empecemos por|start simple/i,`${l} ${antes} => ${r}`);
 }
});
