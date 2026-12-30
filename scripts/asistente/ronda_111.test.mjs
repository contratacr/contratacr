// Round 111: balances that were added up, a name written as a blank, resumes that did not close, and stubs of removed blanks. No model is called.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cargar} from './_carga.mjs';
const carga=cargar(new URL('../../',import.meta.url));
const {pideElPapel}=await carga('lib/asistente/sin-cupo.ts');
const {sinCorchetesEnSuNombre,sinPuestoNoDicho}=await carga('lib/asistente/modelo-primero.ts'),{sinHuecosDeMas}=await carga('lib/asistente/papel-final.ts');

test('the name they gave is not a blank, and a job they did not say they want is not written',()=>{
 const suyo=['me llamo Yerlin Campos, soy de Siquirres','cuidé adultos mayores'];
 assert.equal(sinCorchetesEnSuNombre('[Yerlin Campos]\n[Su teléfono] · [Hotel]',suyo),'Yerlin Campos\n[Su teléfono] · [Hotel]');
 assert.equal(sinPuestoNoDicho('Cuidadora con dos años. Busco trabajo de cuidadora.',suyo).trim(),'Cuidadora con dos años.');
 assert.match(sinPuestoNoDicho('Busco trabajo de cuidadora.',['busco trabajo de cuidadora']),/Busco/);
 assert.match(sinPuestoNoDicho('Looking for a [position] job.',['resume please']),/position/);
});
test('other ways of saying it is done',()=>{
 for(const x of ['just make it already','suficiente, ya',"that's it, show me",'bueno, imprímalo así'])assert.ok(pideElPapel(x),x);
 for(const x of ['just make it blue','no es suficiente','imprima las fotos'])assert.ok(!pideElPapel(x),x);
});
test('a removed blank leaves no half sentence',()=>{
 const f=(t,d)=>sinHuecosDeMas(t,()=>true,false,d);
 assert.equal(f('Recomiendo a Steven, quien trabajó conmigo en pintura durante [tiempo].',['trabajó conmigo en pintura']),'Recomiendo a Steven, quien trabajó conmigo en pintura.');
 assert.doesNotMatch(f('Delivery truck driver, 6 years: Tasks: [what you did].',['I drove delivery trucks 6 years']),/Tasks/);
});
