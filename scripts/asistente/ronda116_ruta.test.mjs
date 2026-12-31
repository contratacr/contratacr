// Round 116, whole conversations against the route without a model.
import test from 'node:test';
import assert from 'node:assert/strict';
import {PLATA} from './_plata.mjs';
// As production runs: the assistant only guides.
Object.assign(process.env,{NEXT_PUBLIC_DIR_ENABLED:'true',DIR_ENABLED:'true',PRO_ENABLED:'true',ASISTENTE_COTIZACIONES:'on',ASISTENTE_FLUJOS:''});
const {rutaSinModelo,charlaLocal}=await import('./_charla-local.mjs');
const ruta=await rutaSinModelo();
test('the tax after a price that went up',async()=>{
 const s=await charlaLocal(ruta,['cotización para Mariela Soto: mano de obra 80 mil, materiales 45 mil','los materiales subieron a 52 mil','y agréguele el IVA']);
 assert.match(s[2],PLATA);assert.doesNotMatch(s[2],/200\.010/);
});
test('a receipt of a part is written, not added up as a sum',async()=>{
 const s=await charlaLocal(ruta,['haga un recibo por 120 mil que me pagó don Efraín de adelanto por la tapia, el total es 300 mil']);
 assert.match(s[0],/Recibí de don Efraín/);
});
test('until when the marchamo is paid is the verified date, and the model is not asked',async()=>{
 let preguntado=0;process.env.ASISTENTE_ORDEN='1';globalThis.__asistente.ia={run:async()=>{preguntado++;return {response:'No tengo una fecha verificada.'};}};
 try{const s=await charlaLocal(ruta,['para cuándo se paga el marchamo']);assert.match(s[0],/31 de diciembre/);assert.equal(preguntado,0);}
 finally{delete process.env.ASISTENTE_ORDEN;globalThis.__asistente.ia=null;}
});
test.after(()=>ruta.cerrar());
