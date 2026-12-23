// Run: node --test scripts/asistente/seguimientos.test.mjs
// Which page the chat is on, and what it offers under an answer (owner, 2026-12-23).
import test from 'node:test';
import assert from 'node:assert/strict';
import {cargar} from './_carga.mjs';
const lugar=(slug,mas={})=>({slug,name:slug,status:'published',phone:'+506 2222 3333',hours:[0,1,2,3,4,5,6].map(weekday=>({weekday,opens:'00:00',closes:'23:59'})),address:{line:'Calle 1',adminArea1:'Heredia'},rating:{count:0,average:null},...mas});
const prof={businessName:'Ana Mora',fullName:'Ana Mora',professions:['plomeria'],categoryId:'plomeria',coverage:{country:true},workplaces:[],pricing:null,hourlyRate:null,reviewCount:0,ratingAvg:0};
globalThis.__lugares={'soda-lupita':lugar('soda-lupita'),'cafe-uno':lugar('cafe-uno',{rating:{count:3,average:4.5}}),'sin-datos':lugar('sin-datos',{phone:null,hours:[],address:{}})};
globalThis.__prof={'ana-mora-k3d9f2a1':prof,'leo-paz-a1b2c3d4':{...prof,reviewCount:2,ratingAvg:5}};
const c=cargar(new URL('../../',import.meta.url),{
 '@/lib/directory/assistant-places':'export const lugarPublico=async s=>globalThis.__lugares[s]??null;',
 '@/lib/queries/professionals':'export const fichaEnCache=async s=>globalThis.__prof[s]??null;',
});
const {fichaAbierta}=await c('lib/asistente/pagina.ts'),{contextoDeApertura}=await c('lib/asistente/respuesta.ts'),{decidir}=await c('lib/asistente/decidir.ts');
const {seguimientosUtiles}=await c('lib/asistente/seguimientos.ts'),verFicha=(await c('lib/asistente/tools/general/ver_ficha.ts')).default;
/** A chat: the page of each message, and what is offered under each answer. */
function chat(locale='es'){
 const mensajes=[];
 return {mensajes,async pregunta(text,path){
  const {slug}=contextoDeApertura({path}),dichos=mensajes.filter(m=>m.role==='user').map(m=>m.body);
  const d=decidir(text,{pagina:locale,user:null,path,slug,anteriores:dichos,anterior:dichos.at(-1)??null});
  mensajes.push({role:'user',body:text});
  if(d.tool!=='ver_ficha')return d;
  const r=await verFicha.propose(d.input,{locale});mensajes.push({role:'assistant',body:r.text,hecho:r.hecho});
  return {...d,texto:r.text,ofrece:seguimientosUtiles(r.followUps,mensajes).map(s=>s.label)};
 }};
}
test('the search of a service is not a profile, although the address looks the same',()=>{
 for(const p of ['/profesionales','/profesionales/electricidad','/en/profesionales/plomeria','/profesionales/aire-acondicionado','/profesionales/electricidad?provincia=heredia','/profesionales/todos','/profesionales/plomeria/heredia','/restaurantes','/negocios','/asistente',null,''])assert.equal(fichaAbierta(p),null,String(p));
 assert.deepEqual(fichaAbierta('/en/profesionales/ana-mora-k3d9f2a1'),{tipo:'profesional',slug:'ana-mora-k3d9f2a1'});
 assert.deepEqual(fichaAbierta('/negocios/soda-lupita?tab=menu'),{tipo:'negocio',slug:'soda-lupita'});
});
for(const [locale,resenas,servicios,cotizar] of [['es','¿Qué dicen las reseñas?','¿Qué servicios ofrece?','Pedir cotización a este profesional'],['en','What do the reviews say?','What services do they offer?','Request a quote from this professional']])
test(`open a profile, go back to the search, open the assistant (${locale}): nobody is assumed`,async()=>{
 const p=locale==='en'?'/en':'',ch=chat(locale),enPerfil=await ch.pregunta(servicios,p+'/profesionales/ana-mora-k3d9f2a1');
 assert.match(enPerfil.texto,/Ana Mora/);
 for(const path of ['/profesionales/plomeria','/asistente','/']){
  assert.equal(contextoDeApertura({surface:'perfil',path:p+path,slug:'ana-mora-k3d9f2a1'}).slug,null);
  const d=await ch.pregunta(resenas,p+path);assert.equal(d.via,'fija',path);assert.equal(d.tema,'sin_ficha');
 }
 const flujo=(await c('lib/asistente/flujos/registro.ts')).getFlujo('pedir_cotizacion');
 assert.equal(flujo.contexto(contextoDeApertura({path:p+'/profesionales/plomeria'})),null);
 assert.deepEqual(flujo.contexto(contextoDeApertura({path:p+'/profesionales/ana-mora-k3d9f2a1'})),{profesional:'ana-mora-k3d9f2a1'});
 assert.equal((await ch.pregunta(cotizar,p+'/profesionales/ana-mora-k3d9f2a1')).flujo,'pedir_cotizacion');
});
test('what a person types on a page is still about that page, and a named need is still a search',async()=>{
 assert.equal((await chat().pregunta('¿está abierto?','/negocios/cafe-uno')).input.slug,'cafe-uno');
 assert.equal((await chat().pregunta('y el número de teléfono?','/negocios/cafe-uno')).input.tema,'telefono');
 assert.equal((await chat().pregunta('busco un plomero en Heredia','/negocios/cafe-uno')).tool,'buscar_opciones');
 for(const t of ['se me quebró el teléfono, quién lo arregla','un electricista en Heredia','dónde queda una farmacia en Grecia'])assert.notEqual((await chat().pregunta(t,'/')).tema,'sin_ficha',t);
});
test('a question whose answer is known to be empty is never offered; with nothing useful left, none',async()=>{
 assert.deepEqual((await chat().pregunta('¿está abierto?','/negocios/soda-lupita')).ofrece,['¿Cómo llego?','¿Cuál es el teléfono?']);
 assert.deepEqual((await chat().pregunta('¿está abierto?','/negocios/cafe-uno')).ofrece,['¿Cómo llego?','¿Cuál es el teléfono?','¿Qué dicen las reseñas?']);
 assert.deepEqual((await chat().pregunta('¿Qué dicen las reseñas?','/negocios/sin-datos')).ofrece,[]);
 assert.ok(!(await chat('en').pregunta('What services do they offer?','/en/profesionales/ana-mora-k3d9f2a1')).ofrece.includes('What do the reviews say?'));
 assert.ok((await chat('en').pregunta('What services do they offer?','/en/profesionales/leo-paz-a1b2c3d4')).ofrece.includes('What do the reviews say?'));
});
test('nothing already answered comes back, tapped or in other words, also when the answer was "no hay"; another business starts again',async()=>{
 const ch=chat();
 assert.match((await ch.pregunta('tiene buena calificación?','/negocios/soda-lupita')).texto,/no tiene reseñas/);
 assert.deepEqual((await ch.pregunta('a qué hora cierran','/negocios/soda-lupita')).ofrece,['¿Cómo llego?','¿Cuál es el teléfono?']);
 assert.deepEqual((await ch.pregunta('me da el whatsapp','/negocios/soda-lupita')).ofrece,['¿Cómo llego?']);
 assert.deepEqual((await ch.pregunta('dónde queda','/negocios/soda-lupita')).ofrece,[]);
 assert.deepEqual((await ch.pregunta('¿está abierto?','/negocios/cafe-uno')).ofrece,['¿Cómo llego?','¿Cuál es el teléfono?','¿Qué dicen las reseñas?']);
 // And back at the first one, its questions stay answered.
 assert.deepEqual((await ch.pregunta('¿está abierto?','/negocios/soda-lupita')).ofrece,[]);
});
test('other answers follow the same rule: three at most, by key first and by words when there is none',()=>{
 const s=(label,clave)=>({label,text:label,...(clave?{clave}:{})}),yo=body=>({role:'user',body});
 assert.equal(seguimientosUtiles(['a','b','c','d'].map(x=>s(x)),[]).length,3);assert.deepEqual(seguimientosUtiles(undefined,[]),[]);
 assert.deepEqual(seguimientosUtiles([s('Hacer mi currículum'),s('Buscar empleo')],[yo('hacer mi curriculum')]).map(x=>x.label),['Buscar empleo']);
 const flujo=id=>({role:'assistant',body:'',flujo:{estado:{id,datos:{servicio:'plomeria'}}}});
 assert.deepEqual(seguimientosUtiles([s('Publicar','publicar:plomeria')],[flujo('crear_solicitud')]),[]);
 assert.equal(seguimientosUtiles([s('Publicar','publicar:pintura')],[flujo('crear_solicitud'),yo('Publicar')]).length,1);
});
