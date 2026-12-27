// node --test scripts/asistente/ronda_69.test.mjs
// Round 69: the document they ask for is the one they get, and no total when it is not sure what a number is. The readings are invented: what is tested is what the code accepts, says and works out.
import test from 'node:test';
import assert from 'node:assert/strict';
Object.assign(process.env,{NEXT_PUBLIC_DIR_ENABLED:'true',DIR_ENABLED:'true',PRO_ENABLED:'true',ASISTENTE_COTIZACIONES:'on',ASISTENTE_FLUJOS:''});
const {rutaLocal}=await import('./_ruta-local.mjs');
let suma=null,escrito=null,preguntas=0;
const ruta=await rutaLocal({guiada:true,ia:async(_,i)=>{const s=i.messages[0].content;if(/qué ESCRITO o DOCUMENTO necesita/.test(s)){preguntas++;if(!escrito)throw Error('sin modelo');return {response:JSON.stringify(escrito)};}if(/Diga qué es cada número/.test(s)&&suma)return {response:JSON.stringify(suma)};throw Error('otra');}});
const log=console.log;console.log=(...a)=>/^\[(?:asistente|ai-assistant)\]/.test(String(a[0]))?undefined:log(...a);
const {charla}=await import('./_varios-turnos.mjs');
const {cifraLeida,comprobarLectura,hacerComparacion,hacerCuenta,jsonDe}=await import('../../src/lib/asistente/cuenta-leida.ts');
const {comprobarEscrito,decirEscrito,valeLeerEscrito}=await import('../../src/lib/asistente/otra-carta.ts');
const {cuentaDeLaCharla,conPorcentajes}=await import('../../src/lib/asistente/cuenta-de-la-charla.ts');
const lee=(x,d,l='es')=>comprobarLectura({clase:'suma',pide:'total',...x},d,false,l);
const cuenta=(x,d,l='es')=>{const k=lee(x,d,l);return k&&!('falta' in k)&&!('ofertas' in k)?hacerCuenta(k,l):k;};
const ultimo=async(t,l)=>(await charla(ruta,t,l)).at(-1).texto;

