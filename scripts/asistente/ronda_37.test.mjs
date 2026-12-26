// Run: node --test scripts/asistente/ronda_37.test.mjs
// The owner of a business asks the assistant: only what they manage right now, and always the button to the screen. No model, no database.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
process.env.NEXT_PUBLIC_DIR_ENABLED='true';process.env.DIR_ENABLED='true';process.env.PRO_ENABLED='true';process.env.ASISTENTE_COTIZACIONES='on';process.env.ASISTENTE_FLUJOS='';
const {rutaLocal}=await import('./_ruta-local.mjs');
const ruta=await rutaLocal({guiada:true,ia:async()=>{ruta.contadas++;throw new Error('no model here');}});ruta.contadas=0;
const N=await import('./_negocios.mjs'),{sinIdioma}=await import('./_destinos.mjs');
const log=console.log;console.log=(...a)=>/^\[(?:asistente|ai-assistant)\]/.test(String(a[0]))?undefined:log(...a);console.warn=console.error=()=>{};
const dice=(q,t,{l='es',c='publico',cambios}={})=>N.conNegocio(q,()=>N.preguntar(ruta,{t,l,c}),cambios),todo=r=>JSON.stringify(r.replies),AJENOS=/hotel-brisas|Hotel Brisas|ferreteria-el-clavo|El Clavo/;
const reserva=JSON.parse(readFileSync(new URL('preguntas/ronda37-reserva.json',import.meta.url),'utf8')).preguntas;

