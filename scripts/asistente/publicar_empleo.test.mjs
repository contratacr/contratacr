// node --test scripts/asistente/publicar_empleo.test.mjs — post a job in the chat (src/lib/asistente/flujos/publicar_empleo.ts).
import test from 'node:test';
import assert from 'node:assert/strict';
import {applyConfirmed,conServidor,dbFalsa,ctxDe,cliente,pro,visitante} from './_crear-helpers.mjs';
import {conversar,valorDe} from './_flujos.mjs';
const src=new URL('../../src/',import.meta.url).href;
const motor=await import(src+'lib/asistente/flujos/motor.ts'),{getFlujo}=await import(src+'lib/asistente/flujos/registro.ts');
const flujo=getFlujo('publicar_empleo'),registry={applyConfirmed};
const detalle='Atender mesas y caja en una soda familiar, de lunes a sábado de 7 a 3.';
const conPro=(status='published')=>conServidor({db:dbFalsa({userId:pro.id,tablas:{professionals:{id:'pro-1'}}}),ruta:()=>({ok:true,status:200,data:{id:'j-2',status}})});
const conCliente=(empresa={display_name:'Soda La Esquina',whatsapp:'88881234'},ruta=()=>({ok:true,status:200,data:{id:'j-1',status:'pending_review',enRevision:true}}))=>conServidor({db:dbFalsa({userId:cliente.id,rpc:{my_employer_profile:empresa},tablas:{profiles:{}}}),ruta});
const todo='Publicar un empleo de salonera en Grecia, presencial, tiempo completo, sin experiencia, 350 mil al mes';

test('professional: everything in one message, only the description is left; published right away',async()=>{
 const ll=conPro();const c=conversar(motor,flujo,ctxDe(pro));
 await c.abre(todo);assert.match(c.ultima.text,/requisitos/);
 await c.dice(detalle);assert.equal(c.ultima.kind,'confirm');assert.equal(c.ultima.card.confirmLabel,'Publicar');
 assert.equal(valorDe(c.ultima,'Puesto'),'Salonera');assert.match(valorDe(c.ultima,'Lugar'),/^Grecia/);assert.match(valorDe(c.ultima,'Salario'),/350/);assert.equal(valorDe(c.ultima,'Se paga'),'Por mes');
 assert.equal(ll.rutas.length,0);
 const r=await c.confirma(registry);assert.equal(r.ok,true);assert.equal(r.href,'/empleos/j-2');
 const b=ll.rutas[0].body;assert.equal(ll.rutas[0].path,'/api/jobs/posts');
 assert.deepEqual([b.employer_id,b.employment_type,b.workplace_type,b.experience_level,b.salary_min,b.salary_max,b.salary_period,b.openings,b.currency],['pro-1','full_time','onsite','any',350000,null,'monthly',1,'CRC']);
 assert.equal(b.employer_name,undefined);
});
test('client: name and WhatsApp of the account, sent for review',async()=>{
 const ll=conCliente();const c=conversar(motor,flujo,ctxDe(cliente));await c.abre(todo);await c.dice(detalle);
 assert.equal(c.ultima.card.confirmLabel,'Enviar a revisión');assert.match(valorDe(c.ultima,'Al confirmar'),/revisa/);
 const r=await c.confirma(registry);assert.equal(r.href,'/empleos/mis-empleos');
 const b=ll.rutas[0].body;assert.deepEqual([b.employer_id,b.employer_name,b.contact_whatsapp],[undefined,'Soda La Esquina','88881234']);
});
for(const [locale,pasos] of [['es',['publicar un empleo','chofer','presencial','Heredia','medio tiempo','2 años o más','300 a 400 mil','por mes','Repartir pedidos en moto con licencia al día, de lunes a viernes.']],['en',['post a job','driver','on site','Heredia','part time','2 years or more','300,000 to 400,000','per month','Deliver orders by motorcycle with a valid licence, Monday to Friday.']]])test(`step by step (${locale})`,async()=>{
 conPro();const c=conversar(motor,flujo,ctxDe(pro,{locale}));await c.abre(pasos[0]);
 for(const p of pasos.slice(1)){assert.equal(c.ultima.kind,'question',p);if(locale==='en')assert.doesNotMatch([c.ultima.text,...c.ultima.chips.map(x=>x.label)].join(' ').replace(/San José|Limón/g,''),/[¿ñáéíóú]/);await c.dice(p);}
 assert.equal(c.ultima.kind,'confirm');assert.equal(c.estado.datos.salario,'300000-400000');assert.equal(c.estado.datos.experiencia,'two_plus');
});
test('correction, quiet fields, question in the middle, cancel',async()=>{
 conPro();const c=conversar(motor,flujo,ctxDe(pro));await c.abre(todo);await c.dice(detalle);
 await c.dice('cambiar salario a 400 mil');assert.match(valorDe(c.ultima,'Salario'),/400/);
 await c.dice('cambiar plazas a 3');assert.equal(valorDe(c.ultima,'Plazas'),'3');
 await c.dice('cambiar modalidad a remoto');assert.equal(valorDe(c.ultima,'Lugar'),undefined);
 assert.equal((await c.dice('¿cuánto cuesta publicar?')).via,'duda');
 assert.equal((await c.dice('cancelar')).via,'cancelado');
});
test('no session: summary, sign in, then what the account lacks',async()=>{
 const ll=conCliente(null);const c=conversar(motor,flujo,ctxDe(visitante));await c.abre(todo);await c.dice(detalle);
 assert.equal(c.ultima.card.pideSesion,true);assert.equal((await c.confirma(registry)).ok,false);assert.equal(ll.rutas.length,0);
 c.ctx.user=cliente;await c.dice('');assert.match(c.ultima.text,/nombre de quién/);await c.dice('Soda La Esquina');assert.match(c.ultima.text,/WhatsApp/);
 await c.dice('8888-1234');assert.equal(c.ultima.kind,'confirm');
});
test('short description, model unavailable and an error of the route',async()=>{
 conCliente(undefined,()=>({ok:false,status:400,data:{error:'Revise la información.'}}));
 const c=conversar(motor,flujo,ctxDe(cliente),{extraer:async()=>{throw Error('x');}});await c.abre(todo);
 await c.dice('Salonera.');assert.equal(c.ultima.kind,'question');await c.dice(detalle);
 const r=await c.confirma(registry);assert.equal(r.ok,false);assert.match(r.error,/Revise la información/);
});
