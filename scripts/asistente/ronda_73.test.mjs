// node --test scripts/asistente/ronda_73.test.mjs
// Round 73: a question is read once with the whole chat, so the second one keeps the thread; what was not checked is taken out; unequal shares, boxes by what
// each one covers, a trade nobody said was past, and an aguinaldo that was not paid. Readings are invented.
import test from 'node:test';
import assert from 'node:assert/strict';
Object.assign(process.env,{NEXT_PUBLIC_DIR_ENABLED:'true',DIR_ENABLED:'true',PRO_ENABLED:'true',ASISTENTE_COTIZACIONES:'on',ASISTENTE_FLUJOS:''});
const {rutaLocal}=await import('./_ruta-local.mjs');
let lee=null,pedidas=0;
const ruta=await rutaLocal({guiada:true,ia:async(_,i)=>{const t=i.messages.map(m=>m.content).join('\n');if(/"quiere"/.test(t)&&/"completo"/.test(t)){pedidas++;const r=lee?.(t.slice(t.lastIndexOf('ÚLTIMO MENSAJE: ')+16));if(r)return {response:JSON.stringify(r)};}throw Error('sin modelo');}});
const log=console.log;console.log=(...a)=>/^\[(?:asistente|ai-assistant)\]/.test(String(a[0]))?undefined:log(...a);
const {charla}=await import('./_varios-turnos.mjs');
const {comprobarConsulta,sePuedeDecir,soloApunta,valeConsulta}=await import('../../src/lib/asistente/consulta.ts');
const {cuantasUnidades}=await import('../../src/lib/asistente/cuantas-unidades.ts');
const {comprobarLectura,hacerCuenta}=await import('../../src/lib/asistente/cuenta-leida.ts');
const {sinPasadoInventado}=await import('../../src/lib/asistente/documento-leido.ts');
const {respuestaGeneral}=await import('../../src/lib/asistente/respuestas-generales.ts');
const ultimo=async(t,l)=>(await charla(ruta,t,l)).at(-1).texto;
const dice=(o)=>()=>({quiere:'saber',completo:'',de:'practico',oficio:'',respuesta:[],...o});

