// Run: node --test scripts/asistente/registry.test.mjs
// Registro compartido y enrutamiento del asistente único (docs/asistente/plan.md). Puro: sin red ni modelo.
import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';

const src=new URL('../../src/',import.meta.url).href;
registerHooks({resolve(spec,ctx,next){
 if(spec.startsWith('@/'))return next(src+spec.slice(2)+(/\.[a-z]+$/i.test(spec)?'':'.ts'),ctx);
 return next(spec,ctx);
}});
const {ALL_TOOLS,allows,toolsFor,parseCalls,proposeCall,applyConfirmed,workersAiTools,getTool}=await import(src+'lib/asistente/registry.ts');
const {classifyIntent,chooseModel,routeAndExtract,calendario,fechaDelTexto,MODELO_RAPIDO,MODELO_ACCION}=await import(src+'lib/asistente/router.ts');

const visitor=null,user={id:'u',isProfessional:false,isAdminPro:false},pro={id:'p',isProfessional:true,isAdminPro:false},admin={id:'a',isProfessional:true,isAdminPro:true};
const today={date:'2026-12-16',weekday:'miércoles'};

test('every tool declares name, group, Spanish description, schema, auth and write',()=>{
 assert.ok(ALL_TOOLS.length>=20);
 for(const t of ALL_TOOLS){
  assert.match(t.name,/^[a-z][a-z0-9_]+$/);assert.ok(['buscar','crear','negocio','general'].includes(t.group),t.name);
  assert.ok(t.description.length>10,t.name);assert.equal(t.parameters.type,'object');
  for(const r of t.parameters.required)assert.ok(r in t.parameters.properties,t.name+'.'+r);
  assert.ok(['public','signed_in','professional','admin_pro'].includes(t.auth));assert.equal(typeof t.write,'boolean');
  if(t.write&&t.status==='live')assert.equal(typeof t.apply,'function',t.name+' needs apply');
  if(t.group==='negocio')assert.equal(t.auth,'admin_pro',t.name+': Mi negocio is admin-only');
 }
});
test('auth gate: Mi negocio only for Pro admins; planned tools are never offered',()=>{
 assert.equal(allows('admin_pro',pro),false);assert.equal(allows('admin_pro',admin),true);
 assert.equal(allows('signed_in',visitor),false);assert.equal(allows('professional',user),false);
 assert.ok(!toolsFor({user:pro}).some(t=>t.group==='negocio'));
 assert.ok(toolsFor({user:admin},['negocio']).some(t=>t.name==='redactar_whatsapp'));
 assert.ok(toolsFor({user:admin}).every(t=>t.status==='live'));
 assert.deepEqual(workersAiTools([getTool('preguntar')])[0].function.name,'preguntar');
});
test('parseCalls keeps only offered tools with valid arguments (both Workers AI shapes)',()=>{
 const offered=toolsFor({user:visitor});
 const legacy={tool_calls:[{name:'preguntar',arguments:{pregunta:'¿En qué zona?'}},{name:'redactar_whatsapp',arguments:{cliente:'Juan',mensaje:'Hola'}}]};
 assert.deepEqual(parseCalls(legacy,offered).map(c=>c.tool.name),['preguntar'],'admin tool not offered to a visitor');
 const openai={choices:[{message:{tool_calls:[{function:{name:'preguntar',arguments:JSON.stringify({pregunta:''})}}]}}]};
 assert.equal(parseCalls(openai,offered).length,0,'empty required field dropped');
});
test('writes need «Confirmar»: applyConfirmed refuses non-write, planned or unauthorised tools',async()=>{
 const ctx={locale:'es',user:admin,today};
 assert.equal((await applyConfirmed({tool:'redactar_whatsapp',input:{cliente:'Juan',mensaje:'Hola'}},ctx)).ok,false,'draft tool never writes');
 assert.equal((await applyConfirmed({tool:'crear_cita',input:{cliente:'Carlos',fecha:'2026-12-17'}},ctx)).ok,false,'no verified Pro session (no request): refused, never throws');
 assert.equal((await applyConfirmed({tool:'no_existe',input:{}},ctx)).ok,false);
 const draft=await proposeCall({tool:getTool('redactar_whatsapp'),input:{cliente:'Juan',mensaje:'Buenas, don Juan.'}},ctx);
 assert.equal(draft.kind,'draft');
 const refused=await proposeCall({tool:getTool('redactar_whatsapp'),input:{cliente:'Juan',mensaje:'x'}},{...ctx,user:pro});
 assert.equal(refused.kind,'answer');
});
test('routing: rules pick the group; search uses the fast model, actions the action model; env overrides',async()=>{
 assert.equal(classifyIntent('ocupo un fontanero en Heredia para mañana',{user:admin}),'buscar');
 assert.equal(classifyIntent('quiero publicar una solicitud para pintar mi casa',{user:visitor}),'crear');
 assert.equal(classifyIntent('hágame una cotización para pintar 3 cuartos a Juan',{user:admin}),'negocio');
 assert.notEqual(classifyIntent('hágame una cotización para pintar 3 cuartos a Juan',{user:pro}),'negocio');
 assert.equal(classifyIntent('¿quién arregla aires para un cliente en Liberia?',{user:admin}),'buscar','explicit search wins for admins');
 for(const frase of ['Crear una cotización','Agendar una cita','Registrar un cliente','Actualizar un trabajo','Crear una tarea'])assert.equal(classifyIntent(frase,{user:admin}),'negocio',`Mi negocio starter: ${frase}`);
 assert.equal(classifyIntent('quiero pedir cotizaciones para techar un rancho',{user:admin}),'crear','asking quotes for oneself = client');
 assert.equal(classifyIntent('mándele un mensaje a Luis que ya voy',{user:admin}),'negocio');
 // Mi negocio (solo admin_pro): bitácora, tareas, proyecto nuevo y estados de seguimiento.
 for(const q of ['anote en el proyecto de Juan que ya se pintó el cuarto','agregue una tarea: comprar tubos para lo de Ana','proyecto nuevo para María Rojas: remodelar el baño','el trabajo de Luis ya está listo','lo de Ana está en proceso','ya terminé lo de Pedro','el portón de Carmen quedó entregado'])
  {assert.equal(classifyIntent(q,{user:admin}),'negocio',q);assert.notEqual(classifyIntent(q,{user:pro}),'negocio',q);assert.notEqual(classifyIntent(q,{user:visitor}),'negocio',q);}
 // Ver tableros es buscar; publicar en ellos es crear.
 for(const q of ['hay vacantes de cocinero en Heredia','¿Hay vacantes de chofer?','busco solicitudes de pintura en Cartago','ver promociones','promociones de restaurantes en San José','¿qué empleos hay en Alajuela?','solicitudes de plomería en Heredia','donde veo ofertas de trabajo'])
  assert.equal(classifyIntent(q,{user:visitor}),'buscar',q);
 for(const q of ['quiero publicar una solicitud de pintura','crear una solicitud para arreglar el techo','hacer una solicitud de limpieza','publicar una vacante de cajero','quiero poner una oferta de empleo'])
  assert.equal(classifyIntent(q,{user:visitor}),'crear',q);
 assert.equal(chooseModel('buscar').deterministicFirst,true);
 assert.equal(chooseModel('negocio',{ASISTENTE_MODELO_ACCION:'@cf/mistralai/mistral-small-3.1-24b-instruct'}).model,'@cf/mistralai/mistral-small-3.1-24b-instruct');
 assert.equal(chooseModel('negocio',{ASISTENTE_MODELO_ACCION:'gpt-4; drop'}).model.startsWith('@cf/'),true);
 assert.match(calendario('2026-12-16'),/mañana, jueves 2026-12-17/);
 let seen=null;
 const out=await routeAndExtract('escríbale a Juan que llego mañana',{user:admin,today},async(model,inputs)=>{seen={model,inputs};return {tool_calls:[{name:'redactar_whatsapp',arguments:{cliente:'Juan',mensaje:'Buenas, don Juan, llego mañana.'}}],usage:{prompt_tokens:900,completion_tokens:40}};});
 assert.equal(out.ok,true);assert.equal(out.group,'negocio');assert.equal(out.calls[0].tool.name,'redactar_whatsapp');
 assert.ok(seen.inputs.tools.every(t=>['negocio','general'].includes(getTool(t.function.name)?.group)),'only group tools offered');
 const none=await routeAndExtract('hola',{user:visitor,today},async()=>{throw Error('down');});
 assert.equal(none.ok,false);
});