test('a bare 13 to add is the tax, and it is said; never ₡13 000',()=>{
 const d=['40 platos a 5500','falta agregarle el 13','cuánto es el total'],r=[{que:'platos',veces:[40],precio:5500}];
 const t=cuenta({renglones:r,iva:'sumar'},d);assert.match(t,/₡248\.600/);assert.match(t,/Tomé "13" como 13 % de IVA/);
 assert.equal(cuenta({renglones:[...r,{que:'agregar',precio:13000}]},d),null);
 assert.equal(cuenta({renglones:r},d),null);
 const reglas=cuentaDeLaCharla(conPorcentajes(d),'es');assert.doesNotMatch(JSON.stringify(reglas),/13\.000/);
 assert.match(conPorcentajes(['falta agregarle el 13'])[0],/13 % de iva/);assert.equal(conPorcentajes(['falta agregarle el 13 mil'])[0],'falta agregarle el 13 mil');
});
test('two offers are never one total',()=>{
 const d=['uno me cobra 65 mil con todo','el otro 52 mil','ese cobra aparte 8 mil de transporte','cuál sale mejor'];
 const x={clase:'comparar',ofertas:[{de:'uno',renglones:[{que:'trabajo',precio:65000}]},{de:'el otro',renglones:[{que:'trabajo',precio:52000},{que:'transporte',precio:8000}]}]};
 const k=comprobarLectura(x,d);assert.ok(k&&'ofertas' in k);const t=hacerComparacion(k,'es');assert.match(t,/no los sumo/);assert.match(t,/₡60\.000/);assert.match(t,/₡5\.000 menos/);assert.doesNotMatch(t,/125\.000/);
 // Two prices read as one offer.
 const j=comprobarLectura({clase:'comparar',ofertas:[{de:'el primero',renglones:[{que:'arreglo',precio:48000}]},{de:'otro',renglones:[{que:'tecnico',precio:55000},{que:'tecnico',precio:39000}]}]},['me lo arreglan por 48 mil','otro me dijo 55 mil y otro 39 mil','cuál me conviene']);
 assert.equal(j.ofertas.length,3);assert.doesNotMatch(hacerComparacion(j,'es'),/94\.000/);
 // With no sure figure, the rules have none to agree with.
 assert.equal(cifraLeida(x,d,'es'),null);
});
test('what is not sure is asked: how many hours, what the price covers, the exchange rate',()=>{
 assert.match(lee({renglones:[{que:'niñera',precio:2500,veces:[3]}]},['la niñera cobra 2500 la hora','vino lunes martes y jueves','cuánto le debo']).falta,/horas/);
 assert.match(lee({renglones:[{que:'caretaker',precio:250,veces:[3],moneda:'usd'}]},['he wants 250 dollars',"we'll be gone 3 months",'how much should we set aside'],'en').falta,/each week or month/);
 const d=['paid 60,000 colones for cleaning','and $85 for the gutters','total in dollars?'],r=[{que:'cleaning',precio:60000,moneda:'crc'},{que:'gutters',precio:85,moneda:'usd'}];
 assert.match(lee({renglones:r,en:'usd'},d,'en').falta,/exchange rate/);
 assert.match(cuenta({renglones:r,en:'usd',cambio:500},[...d.slice(0,2),'use 500 for the exchange rate',d[2]],'en'),/= \$205/);
});
test('payments with their day, half, and a percentage that was read as an amount',()=>{
 const t=cuenta({renglones:[{que:'préstamo',precio:150000}],pagado:[40000,35000],pide:'saldo',sin_usar:[13,20]},['le presté 150 mil','me dio 40 mil el 13','y 35 mil el 20','cuánto me debe']);assert.match(t,/quedan ₡75\.000\.$/);
 assert.match(cuenta({renglones:[{que:'pintor',precio:450,moneda:'usd'}],pagado:[0.3],pide:'saldo'},['painter is 450 dollars','i paid 30% up front','whats left'],'en'),/\$315 is left/);
});
test('in the route: a total of the rules stands only when the reading reaches the same figure',async()=>{
 const t=['quiero cobrar un trabajo','son 12 metros a 8500 el metro','la mano de obra son 60 mil','cuánto es el total'];
 suma={clase:'comparar',ofertas:[]};assert.match(await ultimo(t),/No quiero darle un total sin estar seguro/);
 suma={clase:'otra'};assert.match(await ultimo(t),/₡162\.000/);
 suma=null;assert.match(await ultimo(t),/₡162\.000/);
});
test('a paper with no tool here: only what they said, and it is said that there is no tool',()=>{
 const d=['ocupo una carta de renuncia','trabajo en la bodega','mi último día es el 30 de enero'],x={tipo:'otro',nombre:'carta de renuncia',idioma:'es',texto:['Le comunico mi renuncia a mi trabajo en la bodega.','Mi último día es el 30 de enero.','Agradezco los 12 años de crecimiento profesional.','Atentamente, [su nombre].'],falta:['su nombre','fecha 15 de marzo']};
 const k=comprobarEscrito(x,d,'es');assert.equal(k.tipo,'otro');assert.match(k.texto,/30 de enero/);assert.doesNotMatch(k.texto,/12 años/);assert.deepEqual(k.falta,['su nombre']);
 const t=decirEscrito(k,'es',false);assert.match(t,/^Aquí no hay herramienta para eso \(carta de renuncia\)/);assert.match(t,/entre corchetes/);assert.doesNotMatch(t,/[«»]/);
 // To vouch for somebody is theirs; «jan 8» is January 8 and «60 thousand» 60,000.
 assert.doesNotMatch(comprobarEscrito({...x,texto:['Ella trabajó conmigo 4 años.','Es una persona de mi total confianza.']},['una carta para una muchacha que trabajó conmigo 4 años'],'es').texto,/confianza/);
 assert.match(comprobarEscrito({...x,idioma:'en',texto:['The first withdrawal was for 60,000 colones on January 8.']},['theres a withdrawal i didnt make on jan 8','60 thousand colones'],'en').texto,/60,000/);
});
test('it is asked when something written is wanted, and not for a search or a tool',()=>{
 for(const x of ['ocupo pedir unos dias en el brete','quiero un papel donde el se comprometa a pagarme','something for my bank','necesito una carta de permiso para la escuela'])assert.equal(valeLeerEscrito([x],false),true,x);
 for(const x of ['busco pintor en Heredia','necesito hacer mi curriculum','quiero hacer una cotizacion','Escribir a soporte'])assert.equal(valeLeerEscrito([x],false),false,x);
});
test('in the route: a resignation never opens the cover letter, with the model or without it; danger goes first',async()=>{
 const t=['ocupo una carta de renuncia para mi trabajo'];
 escrito={tipo:'otro',nombre:'carta de renuncia',idioma:'es',texto:['Le comunico mi renuncia a mi trabajo.','[Su nombre]'],falta:['su último día']};
 let r=(await charla(ruta,t)).at(-1);assert.match(r.texto,/Aquí no hay herramienta para eso/);assert.match(r.texto,/Le comunico mi renuncia/);assert.doesNotMatch(JSON.stringify(r),/cartas?-de-presentacion/);
 escrito=null;r=(await charla(ruta,t)).at(-1);assert.match(r.texto,/Aquí no hay herramienta para eso/);
 escrito={tipo:'otro',nombre:'carta',idioma:'es',texto:['Le escribo.'],falta:[]};assert.match(await ultimo(['ocupo una carta, hay un incendio en la casa y no puedo salir']),/9-1-1/);
 preguntas=0;process.env.ASISTENTE_OTRA_CARTA='off';await charla(ruta,t);assert.equal(preguntas,0);delete process.env.ASISTENTE_OTRA_CARTA;
});
test('found in the reserve: tax inside the price, 10 off in dollars, things and not people, a corrected price, and a letter their words did not name',async()=>{
 assert.match(cuenta({renglones:[{que:'mechanic',precio:67800,iva:'incluido'}],pide:'iva'},['the mechanic says 67,800 colones iva included','how much was tax'],'en'),/₡7,800 of that amount, and ₡60,000 without it/);
 assert.match(lee({renglones:[{que:'roof',precio:1250}],descuento_pct:10},['roof repair is $1,250','he takes 10 off for cash','how much do i bring'],'en').falta,/10% or \$10/);
 assert.equal(lee({renglones:[{que:'sillones',precio:20000}],personas:3,pide:'cada_uno'},['lavar los sillones son 20 mil','cada uno, y tengo 3','total?']),null);
 assert.match(lee({renglones:[{que:'comida',precio:96600}],personas:7,pide:'cada_uno'},['we rented it, 96600 colones','3 couples plus me','how much each']).falta,/cuántas personas/);
 assert.match(cuenta({renglones:[{que:'jardín',precio:4500,veces:[2,3,4]}],sin_usar:[4000]},['viene 2 veces por semana, 3 horas','cobra 4 mil la hora','no, ahora son 4500','cuánto es por 4 semanas']),/₡108\.000/);
 assert.match(cuenta({renglones:[{que:'comida',precio:96600}],personas:7,pide:'cada_uno'},['fuimos a comer 8 y salió en 96600','la cumpleañera no paga','cuánto pone cada uno']),/÷ 7 = ₡13\.800/);
 assert.match(cuenta({renglones:[{que:'tubos',precio:29280}],entrega:[[4,10000]],pide:'vuelto'},['son 29280','le doy 40 mil','cuánto me devuelve']),/= ₡10\.720/);
 // One bracket too many, or a loose word: it is still read.
 assert.deepEqual(jsonDe('{"a":[{"b":1}] ways}],"c":2}'),{a:[{b:1}]});assert.equal(jsonDe('{"a":"b'),null);
 // The rules would open the tool of cover letters: it is asked first.
 suma=null;escrito={tipo:'otro',nombre:'vacation request',idioma:'en',texto:['I would like to request a week off.','[Your name]'],falta:['the dates']};
 const r=(await charla(ruta,['how do i ask my boss for a week off'],'en')).at(-1);/* Round 71: a message names no document, so the text comes first and nothing is said of tools. */assert.match(r.texto,/^You can copy this text.*week off/s);assert.doesNotMatch(r.texto,/There is no tool/);assert.doesNotMatch(JSON.stringify(r),/tab=carta/);
});
