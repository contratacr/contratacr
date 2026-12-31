// Run: node --test scripts/asistente/ronda143.test.mjs
// Round 143: the unsold ones still cost, a payment shared by days worked, «twice not three times» is a change.
import test from 'node:test';
import assert from 'node:assert/strict';
const {cargar}=await import('./_carga.mjs'),raiz=new URL('../../',import.meta.url);
const {sinVender,porLoTrabajado,esCambio,vecesPorSemana}=await cargar(raiz,{})('lib/asistente/sin-inventar.ts');

const VENTA=['vendo empanadas, me cuesta hacer cada una 320 y las vendo a 750. si vendo 90 cuanto me gano'];
test('unsold: they were paid for and bring nothing in',()=>{
 assert.match(sinVender('y si me sobran 12 que no vendi',VENTA,'es'),/Gana ₡29\.700\./);
 assert.match(sinVender('y si no vendo 60?',VENTA,'es'),/Pierde ₡6\.300\./);
 assert.match(sinVender('what if 12 are unsold',['each cupcake costs me 1 dollar to make and I sell them for $3, if I sell 50 how much do I make'],'en')??'',/./);
});
test('unsold: not when they are sold later, at another price, or the figures are not all said',()=>{
 for(const x of ['y si me sobran 12 y las vendo a 500','me sobran 12 que no vendi, las regalo','me sobran 12 huevos','y si me sobran 100 que no vendi'])assert.equal(sinVender(x,VENTA,'es'),null,x);
 assert.equal(sinVender('y si me sobran 12 que no vendi',['vendo empanadas a 750, si vendo 90 cuanto es'],'es'),null);
 assert.equal(sinVender('y si me sobran 12 que no vendi',[],'es'),null);
});
test('by days worked: each share, and they add up to what was paid',()=>{
 const r=porLoTrabajado('hicimos un brete entre 3 por 180000, Josue trabajo 5 dias, Andres 3 y yo 4. como lo repartimos justo','es');
 assert.match(r,/Josue: 5 días = ₡75\.000\nAndres: 3 días = ₡45\.000\nUsted: 4 días = ₡60\.000$/);
 const u=porLoTrabajado('we got $1000 for a job, Mike worked 3 days, Ana 3 days and I 1. how do we split it fairly','en');
 assert.match(u,/Mike: 3 days = \$428\.5\d\nAna: 3 days = \$428\.5\d\nYou: 1 days? = \$142\.8\d/);
 assert.equal([...u.matchAll(/= \$([\d.]+)/g)].slice(-3).reduce((a,m)=>a+Math.round(Number(m[1])*100),0),100000);
});
test('by days worked: not with a daily rate, expenses, a head count that does not match, or no unit',()=>{
 for(const x of ['Josue trabajo 5 dias y yo 4, a 15000 por dia, como repartimos 135000','repartimos 180000 menos los materiales, Josue trabajo 5 dias y yo 4','somos 3, repartimos 180000, Josue trabajo 5 dias y yo 4','repartimos 180000, Josue 5 y yo 4','Josue trabajo 5 dias y Andres 3, cuanto es'])assert.equal(porLoTrabajado(x,'es'),null,x);
});
test('a count said in words is a change only when it is one',()=>{
 assert.equal(esCambio('actually she comes twice not three times'),true);
 assert.equal(esCambio('en realidad viene dos veces, no tres'),true);
 assert.equal(esCambio('she comes twice a week, how much is it'),false);
 assert.equal(esCambio('viene dos veces por semana'),false);
});
test('times a week corrected: the four weeks are worked out again',()=>{
 const x=['my cleaner comes 3x a week 4 hrs each, 2500 colones an hour. how much for 4 weeks'];
 assert.match(vecesPorSemana('actually she comes twice not three times',x,'en'),/For 4 weeks: ₡80,000\./);
 assert.match(vecesPorSemana('en realidad viene dos veces, no tres veces',['viene 3 veces por semana 4 horas, a 2500 la hora. cuanto es por 4 semanas'],'es'),/En 4 semanas: ₡80\.000\./);
 for(const y of ['actually twice not four times','she comes twice a week','twice not three times, 5 hours'])assert.equal(vecesPorSemana(y,x,'en'),null,y);
 assert.equal(vecesPorSemana('twice not three times',['she comes 3x a week, how much'],'en'),null);
});
test('nothing that was said is left out: with a figure or a word they do not use, they keep quiet',()=>{
 for(const x of ['repartimos 180000, Josue trabajo 5 dias y yo 4 y medio','repartimos 180000, Josue trabajo 5 dias y yo 4, pero Josue cobra el doble','repartimos 180000, Josue trabajo 5 dias y yo 4, Josue lleva mas porque es el maestro','repartimos 180000, Josue trabajo 5 dias y yo 4, el puso las herramientas'])assert.equal(porLoTrabajado(x,'es'),null,x);
 const a='my cleaner comes 3x a week 4 hrs each, 2500 colones an hour';
 for(const e of [' plus 3000 bus fare each visit',' plus 5000 for supplies',' plus bus fare each visit',', first visit is 1 hr longer'])assert.equal(vecesPorSemana('twice not three times',[a+e+'. how much for 4 weeks'],'en'),null,e);
 for(const e of [', y gasto 5000 en gas',', y gasto mil en gas',', con 10 de regalo',', o 3 por 2000',', la docena sale aparte'])assert.equal(sinVender('me sobran 12 que no vendi',[VENTA[0]+e],'es'),null,e);
});
