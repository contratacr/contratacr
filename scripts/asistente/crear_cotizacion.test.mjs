// Run: node --test scripts/asistente/crear_cotizacion.test.mjs
// Montos en colones, renglones de cotización e IVA (crear_cotizacion).
import './_json.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

// '@/…' → src/…; imports relativos sin extensión (los de src/lib/pro) → .ts. Puro: sin red ni base de datos.
const src=new URL('../../src/',import.meta.url).href;
registerHooks({resolve(spec,ctx,next){
 let url=null;
 if(spec.startsWith('@/'))url=src+spec.slice(2);
 else if(spec.startsWith('.')&&ctx.parentURL?.startsWith(src))url=new URL(spec,ctx.parentURL).href;
 if(!url)return next(spec,ctx);
 if(!/\.[a-z]+$/i.test(url))for(const ext of ['.ts','.tsx'])if(existsSync(fileURLToPath(url+ext)))return next(url+ext,ctx);
 return next(url,ctx);
}});
const c=await import(src+'lib/asistente/tools/negocio/_comun.ts');
const {quoteTotals}=await import(src+'lib/quotes.ts');

test('montos en colones como se escriben en Costa Rica',()=>{
 const cases={'45 mil':45000,'45mil':45000,'45 MIL':45000,'₡45.000':45000,'₡45000':45000,'45.000 colones':45000,'₡45 000':45000,'45000':45000,'45':45,'45k':45000,
  '₡1.250.000':1250000,'1,5 millones':1500000,'1.5 millones':1500000,'medio millón':500000,'un millón':1000000,'millón y medio':1500000,'2 millones':2000000,
  'cuarenta y cinco mil':45000,'cien mil':100000,'₡45.000,50':45000,'45,000':45000};
 for(const [text,value] of Object.entries(cases))assert.equal(c.parseMonto(text),value,text);
 for(const text of ['','ninguno','tres','abc'])assert.equal(c.parseMonto(text),null,text);
});
test('«3 cuartos» no es un monto; los montos del texto salen en orden',()=>{
 assert.deepEqual(c.montosEn('pintar 3 cuartos').map(m=>m.value),[]);
 assert.deepEqual(c.montosEn('3 cuartos a 45 mil y la puerta ₡20.000').map(m=>m.value),[45000,20000]);
});
test('renglones: «pintar 3 cuartos a Juan, 45 mil cada uno» = 3 × ₡45.000 (sin el nombre del cliente)',()=>{
 assert.deepEqual(c.parseRenglones('pintar 3 cuartos a Juan, 45 mil cada uno',{cliente:'Juan'}),[{description:'Pintar cuartos',quantity:3,unit_price:45000}]);
 assert.deepEqual(c.parseRenglones('tres cuartos a cuarenta y cinco mil cada uno'),[{description:'Cuartos',quantity:3,unit_price:45000}]);
 assert.deepEqual(c.parseRenglones('instalar 2 lámparas, ₡15.000 c/u'),[{description:'Instalar lámparas',quantity:2,unit_price:15000}]);
});
test('renglones: un total no se divide; varios trabajos = varios renglones',()=>{
 assert.deepEqual(c.parseRenglones('135 mil por los 3 cuartos'),[{description:'3 cuartos',quantity:1,unit_price:135000}]);
 assert.deepEqual(c.parseRenglones('pintar 3 cuartos 135 mil'),[{description:'Pintar 3 cuartos',quantity:1,unit_price:135000}]);
 assert.deepEqual(c.parseRenglones('pintar 3 cuartos a 45 mil c/u y reparar la puerta 20 mil'),[{description:'Pintar cuartos',quantity:3,unit_price:45000},{description:'Reparar la puerta',quantity:1,unit_price:20000}]);
 assert.deepEqual(c.parseRenglones('instalar 2 lámparas, ₡15.000 cada una; mano de obra 30 mil'),[{description:'Instalar lámparas',quantity:2,unit_price:15000},{description:'Mano de obra',quantity:1,unit_price:30000}]);
});
test('renglones: sin montos en el detalle usa el monto aparte; sin ningún monto no inventa',()=>{
 assert.deepEqual(c.parseRenglones('chorrear el piso del garaje',{montoTotal:c.parseMonto('₡350.000')}),[{description:'Chorrear el piso del garaje',quantity:1,unit_price:350000}]);
 assert.deepEqual(c.parseRenglones('pintar la casa'),[]);
});
test('IVA como el editor de cotizaciones: incluido por defecto; «más IVA» y «exento»',()=>{
 assert.equal(c.parseIva(''),'incluido');
 assert.equal(c.parseIva('más IVA'),'mas_iva');assert.equal(c.parseIva('','pintar 3 cuartos 45 mil + IVA'),'mas_iva');assert.equal(c.parseIva('iva aparte'),'mas_iva');
 assert.equal(c.parseIva('exento'),'exento');assert.equal(c.parseIva('sin IVA'),'exento');
 assert.equal(c.parseIva('mas_iva'),'mas_iva','el valor de la tarjeta vuelve igual');
 const items=c.parseRenglones('pintar 3 cuartos a Juan, 45 mil cada uno',{cliente:'Juan'});
 assert.deepEqual(quoteTotals(items,'mas_iva'),{subtotal:135000,tax_amount:17550,total:152550});
 assert.deepEqual(quoteTotals(items,'incluido'),{subtotal:135000,tax_amount:15531,total:135000});
 assert.equal(c.colones(152550).replace(/\s/g,' '),'₡152.550');
});
