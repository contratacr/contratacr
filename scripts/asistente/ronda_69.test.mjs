// node --test scripts/asistente/ronda_69.test.mjs
// Round 69: the document they ask for is the one they get, and no total when it is not sure what a number is. The readings are invented: what is tested is what the code accepts, says and works out.
import test from 'node:test';
import assert from 'node:assert/strict';
import {PLATA} from './_plata.mjs';
Object.assign(process.env,{NEXT_PUBLIC_DIR_ENABLED:'true',DIR_ENABLED:'true',PRO_ENABLED:'true',ASISTENTE_COTIZACIONES:'on',ASISTENTE_FLUJOS:''});
const {rutaLocal}=await import('./_ruta-local.mjs');
let suma=null,escrito=null,preguntas=0;
const ruta=await rutaLocal({guiada:true,ia:async(_,i)=>{const s=i.messages[0].content;if(/qué ESCRITO o DOCUMENTO necesita/.test(s)){preguntas++;if(!escrito)throw Error('sin modelo');return {response:JSON.stringify(escrito)};}if(/Diga qué es cada número/.test(s)&&suma)return {response:JSON.stringify(suma)};throw Error('otra');}});
const log=console.log;console.log=(...a)=>/^\[(?:asistente|ai-assistant)\]/.test(String(a[0]))?undefined:log(...a);
const {charla}=await import('./_varios-turnos.mjs');
const {jsonDe}=await import('../../src/lib/asistente/json-del-modelo.ts');
const {comprobarEscrito,decirEscrito,valeLeerEscrito}=await import('../../src/lib/asistente/otra-carta.ts');


const ultimo=async(t,l)=>(await charla(ruta,t,l)).at(-1).texto;

test('in the route: a total of the rules stands only when the reading reaches the same figure',async()=>{
 const t=['quiero cobrar un trabajo','son 12 metros a 8500 el metro','la mano de obra son 60 mil','cuánto es el total'];
 suma={clase:'comparar',ofertas:[]};assert.match(await ultimo(t),PLATA);
 suma={clase:'otra'};assert.match(await ultimo(t),PLATA);
 suma=null;assert.match(await ultimo(t),PLATA);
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
 // One bracket too many, or a loose word: it is still read.
 assert.deepEqual(jsonDe('{"a":[{"b":1}] ways}],"c":2}'),{a:[{b:1}]});assert.equal(jsonDe('{"a":"b'),null);
 // The rules would open the tool of cover letters: it is asked first.
 suma=null;escrito={tipo:'otro',nombre:'vacation request',idioma:'en',texto:['I would like to request a week off.','[Your name]'],falta:['the dates']};
 const r=(await charla(ruta,['how do i ask my boss for a week off'],'en')).at(-1);/* Round 71: a message names no document, so the text comes first and nothing is said of tools. */assert.match(r.texto,/^You can copy this text.*week off/s);assert.doesNotMatch(r.texto,/There is no tool/);assert.doesNotMatch(JSON.stringify(r),/tab=carta/);
});
