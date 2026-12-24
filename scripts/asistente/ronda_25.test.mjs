// node --test scripts/asistente/ronda_25.test.mjs — the money of a quote: deposits, validity, free units, discounts and the client said late. No model.
import test from 'node:test';
import assert from 'node:assert/strict';
process.env.NEXT_PUBLIC_DIR_ENABLED='true';
const {rutaSinModelo,documentoLocal}=await import('./_charla-local.mjs');
const ruta=await rutaSinModelo();
const {condicionesDe}=await import('../../src/lib/asistente/flujos/documentos/condiciones.ts');
const log=console.log;console.log=(...a)=>/^\[(?:asistente|ai-assistant)\]/.test(String(a[0]))?undefined:log(...a);
const hoy='2026-12-24';
const cobra=async(l,...t)=>{const {guardado,salida}=await documentoLocal(ruta,t,l);assert.ok(guardado,salida.join('\n---\n'));return guardado;};
const lineas=q=>q.items.map(i=>[i.quantity,i.unit_price]);

test('a condition is read whole, and what is not one stays',()=>{
 const c=condicionesDe('me dan treinta por ciento para apartar la fecha y vale ocho días',hoy);
 assert.deepEqual([c.adelanto.tipo,c.adelanto.n,c.dias,c.resto],['parte',30,8,'']);
 assert.equal(condicionesDe('adelanto de cien mil colones para pedirlas',hoy).adelanto.n,100000);
 assert.equal(condicionesDe('valid until January fifteenth',hoy).dias,22);
 assert.deepEqual(condicionesDe('anticipo de la mitad de los materiales',hoy).notas,['Anticipo de la mitad de los materiales.']);
 for(const t of ['materia prima 50 mil','replace 2 down pipes 30 thousand','¿pide adelanto?','una ventana vale ocho mil','garantía de 3 meses. Nota: el cliente pone los materiales'])assert.equal(condicionesDe(t,hoy),null,t);
});

test('what was said late keeps the money right',async()=>{
 const en=await cobra('en','create a quote','paint exterior walls $900','sorry make that $950','nothing else, the client is Rachel Kim','40% to start rest when finished, quote good for 30 days','done');
 assert.deepEqual(lineas(en),[[1,950]]);assert.match(en.notes,/\$380/);assert.equal(en.validDays,30);
 const dos=await cobra('en','i need to make a quote','deep cleaning 3 bedroom house $150','yes add another','window cleaning 12 windows at 5 dollars each','client is Mark Jensen','done','done');
 assert.deepEqual(lineas(dos),[[1,150],[12,5]]);
});

test('no amount and no quantity is dropped, and a gift is not ignored',async()=>{
 const q=await cobra('es','hacer una cotización','cambio de llantas delanteras dos a 42 mil cada una mas alineado 12000','para Randall Mora','listo','listo');
 assert.deepEqual(lineas(q),[[2,42000],[1,12000]]);
 const en=await cobra('en','make a quote','10 private spanish lessons at 12000 each first one is free','student is Karen Liu','done','done');
 assert.deepEqual(lineas(en),[[9,12000],[1,0]]);
});

test('a deposit and a validity are never a price, a client or a pending change',async()=>{
 const q=await cobra('es','hacer una cotización','son 4 llantas a 55 mil cada una','adelanto de cien mil colones para pedirlas','vigencia un mes','no','Raúl Pérez','listo');
 assert.deepEqual(lineas(q),[[4,55000]]);assert.equal(q.clientName,'Raúl Pérez');assert.equal(q.validDays,30);assert.match(q.notes,/100\.000/);
});

test('the share paid ahead follows the total',async()=>{
 const q=await cobra('es','hacer una cotización','mueble de cocina 450 mil','adelanto del 40 por ciento','cambie el mueble a 500 mil','para Carlos Ruiz','listo');
 assert.equal(q.clientName,'Carlos Ruiz');assert.match(q.notes,/40 % \(₡200\.000\)/);assert.doesNotMatch(q.notes,/180\.000/);
});

test('a unit given away among the works leaves the total they said',async()=>{
 const q=await cobra('es','hacer una cotización','es para doña Marta son cuatro aires que les voy a dar mantenimiento a veinticinco mil cada uno y el cuarto se lo regalo y aparte una recarga de gas de treinta mil','me adelanta la mitad','listo');
 assert.deepEqual(lineas(q),[[3,25000],[1,0],[1,30000]]);assert.match(q.notes,/52\.500/);
 const en=await cobra('en','make a quote','five windows cleaned at 4 thousand each plus gutters 15 thousand and one window is on me','for Amy Cole','done','done');
 assert.deepEqual(lineas(en),[[4,4000],[1,0],[1,15000]]);
});

test('a discount on a work that is not named as one line is asked, never a line',async()=>{
 const {guardado,salida}=await documentoLocal(ruta,['hacer una cotización','son tres sillones a 45 mil cada uno más la tela 60 mil y hágale un diez por ciento de descuento solo a la mano de obra','adelanto de cincuenta mil','vigencia un mes','listo'],'es');
 assert.equal(guardado,null);assert.match(salida.at(-1),/No apliqué este cambio/);assert.doesNotMatch(salida.join('\n'),/245\.000/);
});

test('an amount with a yes changes no price',async()=>{
 const q=await cobra('es','hacer una cotización','mantenimiento de piscina 40 mil','para Gloria Mesén','300 mil sí','listo','listo');
 assert.deepEqual(lineas(q),[[1,40000]]);assert.equal(q.clientName,'Gloria Mesén');
});
