// Round 111: balances that were added up, a name written as a blank, resumes that did not close, and stubs of removed blanks. No model is called.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cargar} from './_carga.mjs';
const carga=cargar(new URL('../../',import.meta.url));
const {saldoDeLaCharla}=await carga('lib/asistente/del-hilo.ts'),{pideElPapel}=await carga('lib/asistente/sin-cupo.ts');
const {sinCorchetesEnSuNombre,sinPuestoNoDicho}=await carga('lib/asistente/modelo-primero.ts'),{sinHuecosDeMas}=await carga('lib/asistente/papel-final.ts');

test('what was handed over is taken off the price, never added to it',()=>{
 const antes=['I charged Mr. Baker 240 dollars for the deck, he paid 100 upfront'];
 assert.match(saldoDeLaCharla('so how much now',[...antes,'he just sent me 60 more'],'en'),/\$240 − \$100 − \$60 = \$80/);
 assert.match(saldoDeLaCharla('y ahora?',['el portón quedó en 180 mil y me dieron 70 mil al inicio','hoy me dio otros 50 mil'],'es'),/₡60\.000/);
});
test('the price and the deposit, then what was given of the deposit',()=>{
 const t='la pintada son 325 mil y el adelanto es de 200 mil';
 assert.match(saldoDeLaCharla(t,[],'es'),/₡125\.000/);assert.doesNotMatch(saldoDeLaCharla(t,[],'es'),/525/);
 const r=saldoDeLaCharla('me dio 120 mil nada más, cuánto falta del adelanto',[t],'es');assert.match(r,/₡80\.000/);assert.match(r,/₡205\.000/);
 assert.match(saldoDeLaCharla('the deposit was 300 dollars and she only gave me 180, how much is missing',[],'en'),/\$120/);
});
test('anything less clear is left to the others',()=>{
 assert.equal(saldoDeLaCharla('so with the 100 he paid, what is left?',['I charged 240 dollars, he paid 100 upfront'],'en'),null);
 assert.equal(saldoDeLaCharla('cuánto falta',['3 llavines a 9 mil cada uno','me adelantó 15 mil'],'es'),null);
 assert.equal(saldoDeLaCharla('haga una cotización, el total es 300 mil, adelanto 100 mil',[],'es'),null);
 assert.equal(saldoDeLaCharla('son 3 tanques',['cotización de 2 tanques a 35 mil'],'es'),null);
});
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
