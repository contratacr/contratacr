// Run: node --test scripts/asistente/negocio_auth.test.mjs
// Puerta de Mi negocio (admin_pro) en las 8 herramientas de escritura y su tarjeta «Confirmar». Sin red.
import './_json.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

// '@/…' → src/…; imports relativos sin extensión (los de src/lib/pro) → .ts. Puro: sin red ni base de datos.
const src=new URL('../../src/',import.meta.url).href;
registerHooks({resolve(spec,ctx,next){
 let url=null;
 if(spec.startsWith('@/'))url=src+spec.slice(2);
 else if(spec.startsWith('.')&&ctx.parentURL?.startsWith(src))url=new URL(spec,ctx.parentURL).href;
 if(!url)return next(spec,ctx);
 if(!/\.[a-z]+$/i.test(url))for(const ext of ['.ts','.tsx','/index.ts'])if(existsSync(fileURLToPath(url+ext)))return next(url+ext,ctx);
 return next(url,ctx);
}});
const {toolsFor,getTool,proposeCall,applyConfirmed,parseCalls}=await import(src+'lib/asistente/registry.ts');
const core=await import(src+'lib/pro/assistant/core.ts');
const c=await import(src+'lib/asistente/tools/negocio/_comun.ts');

const NEGOCIO=['crear_cliente','crear_cotizacion','crear_cita','crear_factura','actualizar_trabajo','crear_proyecto','anotar_en_proyecto','crear_tarea'];
const visitor=null,user={id:'u',isProfessional:false,isAdminPro:false},pro={id:'p',isProfessional:true,isAdminPro:false},admin={id:'a',isProfessional:true,isAdminPro:true};
const today={date:'2026-12-16',weekday:'miércoles'};
const uuid='3f1c2a4e-8b7d-4c1a-9e2f-0a1b2c3d4e5f';
const SAMPLE={
 crear_cliente:{nombre:'Juan Pérez',telefono:'8888-1234',correo:'',id:uuid,actionId:uuid},
 crear_cotizacion:{cliente:'Juan',descripcion:'pintar 3 cuartos, 45 mil cada uno',monto:'',iva:'',clienteId:'c1',actionId:uuid},
 crear_cita:{cliente:'Juan',fecha:'2026-12-17',hora:'15:00',motivo:'Visita',clienteId:'c1',id:uuid},
 crear_factura:{cliente:'Juan',concepto:'',monto:'',kind:'work',sourceId:'w1',fingerprint:'0123456789abcdef0123456789abcdef'},
 actualizar_trabajo:{referencia:'Juan',estado:'En proceso',nota:'',workId:'w1'},
 crear_proyecto:{cliente:'Juan',servicio:'Pintura',direccion:'',clienteId:'c1',id:uuid},
 anotar_en_proyecto:{referencia:'Juan',texto:'Terminamos la primera mano.',workId:'w1',id:uuid,actionId:uuid},
 crear_tarea:{referencia:'Juan',titulo:'Cobrar ₡50.000',fecha:'',hora:'',workId:'w1',id:uuid,actionId:uuid},
};

