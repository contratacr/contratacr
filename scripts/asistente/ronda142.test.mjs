// Round 142: the open items of the 140. No model is asked here.
import test from 'node:test';
import assert from 'node:assert/strict';
Object.assign(process.env,{NEXT_PUBLIC_DIR_ENABLED:'true',DIR_ENABLED:'true',PRO_ENABLED:'true',ASISTENTE_COTIZACIONES:'on',ASISTENTE_FLUJOS:'',ASISTENTE_PRIMERO_POR_MINUTO:'60'});
process.env.ASISTENTE_ORDEN='1';
const {cargar}=await import('./_carga.mjs'),raiz=new URL('../../',import.meta.url),c=f=>cargar(raiz,{})(`lib/asistente/${f}`);
const {enColones,conJerga}=await c('jerga.ts'),{servicioEIva}=await c('sin-inventar.ts'),{cuentaSimple}=await c('cuenta-simple.ts');

test('«1 melon 260 mil» is one amount',()=>{
 for(const [dice,queda] of [['ganamos 1 melon 260 mil y uno puso la mitad','ganamos ₡1260000 y uno puso la mitad'],['un melón 500 mil','₡1500000'],['2 melones 300mil','₡2300000'],['2 melones y medio','₡2500000'],['vendi un melon 2 mil','vendi un melon 2 mil'],['compre 1 melon y 2 mil de clavos','compre 1 melon y 2 mil de clavos']])assert.equal(enColones(dice),queda,dice);
 assert.match(conJerga('ganamos 1 melon 260 mil',[]),/1260000/);
});
test('the 10 % service and the VAT of a restaurant bill go both on what was eaten',()=>{
 const es=servicioEIva('vamos 4 a comer, la cuenta es 36800 sin el 10 de servicio ni iva, cuanto paga cada uno con todo','es');
 assert.match(es,/₡45\.264 en total/);assert.match(es,/Entre 4: ₡11\.316 cada uno/);
 assert.match(servicioEIva('the dinner bill is $100 plus 10% service and 13% tax, we are 2, how much each','en'),/\$123 in total[\s\S]*\$61\.5/);
 for(const t of ['un servicio de 36800 mas iva','la cuenta es 36800 con el 10 de servicio e iva incluidos, entre 4','la cuenta es 36800 mas 10 de servicio y el iva va sobre el servicio','cobro 36800 de mano de obra mas 10 % de servicio y iva, cuanto es la cuenta','la cuenta es 36800 mas 10 de servicio, cuanto es','la cuenta es 36800 mas 10 de servicio e iva y 5000 de propina','la cuenta es 36800 mas 10 de servicio e iva, cuanto cada uno'])assert.equal(servicioEIva(t,'es'),null,t);
});
test('«el IVA de un trabajo de 180 000» needs no model',()=>{
 assert.match(cuentaSimple('Cuánto es el IVA de un trabajo de 180 000 colones?','es').texto,/₡23\.400[\s\S]*₡203\.400/);
});
