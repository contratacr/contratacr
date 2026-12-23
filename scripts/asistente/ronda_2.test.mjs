// Run: node --test scripts/asistente/ronda_2.test.mjs
// What failed in round 2 (charlas/ronda-2.mjs). Invented people and data.
import test from 'node:test';
import assert from 'node:assert/strict';
import {cargar} from './_carga.mjs';
const c=cargar(new URL('../../',import.meta.url));
const {decidir}=await c('lib/asistente/decidir.ts'),{getFlujo}=await c('lib/asistente/flujos/registro.ts'),{iniciar,turno}=await c('lib/asistente/flujos/motor.ts');
const d=(t,anteriores=[],pagina='es')=>decidir(t,{pagina,user:null,anteriores,anterior:anteriores.at(-1)??null});
const ctx=locale=>({locale,user:null,today:{date:'2026-12-23',weekday:'miércoles'}});
test('something the place should have keeps the search and says it cannot be filtered',()=>{
 const a=d('y que tenga parqueo',['ferretería abierta ahora en San Carlos']);assert.match(a.input.que,/ferreter/i);assert.match(a.input.lugar,/San Carlos/);assert.equal(a.input.detalle,'sí');
 const b=d('with a pool',['somewhere cheap to sleep in La Fortuna'],'en');assert.match(b.input.que,/lodging/i);assert.equal(b.input.detalle,'sí');
});
test('another place in English, and the phone of a trade is about the trade',()=>{
 const a=d('what about Santa Ana?',['I need a dentist who speaks English in Escazu'],'en');assert.match(a.input.que,/dent/i);assert.match(a.input.lugar,/Santa Ana/);
 assert.equal(d('deme el telefono de un plomero en Grecia').plan.objetivo.servicio,'plomeria');
 assert.equal(d('se me quebró la pantalla del telefono').plan.objetivo.servicio,'reparacion_celulares');
});
test('questions about the account, the data, the cost and how it works are not searches',()=>{
 for(const t of ['que hacen con mis datos','guardan lo que escribo aqui?','y si soy profesional cuanto pago','como me verifico','como cambio mi nombre'])assert.equal(d(t).via,'guiada',t);
 for(const t of ['do you save this chat?','do I have to pay?','where are my messages'])assert.equal(d(t,[],'en').via,'guiada',t);
 assert.equal(d('how does this work',[],'en').tema,'uso');
 assert.equal(d('my business is on here, how do I claim it',[],'en').input.pantalla,'reclamar');
});
test('what it refuses',()=>{
 assert.equal(d('por quien voto en las elecciones').tema,'fuera');assert.equal(d('como entro a la cuenta de mi ex').tema,'ilegal');
});
test('requests, quotes and areas start their conversation without a model',()=>{
 const a=d('quiero pedir una mudanza de Alajuela a Guápiles');assert.equal(a.flujo,'crear_solicitud');assert.equal(a.datos.servicio,'mudanzas');
 assert.equal(d('new quote',[],'en').flujo,'hacer_cotizacion');assert.equal(d('ya no trabajo en Atenas, ahora solo en Orotina y San Mateo').flujo,'cambiar_zonas');
});
test('in a request: "no, mejor un plomero" changes the service',async()=>{
 const f=getFlujo('crear_solicitud'),r=await iniciar(f,'publicar solicitud para electricista en Palmares',ctx('es'));
 const s=(await turno(f,r.flujo.estado,'no, mejor un plomero',ctx('es'))).result;
 assert.equal(s.flujo.estado.datos.servicio,'plomeria');assert.equal(s.flujo.estado.datos.zona,'canton:al-pa');assert.equal(s.flujo.estado.datos.detalle,undefined);
});
test('résumé: "I am a preschool teacher" is the position; a past job is not',async()=>{
 const f=getFlujo('hacer_cv'),r=await iniciar(f,'create my resume, I am a preschool teacher',ctx('en'));
 assert.match(r.flujo.estado.datos.puesto,/^preschool teacher$/i);
 const s=(await turno(f,(await iniciar(f,'create my resume',ctx('en'))).flujo.estado,'I worked at Little Stars School from 2016 to 2021',ctx('en'))).result;
 assert.equal(s.flujo.estado.datos.puesto,undefined);
});
test('the words "my services" are not a gas station',()=>{assert.equal(d('add solar panels to my services',[],'en').flujo,'agregar_servicio');});
test('areas: "ya no en Atenas, ahora solo en Orotina y San Mateo" leaves only the new ones',async()=>{
 const f=getFlujo('cambiar_zonas'),campos=typeof f.campos==='function'?await f.campos({},ctx('es')):f.campos,t='ya no trabajo en Atenas, ahora solo en Orotina y San Mateo';
 const de=k=>campos.find(x=>x.clave===k);
 assert.equal(await de('modo').extraer(t,ctx('es'),{}),'cambiar');assert.deepEqual(await de('zonas').extraer(t,ctx('es'),{}),['canton:al-oc','canton:al-sm']);
 assert.equal(await de('modo').extraer('quitar Atenas de mis zonas',ctx('es'),{}),'quitar');
});
test("résumé: \"that's all\" is the end of the jobs, not another job",async()=>{
 const f=getFlujo('hacer_cv');let r=await iniciar(f,'create my resume, I am a preschool teacher',ctx('en'));
 for(const t of ['I worked at Little Stars School from 2016 to 2021','assistant teacher','planned activities and talked with parents',"that's all"])r=(await turno(f,r.flujo.estado,t,ctx('en'))).result;
 assert.equal(r.flujo.estado.datos.trabajos.length,1);assert.equal(r.flujo.estado.campo,'estudios');
});
test('the assistant on the server does not reach the browser-only readers (weight of the Worker)',async()=>{
 const {readFileSync,existsSync}=await import('node:fs'),raiz=new URL('../../src/',import.meta.url),vistos=new Set(),cola=['app/api/asistente/route.ts'];
 const de=(f,s)=>{const b=s.startsWith('@/')?new URL(s.slice(2),raiz):s.startsWith('.')?new URL(s,new URL(f,raiz)):null;for(const x of b?['.ts','.tsx','/index.ts','']:[])if(/\.tsx?$/.test(b.href+x)&&existsSync(new URL(b.href+x)))return (b.href+x).slice(raiz.href.length);return null;};
 while(cola.length){
  const f=cola.pop();if(vistos.has(f))continue;vistos.add(f);
  for(const [,s] of readFileSync(new URL(f,raiz),'utf8').replace(/^\s*import type[^;]*;/gm,'').matchAll(/(?:from\s*|import\s*\(\s*)['"]([^'"\n]+)['"]/g)){
   assert.doesNotMatch(s,/^(tesseract\.js|jspdf|pdfjs-dist|html2canvas)/,`${f} → ${s}`);const r=de(f,s);if(r)cola.push(r);
  }
 }
 assert.ok(vistos.size>150,`only ${vistos.size} files were followed`);
});
