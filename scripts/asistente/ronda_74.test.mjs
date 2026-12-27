// node --test scripts/asistente/ronda_74.test.mjs
// Round 74: what came in less what went out, a split that is not equal, hours of several days, a message for somebody named before, whether to pay for a job
// that went wrong, and which of two is cheaper. Readings are invented.
import test from 'node:test';
import assert from 'node:assert/strict';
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
const {comprobarLectura,hacerCuenta,jsonDe,numerosDeLaCuenta,valeLeerla}=await import('../../src/lib/asistente/cuenta-leida.ts');
const {comoSuma,entraYSale,gananciaOReparto}=await import('../../src/lib/asistente/ganancia-y-reparto.ts');
const {valeLeerEscrito}=await import('../../src/lib/asistente/otra-carta.ts');
const {sinPoner}=await import('../../src/lib/asistente/lo-ultimo.ts');
const ultimo=async(t,l)=>{consulta??=null;return (await charla(ruta,t,l)).at(-1).texto;};
const hace=(o,d,l='es')=>gananciaOReparto(o,d,numerosDeLaCuenta(d),l);
const suma=(o,d,l='es')=>{const k=comprobarLectura(comoSuma(o,d),d,false,l);return k&&!('falta' in k)?hacerCuenta(k,l):k;};

test('what came in and what went out are never added up',()=>{
 const d=['vendi 14 almuerzos a 3200','gaste 21 mil en el diario'],o={clase:'ganancia',entra:[{veces:[14],precio:3200}],sale:[{precio:21000}]};
 assert.equal(entraYSale(d),true);assert.match(hace(o,d).texto,/₡44\.800 − ₡21\.000 = ₡23\.800/);
 assert.match(hace({...o,sale:[{precio:51000}]},['vendi 14 almuerzos a 3200','gaste 51 mil en el diario']).texto,/₡6\.200 más de lo que entró/);
 assert.ok(hace({...o,sale:[{precio:20000}]},d).falta,'a figure nobody said');
 assert.ok(hace(o,[...d,'y 5 mil de gas']).falta,'an amount with no place');
 assert.match(suma({clase:'ganancia',entra:[{veces:[14],precio:3200}]},d.slice(0,1)),/₡44\.800/);
});
test('«la compré en 60», next to thousands, is said to be taken as thousands',()=>{
 const x=hace({clase:'ganancia',entra:[{precio:95000}],sale:[{precio:60000},{precio:12000}]},['vendi una bici en 95 mil','la compre en 60 y le puse 12 mil de llantas']).texto;
 assert.match(x,/₡23\.000/);assert.match(x,/Tomé 60 como 60 mil/);
});
test('how much to charge a client is what was spent and the work, added up',()=>{
 const d=['gaste 30 mil en materiales y cobro 50 mil la mano de obra','cuanto le cobro al cliente'],o={clase:'ganancia',entra:[{precio:50000}],sale:[{precio:30000}]};
 assert.match(suma(o,d),/₡80\.000/);
});
test('with the reading lost, the two are asked about and the rules do not add them up',async()=>{
 cuenta=null;for(const t of [['vendi 14 almuerzos a 3200','gaste 21 mil en el diario'],['vendi 14 almuerzos a 3200','gaste 21 mil en el diario','cuanto me gane']]){const x=await ultimo(t);assert.doesNotMatch(x,/65\.800/);assert.match(x,/me falta un dato/);}
});
test('nights that are not the same for all: each night between those who are there',()=>{
 const d=['somos 5 y alquilamos una casa a 60 mil la noche por 3 noches','dos llegan hasta la ultima noche'],o={clase:'reparto',precio:60000,personas:5,grupos:[{cuantas:3,noches:3},{cuantas:2,noches:1}]};
 const x=hace(o,d).texto;assert.match(x,/Los 3 que se quedan 3 noches ponen ₡52\.000/);assert.match(x,/Los 2 que se quedan 1 noche ponen ₡12\.000/);
 assert.ok(hace({...o,grupos:[{cuantas:2,noches:3},{cuantas:3,noches:1}]},d).falta,'read the other way round');
 assert.ok(hace({...o,grupos:[{cuantas:3,noches:3},{cuantas:1,noches:1}]},d).falta,'somebody is missing');
 assert.match(suma({...o,grupos:[{cuantas:5,noches:3}]},d.slice(0,1)),/₡36\.000/);
 const y=hace({clase:'reparto',precio:120,personas:3,grupos:[{cuantas:2,noches:4},{cuantas:1,noches:2}]},['airbnb is 120 dollars a night for 4 nights, 3 of us','my brother is only staying 2 nights'],'en').texto;assert.match(y,/pay \$200 each/);assert.match(y,/pays \$80/);
});
test('somebody puts a fixed amount and the rest is split between the others',()=>{
 const d=['split a 96 dollar dinner, 4 people','one of us only had a 6 dollar soda'],x=hace({clase:'reparto',precio:96,personas:4,fijos:[{cuantas:1,monto:6}]},d,'en').texto;
 assert.match(x,/\$90 ÷ 3 = \$30 each/);assert.ok(hace({clase:'reparto',precio:96,personas:4,fijos:[{cuantas:1,monto:8}]},d,'en').falta);
});
test('hours of two days are never multiplied by each other, and hours a day for some days are',()=>{
 const d=['the guy charges 12,000 colones an hour','he worked mon 3 hrs and tue 5 hrs','i already gave him 40,000'];
 assert.match(suma({clase:'suma',renglones:[{veces:[3,5],precio:12000}],pagado:40000,pide:'saldo'},d,'en'),/₡56,000 is left/);
 assert.match(suma({clase:'suma',renglones:[{veces:[3,5],precio:2000}],pide:'total'},['cobro 2000 la hora, 3 horas por dia, 5 dias']),/₡30\.000/);
 assert.match(suma({clase:'suma',renglones:[{veces:[2.5],precio:20000}],pagado:10000,pide:'saldo'},['cobra 20 mil el dia','vino martes, jueves y medio dia el viernes','le di 10 mil']),/₡40\.000/);
});
test('a bracket the model left open is closed, and a sum goes straight to the sum',async()=>{
 assert.deepEqual(jsonDe('{"a":[{"b":1}],"c":[{"d":2]} x}'),{a:[{b:1}],c:[{d:2}]});
 assert.equal(valeLeerla(['somos 5 y alquilamos una casa a 60 mil la noche por 3 noches']),true);assert.equal(valeLeerla(['somos 5 y busco un restaurante de 10 mil por persona']),false);
 pedidas=[];cuenta={clase:'suma',renglones:[{veces:[14],precio:3200}],pide:'total'};await ultimo(['vendi 14 almuerzos a 3200']);cuenta=null;assert.deepEqual(pedidas,['cuenta']);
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
