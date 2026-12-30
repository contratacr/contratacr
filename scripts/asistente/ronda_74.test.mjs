// node --test scripts/asistente/ronda_74.test.mjs
// Round 74: what came in less what went out, a split that is not equal, hours of several days, a message for somebody named before, whether to pay for a job
// that went wrong, and which of two is cheaper. Readings are invented.
import test from 'node:test';
import assert from 'node:assert/strict';
import {PLATA} from './_plata.mjs';
Object.assign(process.env,{NEXT_PUBLIC_DIR_ENABLED:'true',DIR_ENABLED:'true',PRO_ENABLED:'true',ASISTENTE_COTIZACIONES:'on',ASISTENTE_FLUJOS:''});
const {rutaLocal}=await import('./_ruta-local.mjs');
let consulta=null,cuenta=null,escrito=null,pedidas=[];
const da=x=>{if(x)return {response:JSON.stringify(x)};throw Error('sin modelo');};
const ruta=await rutaLocal({guiada:true,ia:async(_,i)=>{const s=i.messages[0].content;
 if(/"quiere"/.test(s)&&/"completo"/.test(s)){pedidas.push('consulta');return da(consulta);}
 if(/datos de una cuenta/.test(s)){pedidas.push('cuenta');return da(cuenta);}
 if(/qué ESCRITO o DOCUMENTO/.test(s)){pedidas.push('escrito');return da(escrito);}
 throw Error('sin modelo');}});
const log=console.log;console.log=(...a)=>/^\[(?:asistente|ai-assistant)\]/.test(String(a[0]))?undefined:log(...a);
const {charla}=await import('./_varios-turnos.mjs');
const {jsonDe}=await import('../../src/lib/asistente/json-del-modelo.ts');
const {valeLeerEscrito}=await import('../../src/lib/asistente/otra-carta.ts');
const {sinPoner}=await import('../../src/lib/asistente/lo-ultimo.ts');
const ultimo=async(t,l)=>{consulta??=null;return (await charla(ruta,t,l)).at(-1).texto;};



test('with the reading lost, the two are asked about and the rules do not add them up',async()=>{
 cuenta=null;for(const t of [['vendi 14 almuerzos a 3200','gaste 21 mil en el diario'],['vendi 14 almuerzos a 3200','gaste 21 mil en el diario','cuanto me gane']]){const x=await ultimo(t);assert.doesNotMatch(x,/65\.800/);assert.match(x,PLATA);}
});
test('a bracket the model left open is closed, and a sum goes straight to the sum',async()=>{
 assert.deepEqual(jsonDe('{"a":[{"b":1}],"c":[{"d":2]} x}'),{a:[{b:1}],c:[{d:2}]});
});
test('«we are 4» is not four dollars, also with no model',async()=>{assert.doesNotMatch(await ultimo(['hotel is 80 dollars a night, 3 nights, we are 4'],'en'),/\$244|\+ \$4/);});
test('a message for who was named before',async()=>{
 const t=['my cleaner broke a vase, it wasnt expensive','what do i text her'];
 for(const x of [t,['la señora que cuida a mi mama llega tarde','quiero decirselo pero que no se me vaya'],['mi vecino tira el zacate a mi patio','como se lo digo'],['my tutor wants more money','i want to say no but keep her']])assert.equal(valeLeerEscrito(x,false),true,x[1]);
 assert.equal(valeLeerEscrito(['quiero decirselo'],false),false,'nothing was told before');assert.equal(valeLeerEscrito(['ocupo un pintor','cuanto cobra'],false),false);
 escrito={tipo:'otro',nombre:'message',idioma:'en',texto:['Hello. You broke a vase, it was not expensive.'],falta:[]};assert.match(await ultimo(t,'en'),/You broke a vase/);escrito=null;
 assert.deepEqual(sinPoner('Buenos días. Está llegando tarde todos los días.','quiero decirselo'),[]);
});
test('paying for a job that went wrong, and which of two is cheaper: no list and no price of something else',async()=>{
 consulta={quiere:'pagarle'};assert.match(await ultimo(['me dejaron la pared llena de burbujas','le pago igual?']),/^Antes de pagar lo que falta/);
 consulta={quiere:'precio',completo:'¿cuál es más barata, zinc o teja?',oficio:'construcción'};const x=await ultimo(['es mejor lamina de zinc o teja para una casa en la costa','cual sale mas barata']);assert.match(x,/verificado de cada opción/);assert.doesNotMatch(x,/₡|\$/);
 consulta={quiere:'contratar'};assert.match(await ultimo(['ocupo un fontanero en Grecia','y si no puede arreglarlo me cobra igual?']),/^Eso lo decide cada quien/);consulta=null;
});
