// node --test scripts/asistente/ronda_26.test.mjs — amounts said in words, deposits said with more words, and no invented client. No model.
import test from 'node:test';
import assert from 'node:assert/strict';
process.env.NEXT_PUBLIC_DIR_ENABLED='true';
const {rutaSinModelo,documentoLocal}=await import('./_charla-local.mjs');
const ruta=await rutaSinModelo();
const {condicionesDe}=await import('../../src/lib/asistente/flujos/documentos/condiciones.ts');
const {juntarMonto,numerosEnteros}=await import('../../src/lib/quote-ai.ts');
const {cotizaASuCliente}=await import('../../src/lib/asistente/interpretar.ts');
const log=console.log;console.log=(...a)=>/^\[(?:asistente|ai-assistant)\]/.test(String(a[0]))?undefined:log(...a);
const cobra=async(l,...t)=>{const {guardado,salida}=await documentoLocal(ruta,t,l);assert.ok(guardado,salida.join('\n---\n'));return guardado;};
const lineas=q=>q.items.map(i=>[i.quantity,i.unit_price]);
const cifras=t=>juntarMonto(numerosEnteros(t));

test('hundreds with no thousand are read whole',()=>{
 assert.equal(cifras('cobro doscientos cincuenta colones el metro'),'cobro 250 colones el metro');
 assert.equal(cifras('unos seiscientos metros a novecientos el litro'),'unos 600 metros a 900 el litro');
 assert.equal(cifras('mil quinientos el litro'),'1500 el litro');
 assert.equal(cifras('dos mil doscientos'),'2200');
 assert.equal(cifras('cincuenta por ciento'),'cincuenta por ciento');
});

test('a deposit said with more words leaves nothing behind',()=>{
 for(const [t,n] of [['ella me va a dar de adelanto cien mil',100000],['dan un adelanto de cien mil',100000],['de adelanto me deja treinta mil',30000],['ya me dio veinte mil de señal',20000],['he paid twenty thousand up front',20000]]){
  const c=condicionesDe(t,'2026-12-24');assert.deepEqual([c?.adelanto?.n,c?.resto],[n,''],t);
 }
});

test('«sin nombre» is not the name of the client, and the units said in words stay whole',async()=>{
 const q=await cobra('es','hacer una cotización','son ochenta y cinco metros a tres mil quinientos el metro','el cliente no sé cómo se llama póngalo así sin nombre','no, eso es todo','Laura Mora','listo');
 assert.equal(q.clientName,'Laura Mora');assert.deepEqual(lineas(q),[[85,3500]]);
});

test('a price said in words after asking for a quote is the person’s own price',()=>{
 assert.equal(cotizaASuCliente('es pintar la casa a tres mil quinientos el metro',['ocupo una cotización']),true);
 assert.equal(cotizaASuCliente('un pintor en Heredia',['ocupo una cotización']),false);
});

test('another part of a work never replaces the price of the one noted',async()=>{
 const q=await cobra('es','hacer una cotización','cambiar lámparas 40 mil y la mano de obra del breaker nuevo veinticinco mil','no, eso es todo','los materiales del breaker quince mil','Gilberto Solís','listo');
 assert.deepEqual(lineas(q),[[1,40000],[1,25000],[1,15000]]);
});

test('tens said in words are the quantity, and «seventy five» is one number',async()=>{
 const q=await cobra('es','hacer una cotización','cincuenta platos de arroz a cuatro mil cada uno','no, eso es todo','Rebeca Mora','listo');
 assert.deepEqual(lineas(q),[[50,4000]]);
 const en=await cobra('en','create a quotation','photography seventy five dollars','no, that is all','Ana Smith','done');
 assert.deepEqual(lineas(en),[[1,75]]);
});

test('a condition about the job is nobody’s name',async()=>{
 const q=await cobra('es','hacer una cotización','mano de obra 28 mil','no, eso es todo','si acepta el arreglo el diagnóstico no se lo cobro','Damaris Mora','listo');
 assert.equal(q.clientName,'Damaris Mora');
});

test('what the comparison with the old conversations showed',async()=>{
 const frenos=await cobra('es','hacer una cotización','los frenos 85 mil','no, eso es todo','los frenos salen en 95 mil con repuestos','Pedro Mena','listo');
 assert.deepEqual(lineas(frenos),[[1,95000]]);
 const agua=await cobra('en','make a quote','install solar water heater eight hundred fifty dollars','no, that is all','Ana Parker','done');
 assert.deepEqual(lineas(agua),[[1,850]]);
 const chapia=await cobra('es','hacer una cotización','chapia de un lote cobro doscientos cincuenta colones el metro y botar la basura son tres viajes a veinte mil','no, eso es todo','Luis Mora','listo');
 assert.deepEqual(lineas(chapia).at(-1),[3,20000]);assert.equal(chapia.items[0].unit_price,250);
});

test('«proforma» and «estimate» are the request, never what is searched for',async()=>{
 for(const [l,t] of [['es','ocupo una proforma'],['en','I need an estimate']]){
  const r=await ruta.pedir({action:'propose',text:t,locale:l,platform:'web',context:{surface:'asistente',contexto:'publico',path:'/asistente'},history:[]}),j=await r.json();
  assert.doesNotMatch(j.replies.map(x=>x.text).join(' '),/proforma|estimate/i,t);
 }
});