test('las 8 herramientas de Mi negocio están activas, escriben con «Confirmar» y son solo admin_pro',()=>{
 for(const name of NEGOCIO){
  const t=getTool(name);
  assert.equal(t.status,'live',name);assert.equal(t.write,true,name);assert.equal(t.auth,'admin_pro',name);assert.equal(typeof t.apply,'function',name);
  assert.ok(t.input.safeParse(SAMPLE[name]).success,name+': la tarjeta vuelve válida por el mismo esquema');
  // Los ids de la tarjeta no se ofrecen al modelo.
  for(const hidden of ['id','actionId','clienteId','workId','sourceId','kind','notaId','fingerprint'])assert.ok(!(hidden in t.parameters.properties),name+'.'+hidden);
 }
});
test('solo un admin de Pro ve estas herramientas; profesional, usuario y visitante no',()=>{
 const forAdmin=toolsFor({user:admin},['negocio']).map(t=>t.name);
 for(const name of NEGOCIO)assert.ok(forAdmin.includes(name),name);
 for(const who of [visitor,user,pro])assert.ok(!toolsFor({user:who},['negocio']).some(t=>t.group==='negocio'));
 const call={tool_calls:[{name:'crear_cita',arguments:{cliente:'Juan',fecha:'mañana',hora:'a las 3',motivo:''}}]};
 assert.equal(parseCalls(call,toolsFor({user:pro})).length,0,'el modelo no puede llamarla para un profesional');
 assert.equal(parseCalls(call,toolsFor({user:admin},['negocio'])).length,1);
});
test('proponer y confirmar se rechazan sin la puerta de Pro (nunca guardan, nunca lanzan)',async()=>{
 for(const name of NEGOCIO){
  for(const who of [visitor,user,pro]){
   const ctx={locale:'es',user:who,today};
   const proposed=await proposeCall({tool:getTool(name),input:SAMPLE[name]},ctx);
   assert.equal(proposed.kind,'answer',name);assert.notEqual(proposed.kind,'confirm');
   const applied=await applyConfirmed({tool:name,input:SAMPLE[name]},ctx);
   assert.equal(applied.ok,false,name);assert.match(applied.error,/acceso/);
  }
  // Admin pero sin la petición (sin sesión verificable): tampoco.
  const ctx={locale:'es',user:admin,today};
  const proposed=await getTool(name).propose(SAMPLE[name],ctx);
  assert.equal(proposed.kind,'answer',name);
  const applied=await applyConfirmed({tool:name,input:SAMPLE[name]},ctx);
  assert.equal(applied.ok,false,name);
  // Una cuenta que dice ser admin con una petición falsa no pasa: proApiAccess vuelve a revisar sesión y TOTP en el servidor.
 }
});
test('el modelo no puede colar datos: entrada inválida se rechaza antes de llegar a apply',async()=>{
 const ctx={locale:'es',user:admin,today};
 assert.equal((await applyConfirmed({tool:'crear_cita',input:{cliente:'',fecha:''}},ctx)).ok,false);
 assert.equal((await applyConfirmed({tool:'crear_factura',input:{cliente:'Juan',kind:'otra',sourceId:'x'}},ctx)).ok,false);
});
test('nombres de cliente: uno resuelve, varios preguntan, ninguno ofrece registrarlo',()=>{
 const clients=[{id:'1',name:'Juan Pérez Mora',archived:false},{id:'2',name:'Juan Carlos Solís',archived:false},{id:'3',name:'Ana Solís',archived:false},{id:'4',name:'Ana María Vargas',archived:true}];
 assert.deepEqual(c.clientesQueCoinciden('Juan Pérez',clients,core.matchScore).map(x=>x.id),['1']);
 assert.deepEqual(c.clientesQueCoinciden('Juan',clients,core.matchScore).map(x=>x.id),['1','2']);
 assert.deepEqual(c.clientesQueCoinciden('doña Ana Solís',clients,core.matchScore).map(x=>x.id),['3']);
 assert.deepEqual(c.clientesQueCoinciden('Ana María',clients,core.matchScore).map(x=>x.id),[],'archivado no cuenta');
 assert.match(c.preguntaCliente('Juan',[clients[0],clients[1]]).text,/Juan Pérez Mora; Juan Carlos Solís/);
 assert.match(c.preguntaCliente('Pedro',[]).text,/No encontré a "Pedro"/);
 const card=c.tarjeta('crear_cita','Agendar cita',[{label:'Cliente',value:'Juan'},{label:'Motivo',value:''},false],{a:1});
 assert.deepEqual(card.card.fields,[{label:'Cliente',value:'Juan'}],'los campos vacíos no se muestran');
 assert.equal(card.card.confirmLabel,'Confirmar');
});
