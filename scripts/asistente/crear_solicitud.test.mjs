// node --test scripts/asistente/crear_solicitud.test.mjs — post a request in the chat (src/lib/asistente/flujos/crear_solicitud.ts).
process.env.NEXT_PUBLIC_DIR_ENABLED='true';process.env.DIR_ENABLED='true';
const {test}=await import('node:test');
const assert=(await import('node:assert/strict')).default;
const {applyConfirmed,proponer,conServidor,dbFalsa,ctxDe,cliente,visitante}=await import('./_crear-helpers.mjs');
const {conversar,valorDe}=await import('./_flujos.mjs');
const src=new URL('../../src/',import.meta.url).href;
const motor=await import(src+'lib/asistente/flujos/motor.ts'),{getFlujo}=await import(src+'lib/asistente/flujos/registro.ts');
const flujo=getFlujo('crear_solicitud'),registry={applyConfirmed};
const conCuenta=(perfil={phone:'88887777',cedula:'1',client_identity_status:'verified'},ruta=()=>({ok:true,status:200,data:{id:'p-1'}}))=>conServidor({db:dbFalsa({userId:cliente.id,tablas:{profiles:perfil}}),ruta});

test('everything in one message: only the photos are left, then the summary',async()=>{
 const llamadas=conCuenta();const c=conversar(motor,flujo,ctxDe(cliente));
 await c.abre('Publicar una solicitud de un plomero en Escazú para arreglar una fuga en el baño, para hoy');
 assert.match(c.ultima.text,/fotos/);assert.equal(c.ultima.flujo.subida.max,5);
 await c.dice('Omitir');
 assert.equal(c.ultima.kind,'confirm');assert.equal(valorDe(c.ultima,'Servicio'),'Fontanería');assert.match(valorDe(c.ultima,'Lugar'),/^Escazú/);
 assert.equal(valorDe(c.ultima,'Qué necesita'),'Una fuga o goteo');assert.equal(valorDe(c.ultima,'Para cuándo lo necesita'),'Hoy');assert.equal(valorDe(c.ultima,'Su WhatsApp'),'8888-7777');
 assert.equal(llamadas.rutas.length,0,'nothing is posted before the tap');
 const r=await c.confirma(registry);assert.equal(r.ok,true);assert.match(r.href,/project=p-1$/);
 const b=llamadas.rutas[0].body;assert.equal(llamadas.rutas[0].path,'/api/projects');
 assert.deepEqual([b.categoryId,b.provinciaId,b.cantonId,b.guided,b.phone],['plomeria','sj','sj-es',true,'88887777']);
 assert.deepEqual(b.guidedAnswers,{issue:'leak',area:'bathroom',when:'today'});
});
for(const [locale,pasos] of [['es',['quiero publicar una solicitud','plomería','Una fuga o goteo','Baño','Hoy','omitir','Escazú','omitir']],['en',['I want to post a request','plumbing','A leak or drip','Bathroom','Today','skip','Escazu','skip']]])test(`step by step, one question at a time (${locale})`,async()=>{
 conCuenta();const c=conversar(motor,flujo,ctxDe(cliente,{locale}));
 await c.abre(pasos[0]);
 for(const p of pasos.slice(1)){assert.equal(c.ultima.kind,'question',p);if(locale==='en')assert.doesNotMatch(c.ultima.text+c.ultima.chips.map(x=>x.label).slice(0,3),/[¿ñ]/);await c.dice(p);}
 assert.equal(c.ultima.kind,'confirm');
 assert.equal(c.ultima.card.fields.length,8-1+0);
});
test('correction, a question in the middle and cancel',async()=>{
 conCuenta();const c=conversar(motor,flujo,ctxDe(cliente));
 await c.abre('Publicar una solicitud de un plomero en Escazú para arreglar una fuga en el baño, para hoy');await c.dice('omitir');
 await c.dice('no, el lugar es Heredia');assert.equal(valorDe(c.ultima,'Lugar'),'Heredia');
 await c.dice('cambiar servicio a pintura');assert.equal(c.ultima.kind,'question');assert.equal(c.estado.datos.g_issue,undefined,'the answers of the other service are gone');
 const d=await c.dice('¿cuánto cuesta publicar?');assert.equal(d.via,'duda');assert.equal(d.pregunta.kind,'question');
 assert.equal((await c.dice('cancelar')).via,'cancelado');
});
test('no session: everything first, sign in at the end, and it goes on with what the account lacks',async()=>{
 const llamadas=conCuenta({phone:'',cedula:'1',client_identity_status:'verified'});const c=conversar(motor,flujo,ctxDe(visitante));
 await c.abre('Publicar una solicitud de un plomero en Escazú para arreglar una fuga en el baño, para hoy');
 assert.equal(c.ultima.kind,'confirm');assert.equal(c.ultima.card.pideSesion,true);
 assert.equal((await c.confirma(registry)).ok,false);assert.equal(llamadas.rutas.length,0);
 c.ctx.user=cliente;await c.dice('');assert.match(c.ultima.text,/fotos/);
 await c.dice('omitir');assert.match(c.ultima.text,/WhatsApp/);
 await c.dice('2222-3333');assert.match(c.ultima.text,/fijo/);
 await c.dice('8888 7777');assert.equal(c.ultima.kind,'confirm');assert.equal(c.ultima.card.pideSesion,undefined);
});
test('without a verified ID: nothing is posted and the form opens already filled',async()=>{
 const llamadas=conCuenta({phone:'88887777',client_identity_status:'unverified'});const c=conversar(motor,flujo,ctxDe(cliente));
 await c.abre('Publicar una solicitud de un plomero en Escazú para arreglar una fuga en el baño, para hoy');await c.dice('omitir');
 const r=await c.confirma(registry);assert.equal(r.ok,false);assert.equal(llamadas.rutas.length,0);
 assert.match(r.href,/publicar-solicitud\?borrador=1/);assert.equal(r.borrador.datos.form.cantonId,'sj-es');assert.equal(r.borrador.datos.respuestas.issue,'leak');
});
test('model: its words are read with the same rules; made up facts are dropped; unavailable = it keeps asking',async()=>{
 conCuenta();
 const r=await proponer('crear_solicitud',{servicio:'fontanero',zona:'Escazú',detalle:''},ctxDe(cliente));assert.equal(r.kind,'question');assert.equal(r.flujo.estado.datos.servicio,'plomeria');assert.equal(r.flujo.estado.datos.zona,'canton:sj-es');
 const largo='quiero publicar una solicitud, es que tengo un problema grande en la casa de mi mamá';
 const inventa=conversar(motor,flujo,ctxDe(cliente),{extraer:async()=>({servicio:'plomería',zona:'Cartago'})});
 await inventa.abre(largo);assert.equal(inventa.estado.datos.servicio,undefined);assert.equal(inventa.estado.datos.zona,undefined);
 const caido=conversar(motor,flujo,ctxDe(cliente),{extraer:async()=>{throw Error('x');}});
 await caido.abre(largo);assert.equal(caido.ultima.kind,'question');
});
test('restaurants and shops take no requests',async()=>{
 conCuenta();const c=conversar(motor,flujo,ctxDe(cliente));await c.abre('publicar una solicitud',{servicio:'restaurantes_comida'});
 assert.equal(c.ultima.kind,'answer');assert.match(c.ultima.href,/servicios/);
});
test('the description keeps the words, without the place and the date that are answers of their own',async()=>{
 const {detalleDicho}=await import(src+'lib/asistente/flujos/crear_solicitud.ts');
 assert.equal(detalleDicho('Publicar una solicitud de un plomero en Alajuela para arreglar una fuga en el baño, para hoy'),'Un plomero para arreglar una fuga en el baño');
 assert.equal(detalleDicho('Post a request for a plumber in Escazu to fix a leak in the bathroom this week'),'A plumber to fix a leak in the bathroom');
});
