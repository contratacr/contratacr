// Back goes up ONE step: the path of a form by steps (lib/camino-de-pasos.ts) and where the shared windows keep no history
// entry of their own (lib/espacio-pro.ts).
import test from 'node:test';
import assert from 'node:assert/strict';
import {caminoHacia,pasoAnterior,caminoAlVolver} from '../../src/lib/camino-de-pasos.ts';
import {esEspacioPro} from '../../src/lib/espacio-pro.ts';

test('«Siguiente» adds a step and the form\'s «Atrás» cuts the path there',()=>{
 let camino=[1];
 for(const paso of [2,3,4])camino=caminoHacia(camino,paso);
 assert.deepEqual(camino,[1,2,3,4]);
 assert.equal(pasoAnterior(camino),3);
 assert.deepEqual(caminoHacia(camino,3),[1,2,3]);
 // «Editar» from the review to an earlier step: back from it is the step before, like the form's own button.
 assert.deepEqual(caminoHacia([1,2,3,4,5,6,7],3),[1,2,3]);
});

test('a form that opens on its review leaves with one back',()=>{
 const camino=[7];
 assert.equal(pasoAnterior(camino),null);
 // «Editar» from there goes on top: back returns to the review, and one more leaves.
 const editando=caminoHacia(camino,3);
 assert.deepEqual(editando,[7,3]);
 assert.equal(pasoAnterior(editando),7);
 assert.deepEqual(caminoHacia(caminoHacia(editando,4),7),[7]);
});

test('the same path is never modified in place',()=>{
 const camino=Object.freeze([1,2]);
 assert.deepEqual(caminoHacia(camino,3),[1,2,3]);
 assert.deepEqual(caminoHacia(camino,1),[1]);
 assert.deepEqual(camino,[1,2]);
});

test('the history moving one step back is not mistaken for an earlier visit of the same step',()=>{
 // Step 2 opened with «Editar» on top of the review (4), then a jump to 3: back lands on that second visit of 2.
 assert.deepEqual(caminoAlVolver([1,2,3,4,2,3],2),[1,2,3,4,2]);
 assert.deepEqual(caminoAlVolver([1,2,3,4,2],4),[1,2,3,4]);
 // «adelante» onto a step that is not in the path puts it on top.
 assert.deepEqual(caminoAlVolver([1,2],3),[1,2,3]);
 // Any other move follows the path.
 assert.deepEqual(caminoAlVolver([1,2,3,4],2),[1,2]);
});

test('the Pro space keeps its own history model',()=>{
 for(const ruta of ['/dashboard/pro','/en/dashboard/pro','/dashboard/pro/trabajo/abc/archivos','/es/pro-preview','/pro-preview/admin','/dashboard/mi-proyecto/abc','/en/dashboard/cotizaciones','/dashboard/negocio/menu'])assert.equal(esEspacioPro(ruta,''),true,ruta);
 for(const busqueda of ['?tab=pro_agenda','?x=1&tab=pro_estimates','?tab=pro','?tab=appointments'])assert.equal(esEspacioPro('/dashboard/profesional',busqueda),true,busqueda);
 for(const [ruta,busqueda] of [['/dashboard/profesional',''],['/dashboard/profesional','?tab=services'],['/dashboard/profesional','?tab=profile'],['/dashboard/profesional/',''],['/en/dashboard/profesional','?tab=jobs'],['/dashboard',''],['/dashboard/',''],['/promociones',''],['/contratacr-pro',''],['/en/empleos','?tab=jobs']])assert.equal(esEspacioPro(ruta,busqueda),false,ruta+busqueda);
});
