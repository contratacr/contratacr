// Run: node --test scripts/asistente/cotizacion_con_ia.test.mjs
// Cotización con IA: lo que devuelve el modelo se revisa contra el mensaje; un precio que no se dijo nunca entra.
import './_json.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
const src=new URL('../../src/',import.meta.url).href;
registerHooks({resolve(spec,ctx,next){
 let url=null;
 if(spec.startsWith('@/'))url=src+spec.slice(2);
 else if(spec.startsWith('.')&&ctx.parentURL?.startsWith(src))url=new URL(spec,ctx.parentURL).href;
 if(!url)return next(spec,ctx);
 if(!/\.[a-z]+$/i.test(url)&&existsSync(fileURLToPath(url+'.ts')))return next(url+'.ts',ctx);
 return next(url,ctx);
}});
const {validarCotizacion,salioDelMensaje}=await import(src+'lib/quote-ai.ts');
const l=(descripcion,cantidad='1',precio='')=>({descripcion,cantidad,precio});
const fila=(description,quantity,unit_price)=>({description,quantity,unit_price});

test('el ejemplo del dueño: mano de obra y materiales, para María, en Escazú',()=>{
 const m='Cambiar 3 tomas y revisar el tablero en Escazú, mano de obra 45 mil, materiales 20 mil, para María';
 const r=validarCotizacion({cliente:'María',titulo:'Cambio de 3 tomas y revisión del tablero',lineas:[l('Mano de obra: cambiar 3 tomas y revisar el tablero','1','45 mil'),l('Materiales','1','20 mil')],notas:'Trabajo en Escazú.'},m);
 assert.equal(r.clientName,'María');assert.equal(r.title,'Cambio de 3 tomas y revisión del tablero');assert.equal(r.notes,'Trabajo en Escazú.');
 assert.deepEqual(r.rows,[fila('Mano de obra: cambiar 3 tomas y revisar el tablero','1','45000'),fila('Materiales','1','20000')]);
 assert.equal(r.taxMode,null);assert.deepEqual(r.sinUbicar,[]);
});
test('un precio inventado queda vacío; uno repetido solo se usa una vez',()=>{
 const m='Cambiar 3 tomas y revisar el tablero, materiales 20 mil';
 const r=validarCotizacion({lineas:[l('Cambiar 3 tomas','3','15 mil'),l('Revisar el tablero','1','20 mil'),l('Materiales','1','20 mil')]},m);
 assert.deepEqual(r.rows.map(x=>x.unit_price),['','20000','']);
 assert.deepEqual(r.rows[0],fila('Cambiar tomas','3',''));
});
test('«cada uno» multiplica; un total no se divide ni se multiplica',()=>{
 let r=validarCotizacion({lineas:[l('Pintar 3 cuartos','3','45 mil')]},'pintar 3 cuartos a 45 mil cada uno');
 assert.deepEqual(r.rows,[fila('Pintar cuartos','3','45000')]);
 r=validarCotizacion({lineas:[l('Pintar 3 cuartos','3','135 mil')]},'pintar 3 cuartos 135 mil');
 assert.deepEqual(r.rows,[fila('Pintar 3 cuartos','1','135000')]);
});
test('avisa el monto que no quedó en ninguna línea y no convierte dólares',()=>{
 let r=validarCotizacion({lineas:[l('Limpiar el tanque','1','30 mil')]},'limpiar el tanque 30 mil y transporte 10 mil');
 assert.deepEqual(r.sinUbicar,[10000]);
 r=validarCotizacion({lineas:[l('Install a fan','1','$150')]},'Install a fan for $150');
 assert.equal(r.rows[0].unit_price,'');assert.equal(r.dolares,true);assert.deepEqual(r.sinUbicar,[]);
});
test('descarta trabajos, cliente, título y notas que no están en el mensaje',()=>{
 const r=validarCotizacion({cliente:'Carlos Mora',titulo:'Remodelación completa del baño',lineas:[l('Revisar la fuga de la cocina','1','25 mil'),l('Instalar cámaras de seguridad','1','')],notas:'Garantía de 6 meses. Pago por adelantado.'},'revisar la fuga de la cocina 25 mil');
 assert.equal(r.clientName,'');assert.equal(r.title,'');assert.equal(r.notes,'');assert.equal(r.rows.length,1);
 assert.equal(validarCotizacion({lineas:[l('Instalar cámaras')]},'revisar la fuga'),null);
 assert.equal(validarCotizacion({otra:1},'revisar la fuga'),null);
 assert.equal(salioDelMensaje('Garantía de 6 meses','garantía de 3 meses'),false);
});
test('teléfono, IVA, validez e inglés',()=>{
 let r=validarCotizacion({cliente:'Ana Solís',lineas:[l('Pintar la fachada','1','₡350.000')]},'Para Ana Solís 8888-1234: pintar la fachada ₡350.000 más IVA, válida por 30 días');
 assert.equal(r.clientPhone,'88881234');assert.equal(r.rows[0].unit_price,'350000');assert.equal(r.taxMode,'mas_iva');assert.equal(r.validDays,30);assert.deepEqual(r.sinUbicar,[]);
 r=validarCotizacion({cliente:'John',lineas:[l('Replace 3 outlets','3','15 thousand')]},'Replace 3 outlets at 15 thousand each for John, plus tax');
 assert.deepEqual(r.rows,[fila('Replace outlets','3','15000')]);assert.equal(r.taxMode,'mas_iva');
});

test('en inglés, la cantidad en palabras multiplica igual que en cifras',()=>{
 const m='Quote for John Smith: paint two bedrooms, 60 thousand colones each, and supply the paint.';
 let r=validarCotizacion({cliente:'John Smith',lineas:[l('Paint two bedrooms','2','60 thousand'),l('Supply the paint')]},m);
 assert.deepEqual(r.rows,[fila('Paint bedrooms','2','60000'),fila('Supply the paint','1','')]);
 // Aunque el modelo diga 1, manda lo que dijo la persona.
 r=validarCotizacion({cliente:'John Smith',lineas:[l('Paint two bedrooms','1','60 thousand')]},m);
 assert.deepEqual(r.rows,[fila('Paint bedrooms','2','60000')]);
 assert.equal(validarCotizacion({lineas:[l('Revisar la instalación')]},'Revisar la instalación. Vale 15 días.').validDays,15);
 assert.equal(validarCotizacion({lineas:[l('Paint a room','1','sixty thousand')]},'Paint a room, sixty thousand colones').rows[0].unit_price,'60000');
});