test('dates said with words are computed on the server, not by the model',async()=>{
 assert.equal(fechaDelTexto('agende una cita con don Carlos el jueves a las 10','2026-12-16'),'2026-12-17');
 assert.equal(fechaDelTexto('cita el lunes 9 am con Roberto','2026-12-16'),'2026-12-21');
 assert.equal(fechaDelTexto('el miércoles','2026-12-16'),'2026-12-23','same weekday = next week');
 assert.equal(fechaDelTexto('póngame visita mañana a las 2','2026-12-16'),'2026-12-17');
 assert.equal(fechaDelTexto('pasado mañana','2026-12-16'),'2026-12-18');
 assert.equal(fechaDelTexto('voy en la mañana','2026-12-16'),null,'«en la mañana» is the morning');
 assert.equal(fechaDelTexto('el 20 de diciembre, viernes','2026-12-16'),null,'numeric date: keep the model value');
 assert.equal(fechaDelTexto('cita el jueves con Carlos y cobrarle a Jorge el viernes','2026-12-16'),null,'two dates: keep the model values');
 assert.equal(fechaDelTexto('hoy domingo','2026-12-20'),'2026-12-20');
 const out=await routeAndExtract('cita el lunes 9 am con Roberto',{user:admin,today},async()=>({tool_calls:[{name:'redactar_whatsapp',arguments:{cliente:'Roberto',mensaje:'Nos vemos el lunes.'}}]}));
 assert.equal(out.ok,true);
});
test('action model falls back once to the fast model when it fails',async()=>{
 assert.equal(chooseModel('negocio').model,MODELO_ACCION);assert.equal(chooseModel('buscar').model,MODELO_RAPIDO);
 const used=[];
 const out=await routeAndExtract('escríbale a Juan que llego mañana',{user:admin,today},async(model)=>{used.push(model);if(model===MODELO_ACCION)throw Error('timeout');return {tool_calls:[{name:'redactar_whatsapp',arguments:{cliente:'Juan',mensaje:'Buenas, don Juan.'}}]};});
 assert.deepEqual(used,[MODELO_ACCION,MODELO_RAPIDO]);assert.equal(out.ok,true);assert.equal(out.model,MODELO_RAPIDO);
});
