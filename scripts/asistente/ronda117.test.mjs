// Round 117: facts told with the request, blanks filled afterwards, a resignation with no model, a debt told amount first, lines taken out of a quote.
import test from 'node:test';
import assert from 'node:assert/strict';
import {cargar} from './_carga.mjs';
// As production runs: the assistant only guides.
Object.assign(process.env,{NEXT_PUBLIC_DIR_ENABLED:'true',DIR_ENABLED:'true',PRO_ENABLED:'true',ASISTENTE_COTIZACIONES:'on',ASISTENTE_FLUJOS:''});
const carga=cargar(new URL('../../',import.meta.url));
const {documentoEnCurso}=await carga('lib/asistente/documento-en-curso.ts');
const {renuncia,llenarHueco}=await carga('lib/asistente/recado-y-carta.ts');
const {arancel}=await carga('lib/asistente/arancel.ts');
const {revisar}=await carga('lib/asistente/modelo-primero.ts');
const {leerContada}=await carga('lib/asistente/cotizacion-dictada.ts');
const cv=(...x)=>documentoEnCurso(x.slice(0,-1),x.at(-1),/resume|cv please/.test(x[0])?'en':'es',x.slice(1).map(()=>null)).datos.map(d=>d.texto);

test('what is told in the message that asks for the resume is not thrown away',()=>{
 assert.deepEqual(cv('haga mi currículum: chofer, licencia B3, 10 años'),['Chofer, 10 años','Licencia B3']);
 assert.deepEqual(cv('resume: driver, 10 years, B1 license'),['Driver, 10 years','B1 license']);
 assert.deepEqual(cv('necesito un cv','peón agrícola','7 años'),['Peón agrícola, 7 años']);
});
test('a figure put right with the confession after it, and somebody else\'s figure is not taken',()=>{
 assert.deepEqual(cv('currículum: 10 años de soldador','me equivoqué, son 12 años'),['12 años de soldador']);
 assert.deepEqual(cv('resume: 5 years as a driver','actually my brother has 9 years, I have 5'),['5 years as a driver']);
});
test('a resignation letter with no model has the day and the name told',()=>{
 const a='carta de renuncia para el supermercado, trabajo hasta el 15 de enero';
 assert.match(renuncia([a],'es'),/en el supermercado:[\s\S]*será el 15 de enero\.[\s\S]*\[su nombre\]/);
 assert.match(renuncia([a,'me llamo Rosa Mora'],'es'),/Atentamente,\nRosa Mora/);
 assert.equal(renuncia(['carta de renuncia'],'es'),null);
 assert.equal(renuncia([a,'y que me paguen las vacaciones'],'es'),null);
});
test('a blank of the text on screen takes the name or the ID told afterwards',()=>{
 assert.equal(llenarHueco('Firma: [su nombre]\nCédula: [número de cédula]','me llamo carlos díaz'),'Firma: Carlos Díaz\nCédula: [número de cédula]');
 assert.equal(llenarHueco('Cédula: [número de cédula]','mi cédula es 1-1111-1111'),'Cédula: 1-1111-1111');
 assert.equal(llenarHueco('Signed: [your name]','I am tired'),null);
 assert.equal(llenarHueco('Firma: [su nombre]','soy enfermera'),null);
});
test('the fee of an official paper is not a price of the guide, and no amount is given',()=>{
 for(const [t,l] of [['cuánto cuesta sacar la licencia de moto','es'],['how much does it cost to renew my passport','en'],['cuánto vale renovar la cédula de residencia','es']]){const x=arancel(t,l);assert.ok(x,t);assert.doesNotMatch(x.texto,/\d|₡|\$/);}
 for(const t of ['cuánto cuesta el curso para la licencia de moto','quién me saca el pasaporte y cuánto cobra','cuánto cuesta la licencia de maternidad'])assert.equal(arancel(t,'es'),null,t);
});
test('a line taken out of a quote leaves the rest listed, and one more goes in the list',()=>{
 const a='cotización para Karla: pintar fachada 95 mil y portón 40 mil';
 assert.deepEqual(leerContada([a,'quite el portón']).renglones.map(r=>r.v),[95000]);
 assert.deepEqual(leerContada([a,'quite el portón','agregue lavado 20 mil']).renglones.map(r=>[r.que.toLowerCase(),r.v]),[['pintar fachada',95000],['lavado',20000]]);
});
test('a total after prices in dollars says dollars',()=>{
 const charla=[{role:'user',content:'quote for Sam: 12 hours at 8 dollars an hour plus 25 for materials'}];
 assert.match(revisar('Quote for Sam: 12 hours at $8 per hour plus $25 for materials. Total: 121.',charla,'en').texto,/Total: \$121/);
});
const {rutaSinModelo}=await import('./_charla-local.mjs');
test('a long letter filled afterwards comes back whole',async()=>{
 const ruta=await rutaSinModelo(),carta=`${'Por medio de la presente comunico mi renuncia. '.repeat(14)}\n\nAtentamente,\n[Su nombre]\n[Su firma]`;
 const j=await (await ruta.pedir({action:'propose',text:'soy Andrés Mena Cruz',locale:'es',platform:'web',context:{surface:'asistente',contexto:'publico',path:'/asistente'},history:[{role:'user',content:'carta de renuncia para la pizzería'},{role:'assistant',content:`${carta}\n\n¿Me confirma su nombre y el de la pizzería?`}]})).json();
 assert.equal(j.replies?.[0]?.text,carta.replace('[Su nombre]','Andrés Mena Cruz'));
});