test('80 preguntas de dueños y su reserva: el botón a la pantalla de ese negocio, sin el modelo',async()=>{
 const mal=[];
 for(const p of [...N.PREGUNTAS,...reserva]){
  const r=await N.conNegocio(p.q,()=>N.preguntar(ruta,p)),h=N.destinosDe(r)[0]??'';
  assert.equal(r.estado,200,p.t);assert.ok(h,`sin salida: ${p.t}`);
  if(p.m)continue;
  if(r.modelo||!new RegExp(p.e).test(sinIdioma(h))||(p.l==='en')!==h.startsWith('/en/'))mal.push(`${p.q} "${p.t}" => ${h}`);
 }
 assert.deepEqual(mal,[]);
});
test('solo los negocios de la cuenta de la sesión: otra cuenta, un administrador retirado, una cuenta bloqueada y sin sesión',async()=>{
 const FRASES=['cambiar el menú de mi restaurante','contestar reseñas','ver las estadísticas de mi negocio','cambiar el horario del hotel brisas','subir fotos a la ferretería el clavo','quiero borrar mi negocio','mi negocio no aparece'];
 for(const t of FRASES){
  for(const q of ['soda','encargado'])assert.doesNotMatch(todo(await dice(q,t)),AJENOS,`${q}: ${t}`);
  for(const q of ['visita','cliente','pro','retirado','bloqueada'])assert.doesNotMatch(todo(await dice(q,t)),/lugar=|soda-la-esquina|hotel-brisas|Hotel Brisas|El Clavo/,`${q}: ${t}`);
 }
});
test('se lee en cada mensaje: retirada entre uno y otro, la cuenta ya no lo ve; cada consulta lleva su propia cuenta',async()=>{
 const t='cambiar el menú';
 assert.match(todo(await dice('encargado',t)),/menu\?lugar=soda-la-esquina/);
 assert.doesNotMatch(todo(await dice('encargado',t,{cambios:{encargado:{managers:[{place_id:'p1',role:'manager',status:'revoked'}]}}})),/lugar=/);
 N.consultas.length=0;await dice('soda',t);
 const de=N.consultas.filter(([tabla,col])=>tabla==='dir_place_managers'&&col==='user_id').map(x=>x[2]);
 assert.deepEqual(de,[N.idDe('soda')]);
 assert.ok(N.consultas.some(([tabla,col,v])=>tabla==='dir_place_managers'&&col==='status'&&v==='active'));
});
test('el dueño y el encargado reciben el mismo botón; quitar a alguien o cerrar el negocio va siempre a soporte',async()=>{
 for(const q of ['soda','encargado'])for(const t of ['quitar a un administrador de mi negocio','quiero borrar mi negocio']){const r=await dice(q,t);assert.deepEqual(N.destinosDe(r),['/soporte'],t);}
 assert.deepEqual(N.destinosDe(await dice('soda','cambiar el horario')),N.destinosDe(await dice('encargado','cambiar el horario')));
});
test('un reclamo en revisión no da nada que cambiar; el borrador pide verificarse',async()=>{
 for(const q of ['reclamo','codigo'])for(const t of ['cambiar el menú de mi restaurante','en qué va mi reclamo']){const r=await dice(q,t);assert.deepEqual(N.destinosDe(r),['/dashboard/negocio'],t);assert.match(r.replies[0].text,/todavía no lo administra/);}
 assert.match((await dice('borrador','subir fotos a mi negocio')).replies[0].text,/pendiente de verificación/);
});
test('Mi negocio (panel): sin acceso de administrador nadie recibe sus pantallas, aunque escriba el contexto a mano',async()=>{
 for(const q of ['visita','cliente','pro','soda','sinCodigo'])for(const t of ['agendar una cita con Ana','quién me debe plata','agregar un cliente'])assert.doesNotMatch(todo(await dice(q,t,{c:'negocio'})),/tab=pro_|nueva=1/,`${q}: ${t}`);
 assert.match(todo(await dice('admin','agendar una cita con Ana',{c:'negocio'})),/tab=pro_agenda&nueva=1/);
});
const TARJETAS=[['crear_cliente',{nombre:'Juan Pérez',telefono:'8888-1234',correo:''}],['crear_cita',{cliente:'Juan',fecha:'2026-12-27',hora:'15:00',motivo:'Visita'}],['crear_tarea',{referencia:'Juan',titulo:'Cobrar',fecha:'',hora:''}]];
const confirmar=(q,[tool,input],cambios)=>N.conNegocio(q,async()=>{const r=await ruta.pedir({action:'confirm',card:{tool,input},locale:'es',platform:'web',context:{contexto:'negocio'}});return {estado:r.status,...await r.json()};},cambios);
test('una tarjeta de antes no guarda nada: a quien tiene acceso le da la herramienta vacía y a los demás los rechaza sin enlace',async()=>{
 for(const c of TARJETAS){
  const suya=await confirmar('admin',c);assert.equal(suya.ok,false);assert.match(suya.href,/^\/dashboard\/profesional\?tab=pro_/);assert.doesNotMatch(suya.href,/Juan|8888/);
  for(const q of ['visita','cliente','pro','soda','sinCodigo']){const r=await confirmar(q,c);assert.equal(r.ok,false,q);assert.ok(!r.href,q);}
 }
});
test('con los formularios del chat encendidos, confirmar vuelve a revisar el permiso: quien lo perdió no guarda (las tablas fallan si se escribe)',async()=>{
 process.env.ASISTENTE_FLUJOS='on';
 try{for(const c of TARJETAS){
  for(const q of ['visita','cliente','pro','soda','sinCodigo'])assert.equal((await confirmar(q,c)).ok,false,q);
  for(const cambio of [{role:'user'},{is_disabled:true}]){const r=await confirmar('admin',c,{admin:cambio});assert.equal(r.ok,false);assert.equal(r.error,'No tiene acceso a esta acción.');}
 }}finally{process.env.ASISTENTE_FLUJOS='';}
});
test('buscar un lugar o a quien haga algo sigue siendo una búsqueda, también para quien administra uno',async()=>{
 const NO=['busco un restaurante con menú vegetariano','un hotel en Jacó con buenas reseñas','necesito alguien que me diseñe el menú','ocupo un fotógrafo para mi restaurante','necesito un electricista para mi soda','quiero reservar una mesa en un restaurante','cuánto cuesta un rótulo para mi negocio','publicar un empleo de administrador','quiero dejar una reseña de un restaurante','find a restaurant with live music'];
 for(const q of ['soda','visita'])for(const t of NO)assert.doesNotMatch(todo(await dice(q,t)),/dashboard\/negocio/,`${q}: ${t}`);
});
test('lo que no se entiende en Mi negocio termina en sus herramientas, nunca en un error',async()=>{
 for(const t of ['asdf qwer','lo de siempre para don Carlos'])for(const si of [true,false]){
  globalThis.__asistente.consentimiento=si;const r=await dice('admin',t,{c:'negocio'});globalThis.__asistente.consentimiento=false;
  assert.equal(r.estado,200);assert.ok(N.destinosDe(r).includes('/dashboard/profesional?tab=pro_tools'),t);if(!si)assert.equal(r.modelo,0);
 }
});
test('un puesto de asistente o ayudante es un empleo, no una solicitud',async()=>{
 for(const [t,l] of [['Post a job for a plumbing assistant','en'],['post a job for a kitchen helper','en'],['Publicar un empleo de ayudante de plomería','es']])assert.match(N.destinosDe(await dice('visita',t,{l}))[0],/\/empleos\/publicar$/,t);
 assert.match(N.destinosDe(await dice('visita','publicar un trabajo de pintura'))[0],/\/publicar-solicitud$/);
});
