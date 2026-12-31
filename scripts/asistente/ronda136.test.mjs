// Round 136: forty conversations nobody had seen, read blind. No model is asked here: its answers are made up.
import test from 'node:test';
import assert from 'node:assert/strict';
Object.assign(process.env,{NEXT_PUBLIC_DIR_ENABLED:'true',DIR_ENABLED:'true',PRO_ENABLED:'true',ASISTENTE_COTIZACIONES:'on',ASISTENTE_FLUJOS:'',ASISTENTE_PRIMERO_POR_MINUTO:'60'});
process.env.ASISTENTE_ORDEN='1';
const {cargar}=await import('./_carga.mjs'),raiz=new URL('../../',import.meta.url),c=f=>cargar(raiz,{})(`lib/asistente/${f}`);
const {rutaLocal}=await import('./_ruta-local.mjs'),{charlaLocal}=await import('./_charla-local.mjs');
const {cifrasNuevas}=await c('sin-inventar.ts'),{revisar}=await c('modelo-primero.ts'),{recibo}=await c('recado-y-carta.ts');
// The made up model answers by the last thing said.
async function con(dice,t,l='es'){const ruta=await rutaLocal({guiada:true,ia:async(_,i)=>({choices:[{message:{content:dice(i.messages.at(-1).content)}}],usage:{}})});return charlaLocal(ruta,t,l);}

test('a slip that is said to be one is of the model again, and its answer shows the new figure',async()=>{
 const r=await con(x=>/perd/.test(x)?'Con 9 sacos: {{9*8000}} colones.':'Son {{7*8000}} colones.',['7 sacos de cemento a 8 mil cada uno, cuánto es','perdón, eran 9 sacos y no 7']);
 assert.match(r[1],/72\.000/,r[1]);
});
test('an answer after a slip without the new figure was worked out with the old one: it is not shown',async()=>{
 const r=await con(x=>/perd/.test(x)?'El total es {{7*8000}} colones.':'Son {{7*8000}} colones.',['7 sacos de cemento a 8 mil cada uno, cuánto es','perdón, eran 9 sacos y no 7']);
 assert.doesNotMatch(r[1],/56\.000/,r[1]);
});
test('which changes can be checked',()=>{
 assert.deepEqual(cifrasNuevas(['7 sacos a 8 mil'],'perdón, eran 9 sacos y no 7'),[9]);
 assert.deepEqual(cifrasNuevas(['somos 4 y sale 40 mil'],'cada quien cuánto'),[]);
 for(const t of ['quite el acarreo','ahora para Rita: verja 90 mil','el acarreo es 12 mil'])assert.equal(cifrasNuevas(['verja 80 mil y acarreo 10 mil'],t),null,t);
});
test('the total of a share may be a sum of their own figures',()=>{
 const dicho=[{role:'user',content:'el rancho sale en 60 mil y vamos 5'},{role:'user',content:'sume 8500 de carbón, entre todos'}];
 assert.deepEqual(revisar('₡60.000 + ₡8.500 = ₡68.500. Cada uno pone ₡{{(60000+8500)/5}}.\n[[suma: 5*((60000+8500)/5) = 68500]]',dicho,'es').fallos,[]);
});
test('a receipt keeps the whole last word, and «i got … cash» is how it was paid',()=>{
 assert.match(recibo(['recibo de 30000 que me pagó Luis por limpiar la cañería'],'es'),/por limpiar la cañería\./);
 const r=recibo(['write a receipt, i got $90 cash from Paul for mowing the yard'],'en');
 assert.match(r,/for mowing the yard\.\nPaid in cash\./);assert.doesNotMatch(r,/i got/);
});
test('a quote asked with its figures is written, not explained as a screen',async()=>{
 const r=await con(()=>'Quote: 3 × $30 + $50 = ${{3*30+50}}.',['can you make a quote for hanging 3 shelves at $30 each plus $50 for materials'],'en');
 assert.match(r[0],/\$140/,r[0]);
});
test('what is asked after a slip goes on from the answer that had the new figure',()=>{
 const antes=['7 sacos a 8 mil','perdón, eran 9 sacos'];
 assert.deepEqual(cifrasNuevas(antes,'y 5 mil de acarreo, cuánto queda','9 × ₡8.000 = ₡72.000.'),[]);
 assert.deepEqual(cifrasNuevas(antes,'y 5 mil de acarreo, cuánto queda','Escríbame una cuenta a la vez.'),[9]);
});
test('who to hire is not sent to the requests of clients',async()=>{
 const ruta=await rutaLocal({guiada:true,ia:async(_,i)=>({choices:[{message:{content:/Diga cuál de la lista/.test(i.messages[0].content)?JSON.stringify({n:Number(/(\d+)\D{0,4}un profesional quiere ver los trabajos/.exec(i.messages[0].content)[1])}):'Search for "electrician" and your area.'}}],usage:{}})});
 assert.doesNotMatch((await charlaLocal(ruta,['how do i find an electrician on this site in Heredia'],'en'))[0],/Send proposal/);
});