test('what would have to be checked is never said',()=>{
 for(const x of ['Se le da mantenimiento cada 6 meses.','Hágalo una vez al año.','La ley lo obliga a pagarle.','Vaya a la municipalidad.','Cuesta ₡20.000.','Déle una pastilla.','Abra el breaker y cambie el cable.','Mezcle cloro con vinagre.','Puedes limpiarlo con agua.','Le busco un técnico.'])assert.equal(sePuedeDecir(x,['se me dañó el aire'],'es'),false,x);
 for(const x of ['Depende del uso que le den.','Revise si el filtro está sucio.','Nunca mezcle cloro con vinagre.'])assert.equal(sePuedeDecir(x,['se me dañó el aire'],'es'),true,x);
 assert.equal(sePuedeDecir('Con 12 metros le alcanza.',['el cuarto mide 12 metros'],'es'),true);
});
test('with the sentence that answered taken out, what is left is not said as the answer',()=>{
 const d=['cada cuanto se le da mantenimiento al aire'];
 assert.equal(comprobarConsulta({quiere:'saber',de:'practico',respuesta:['Cada 6 meses.','Revise el filtro.']},d,'es').texto,'');
 assert.equal(comprobarConsulta({quiere:'saber',de:'practico',respuesta:['Depende del uso.','Cada 6 meses.']},d,'es').texto,'Depende del uso.');
 for(const de of ['salud','legal'])assert.equal(comprobarConsulta({quiere:'saber',de,respuesta:['Depende del uso.']},d,'es').texto,'');
 assert.equal(comprobarConsulta({quiere:'volar'},d,'es'),null);
 assert.equal(comprobarConsulta({quiere:'saber',completo:'¿cuánto cuesta por 3 horas?'},d,'es').completo,d[0]);
});
test('a message that only points at what was said, and what is not worth reading',()=>{
 for(const x of ['is that bad','que puede ser','y si sigue igual?'])assert.equal(soloApunta(x),true,x);
 for(const x of ['busco un pintor','cuánto cuesta un urólogo','en Heredia'])assert.equal(soloApunta(x),false,x);
 for(const x of ['sí','ok gracias','hola'])assert.equal(valeConsulta(x),false,x);
});
test('the second question keeps the thread, and says it is general guidance',async()=>{
 lee=dice({completo:'is it bad that the ac drips inside?',oficio:'técnico de aire acondicionado',respuesta:['It can mean that the drain is blocked.']});
 const x=await ultimo(['my ac drips water inside the house','is that bad'],'en');assert.match(x,/drain is blocked/);assert.match(x,/general guidance/);
 lee=dice({completo:'¿a qué edad es tarde para aprender a nadar?',respuesta:['No hay una edad tarde para aprender.']});
 const y=await ultimo(['quiero aprender a nadar','a que edad es tarde']);assert.match(y,/No hay una edad/);assert.doesNotMatch(y,/Anotado/);
 lee=null;
});
test('health and law are not guessed, and the second time it does not repeat itself',async()=>{
 lee=dice({de:'salud',oficio:'veterinario',respuesta:['Es alergia.']});
 const [a,b,c]=(await charla(ruta,['mi perro se rasca mucho','sera el shampoo?','cada cuanto se baña'])).map(x=>x.texto);
 for(const x of [a,b,c])assert.doesNotMatch(x,/alergia/);assert.notEqual(a,b);
 lee=dice({de:'legal',respuesta:['La ley dice que sí.']});assert.doesNotMatch(await ultimo(['do i need a permit to cut a tree','its on my own land'],'en'),/La ley/);
 lee=dice({quiere:'precio_cosa'});assert.match(await ultimo(['how do i know if a used fridge is ok before buying','whats a fair price'],'en'),/do not have a verified price/);lee=null;
});
test('what the rules know does not ask, and ASISTENTE_CONSULTA=off leaves it as before',async()=>{
 pedidas=0;lee=dice({respuesta:['Depende del uso.']});
 for(const x of ['ocupo un electricista en Heredia','cómo publico una solicitud','cuánto cobra un urólogo'])await ultimo([x]);assert.equal(pedidas,0);
 process.env.ASISTENTE_CONSULTA='off';try{assert.doesNotMatch(await ultimo(['se me pega el arroz en la olla nueva']),/Depende del uso/);assert.equal(pedidas,0);}finally{delete process.env.ASISTENTE_CONSULTA;lee=null;}
});
test('with no model there is always an answer',async()=>{
 lee=null;for(const t of [['se me pega el arroz en la olla nueva','por que sera'],['my ac drips water inside the house','is that bad']]){const x=await ultimo(t,t[0].startsWith('my')?'en':'es');assert.ok(x.length>20,x);}
});
test('unequal shares are worked out, and never guessed',()=>{
 const d=['entre 3 alquilamos un carro en 84 mil','uno lo usó la mitad de los días así que paga la mitad'],r=comprobarLectura({clase:'suma',renglones:[{que:'carro',precio:84000}],personas:3,partes:[1,1,.5],pide:'cada_uno'},d,false,'es');
 assert.deepEqual(r?.partes,[1,1,.5]);const x=hacerCuenta(r,'es');assert.match(JSON.stringify(x),/33\.600/);assert.match(JSON.stringify(x),/16\.800/);
 assert.ok(!comprobarLectura({clase:'suma',renglones:[{que:'carro',precio:84000}],personas:3,partes:[1,1,.5],pide:'cada_uno'},['entre 3 alquilamos un carro en 84 mil'],false,'es')?.partes);
});
test('how many boxes: rounded up, in plural, with numbers of the person only',()=>{
 const d=['una caja cubre 1,5 metros y el cuarto mide 13 metros','a 9 mil la caja'],x=cuantasUnidades({clase:'cantidad',necesita:[13],cubre:1.5,precio:9000,unidad:'caja'},d,'es');
 assert.match(x,/9 cajas/);assert.match(x,/₡81\.000/);assert.equal(cuantasUnidades({clase:'cantidad',necesita:[14],cubre:1.5},d,'es'),null);
 assert.match(cuantasUnidades({clase:'cantidad',necesita:[140,2],cubre:35,unidad:'galon'},['un galon rinde 35 metros y tengo 140','son 2 manos'],'es'),/8 galones/);
});
test('a trade is not put in the past unless they said so',()=>{
 assert.match(sinPasadoInventado(['I was a chef for 14 years.'],['chef, 14 yrs'])[0],/14 years of experience as a chef/);
 assert.equal(sinPasadoInventado(['I was a chef for 14 years.'],['i used to be a chef, 14 yrs'])[0],'I was a chef for 14 years.');
});
test('an aguinaldo that was not paid: what to do, by the date',()=>{
 const g=(t,hoy,abierto=true)=>respuestaGeneral(t,{antes:[],dichos:['x'],l:'es',hoy,era:(_,c)=>abierto&&c==='genAguinaldoCuenta'})?.clave;
 assert.equal(g('y no me han dado nada','2026-12-27'),'genAguinaldoTarde');assert.equal(g('y no me han dado nada','2026-12-10'),'genAguinaldoCuando');
 assert.notEqual(g('y no me han dado nada','2026-12-27',false),'genAguinaldoTarde');
});
