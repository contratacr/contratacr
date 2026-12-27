// node --test scripts/asistente/ronda_68.test.mjs
// Round 68: the model reads the lines of a sum and the code adds them up. The readings are invented: what is tested is what the code accepts and works out.
import test from 'node:test';
import assert from 'node:assert/strict';
Object.assign(process.env,{NEXT_PUBLIC_DIR_ENABLED:'true',DIR_ENABLED:'true',PRO_ENABLED:'true',ASISTENTE_COTIZACIONES:'on',ASISTENTE_FLUJOS:''});
const {rutaLocal}=await import('./_ruta-local.mjs');
let lectura=null,preguntas=0;
const ruta=await rutaLocal({guiada:true,ia:async(_,i)=>{if(!/Diga qué es cada número/.test(i.messages[0].content))throw Error('otra');preguntas++;return {response:JSON.stringify(lectura)};}});
const log=console.log;console.log=(...a)=>/^\[(?:asistente|ai-assistant)\]/.test(String(a[0]))?undefined:log(...a);
const {charla}=await import('./_varios-turnos.mjs');
const {comprobarLectura,hacerCuenta,valeLeerla}=await import('../../src/lib/asistente/cuenta-leida.ts');
const L=x=>({clase:'suma',pide:'total',...x});
const D=['son 12 metros a 8500 el metro','la mano de obra son 60 mil','les prometí 10 % menos y le sumo el IVA','cuánto queda'];
const R=[{que:'metros',veces:[12],precio:8500},{que:'mano de obra',veces:[1],precio:60000}];
const cuenta=(x,d=D,l='es')=>{const k=comprobarLectura(L(x),d);return k&&!('falta' in k)?hacerCuenta(k,l):k;};

test('discount first and then the tax, with every step in sight',()=>{
 // 12 × 8500 + 60000 = 162000; − 10 % = 145800; + 13 % = 164754.
 const t=cuenta({renglones:R,descuento_pct:10,iva:'sumar'});assert.match(t,/12 × ₡8\.500 \+ ₡60\.000 = ₡162\.000/);assert.match(t,/₡145\.800/);assert.match(t,/₡164\.754\.$/);
});
test('a number nobody said, or one left out, and there is no total',()=>{
 assert.equal(cuenta({renglones:[R[0],{que:'transporte',veces:[1],precio:15000}],descuento_pct:10,iva:'sumar'}),null);
 assert.equal(cuenta({renglones:[R[0]],descuento_pct:10,iva:'sumar'}),null);
 assert.equal(cuenta({renglones:R,iva:'sumar'}),null);
 assert.match(cuenta({renglones:[{que:'clases',veces:[9],precio:11000,rebaja:12}]},['9 clases a 11000 cada una','12 de descuento','cuánto es']),/9 × ₡11\.000 × 88 % = ₡87\.120/);
 assert.equal(cuenta({renglones:[{que:'pintura',veces:[1],precio:50000}],iva:'sumar'},['pintura 50 mil','cuánto es el total']),null);
});
test('a count that was corrected, or that is not multiplied, is told',()=>{
 const d=['4 puertas a 35 mil cada una','no, eran 6','cuánto es'],r=[{que:'puertas',veces:[6],precio:35000}];
 assert.match(cuenta({renglones:r},d),/6 × ₡35\.000 = ₡210\.000\.\nNo multipliqué por 4/);
 // One price for the three hours.
 assert.equal(cuenta({renglones:[{que:'horas',veces:[3],precio:9000}]},['3 horas que fueron 9000','cuánto es']),null);
});
test('a percentage off one line only, a tax that is not told as left out, and one amount more of an open sum',()=>{
 // 120000 − 10 % = 108000; + 48500 = 156500; + 13 % = 176845.
 const t=cuenta({renglones:[{que:'mano de obra',precio:120000,rebaja_pct:10},{que:'materiales',precio:48500}],iva:'sumar'},['materiales 48500','la mano de obra 120mil','a la mano de obra 10% de descuento','le pone el 13 de iva, cuánto es']);assert.match(t,/₡120\.000 × 90 % \+ ₡48\.500 = ₡156\.500/);assert.match(t,/₡176\.845\.$/);
 assert.equal(valeLeerla(['tela 8 metros a 3200','pongo 3000 de hilo'],true),true);assert.equal(valeLeerla(['tela 8 metros a 3200','pongo 3000 de hilo']),false);
 // «Sin IVA» is never added, and a sum between three says so.
 const u=[{que:'a',precio:50000}];assert.equal(cuenta({renglones:u,iva:'sumar'},['son 50000 sin iva','cuánto queda']),null);assert.equal(cuenta({renglones:u,pagado:10000},['entre tres pagamos 50000','mi primo ya puso 10000','cuánto le falta']),null);
});
test('what is left, the change and each one',()=>{
 assert.match(cuenta({renglones:[{que:'a',veces:[1],precio:90000}],pagado:40000,pide:'saldo'},['el trabajo son 90 mil','ya me dio 40 mil','cuánto falta']),/quedan ₡50\.000/);
 assert.match(cuenta({renglones:[{que:'a',veces:[3],precio:2500}],entrega:[[1,10000]],pide:'vuelto'},['3 queques a 2500','me paga con un billete de 10 mil','cuánto es el vuelto']),/− ₡7\.500 = ₡2\.500\./);
 assert.match(cuenta({renglones:[{que:'a',veces:[1],precio:120}],personas:4,pide:'cada_uno',dolares:true},['the bus is $120','we are 4','how much each'],'en'),/÷ 4 = \$30/);
 assert.equal(cuenta({renglones:[{que:'a',veces:[1],precio:20000}],pagado:40000},['son 20 mil','ya dio 40 mil','cuánto queda']),null);
});
test('it is only asked when they want a figure of their own numbers',()=>{
 assert.equal(valeLeerla(D),true);assert.equal(valeLeerla(['busco pintor en Heredia','cuánto cobran']),false);assert.equal(valeLeerla(['son 12 metros a 8500','le escribo mañana']),false);
});
test('in the route: the reading, what is missing, and the rules when it is not sure',async()=>{
 const t=['quiero cobrar un trabajo','son 12 metros a 8500 el metro','la mano de obra son 60 mil','cuánto es el total'];
 lectura=L({renglones:R});assert.match((await charla(ruta,t)).at(-1).texto,/12 × ₡8\.500 \+ ₡60\.000 = ₡162\.000/);assert.ok(preguntas>0);
 lectura=L({falta:'el precio del transporte'});assert.match((await charla(ruta,t)).at(-1).texto,/me falta un dato: el precio del transporte/);
 lectura=L({renglones:[{que:'x',veces:[1],precio:999}]});/* Round 69: with a number nobody said there is no figure to agree with, and it is asked. */assert.match((await charla(ruta,t)).at(-1).texto,/No quiero darle un total sin estar seguro/);
 preguntas=0;process.env.ASISTENTE_CUENTA_LEIDA='off';await charla(ruta,t);assert.equal(preguntas,0);
});
