// Run: node --test scripts/asistente/ronda_38.test.mjs
// Customers who use the words of an owner: they get the search, or both ways out, never only a screen of a business. No model, no database.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
process.env.NEXT_PUBLIC_DIR_ENABLED='true';process.env.DIR_ENABLED='true';process.env.PRO_ENABLED='true';process.env.ASISTENTE_COTIZACIONES='on';process.env.ASISTENTE_FLUJOS='';
const {rutaLocal}=await import('./_ruta-local.mjs');
const ruta=await rutaLocal({guiada:true,ia:async()=>{ruta.contadas++;throw new Error('no model here');}});ruta.contadas=0;
const N=await import('./_negocios.mjs'),{cargar}=await import('./_carga.mjs');
const log=console.log;console.log=(...a)=>/^\[(?:asistente|ai-assistant)\]/.test(String(a[0]))?undefined:log(...a);console.warn=console.error=()=>{};
const dice=(q,t,l='es')=>N.conNegocio(q,()=>N.preguntar(ruta,{t,l,c:'publico'}));
const DE_DUENO=/\/dashboard\/negocio|tab=statistics|tab=photos|"\/(?:en\/)?negocios\/(?:soda-la-esquina|hotel-brisas|ferreteria-el-clavo)"|Quitar un negocio de ContrataCR|Taking a business off|Agregar o quitar a quien|Adding or removing somebody/;
const otra=r=>r.replies.flatMap(x=>x.followUps??[]).find(f=>/^(?:Busco|Looking for): /.test(f.text));
const {preguntas}=JSON.parse(readFileSync(new URL('preguntas/ronda38-clientes.json',import.meta.url),'utf8'));

for(const quienes of [['visita','pro','reclamo'],['soda','dos','tienda']])test(`276 mensajes de clientes como ${quienes.join(', ')}: la búsqueda, o las dos salidas`,async()=>{
 const mal=[];
 for(const q of quienes)for(const {t,l} of preguntas){
  // Their own photo, statistics and visits are theirs to ask.
  if(/mi foto de perfil|quien vio mi perfil/.test(t))continue;
  const r=await dice(q,t,l);assert.equal(r.estado,200,t);
  if(!DE_DUENO.test(JSON.stringify(r.replies)))continue;
  const f=otra(r);if(!f||q==='visita'){mal.push(`${q}: ${t}`);continue;}
  // The other way out never comes back to the same screen.
  const s=await dice(q,f.text,l);if(DE_DUENO.test(JSON.stringify(s.replies)))mal.push(`${q}: ${f.text}`);
 }
 assert.deepEqual(mal,[]);
});
test('quien dice que es suyo, o da la orden, recibe su pantalla sin preguntas de más',async()=>{
 for(const [q,t] of [['soda','cambiar el horario'],['soda','cambiar numero de whatsapp de la soda'],['soda','ya no abrimos los lunes'],['soda','agregar platillos'],['dos','ver las reseñas del hotel brisas'],['soda','vendimos la soda'],['tienda','poner una promocion en la tienda']]){
  const r=await dice(q,t);assert.match(JSON.stringify(r.replies),DE_DUENO,t);assert.ok(!otra(r),t);
 }
});
test('un tipo de negocio que la cuenta no administra se busca: "las reseñas del hotel" de quien tiene una soda',async()=>{
 for(const t of ['ver las reseñas del hotel','cambiar la reserva del hotel','el horario de la farmacia está mal'])assert.doesNotMatch(JSON.stringify((await dice('soda',t)).replies),DE_DUENO,t);
 assert.ok(otra(await dice('dos','ver las reseñas del hotel')));
});
test('fotos, menú, horario o precios DE un tipo de negocio es ese tipo de negocio, sin el modelo; hacer las fotos es fotografía',async()=>{
 const LUGAR=[['fotos de restaurantes en Heredia','es','restaurantes'],['menú de sodas en Heredia','es','restaurantes'],['horario de farmacias en Heredia','es','farmacias'],['precios de hoteles en Heredia','es','hospedaje'],['quiero ver fotos y precios de cabinas','es','hospedaje'],
  ['photos of restaurants in Heredia','en','restaurantes'],['restaurant menus in Heredia','en','restaurantes'],['pharmacy hours in Heredia','en','farmacias'],['hotel prices in Heredia','en','hospedaje'],['pictures of gyms in Heredia','en','gimnasios']];
 for(const [t,l,s] of LUGAR){const r=await dice('visita',t,l);assert.equal(r.modelo,0,t);assert.match(N.destinosDe(r)[0]??'',new RegExp(`/${s}`),t);}
 for(const [t,l] of [['fotógrafo para mi restaurante','es'],['fotógrafo de restaurantes','es'],['photographer for my restaurant','en']])assert.match(N.destinosDe(await dice('visita',t,l))[0]??'',/fotografia/,t);
 // Theirs, since round 39: the photos are what is looked for, and the business is set aside.
 for(const [t,l] of [['fotos de mi restaurante','es'],['photos of our hotel','en']])assert.match(N.destinosDe(await dice('visita',t,l))[0]??'',/fotografia/,t);
 const {sinCondiciones}=await cargar(new URL('../../',import.meta.url),{})('lib/asistente/condiciones.ts');
 for(const t of ['tomar fotos de un restaurante','fotos de boda','diseño de menús de restaurante','take pictures of a hotel'])assert.equal(sinCondiciones(t),t);
});
const raiz=new URL('../../',import.meta.url);
test('el reclamo a medias: solo quien lo abrió vuelve al código; ni otra cuenta, ni uno en revisión, ni uno cerrado',async()=>{
 const {claimToFinish}=await cargar(raiz,{'./d1/claims':'export const openClaimsFromCopy=async()=>null;'})('lib/directory/open-claims.ts');
 const c=(id,claimant_id,method,status,place_id='p1')=>({id,claimant_id,method,status,place_id}),T={dir_places:[{id:'p1',slug:'soda'},{id:'p2',slug:'hotel'}],
  dir_place_claims:[c('a','ana','email_listed','code_sent'),c('b','beto','document_review','open'),c('d','dora','email_domain','rejected'),c('e','eva','email_domain','open','p2')]};
 const db={from:t=>{const f=[],q={select:()=>q,limit:()=>q,eq:(k,v)=>(f.push(r=>r[k]===v),q),in:(k,v)=>(f.push(r=>v.includes(r[k])),q),maybeSingle:async()=>({data:T[t].find(r=>f.every(x=>x(r)))??null,error:null})};return q;}};
 assert.deepEqual(await claimToFinish(db,'ana','soda'),{claimId:'a',method:'email_listed'});
 assert.deepEqual(await claimToFinish(db,'eva','hotel'),{claimId:'e',method:'email_domain'});
 for(const [quien,slug] of [['beto','soda'],['dora','soda'],['eva','soda'],['ana','hotel'],['ana','no-existe']])assert.equal(await claimToFinish(db,quien,slug),null,quien);
 assert.equal(await claimToFinish({from:()=>{throw Error('down');}},'ana','soda'),null);
});
test('el aviso de una reserva abre las Reservas de ese negocio, también los guardados antes',async()=>{
 const {notificationActionHref,notificationPushHref}=await cargar(raiz,{})('lib/notification-link.ts');
 const de=(link,place_slug='hotel-brisas')=>({type:'dir_reservation_received',data:{link,place_slug}}),va='/dashboard/negocio/reservas?lugar=hotel-brisas';
 for(const n of [de('/dashboard/negocio/reservas'),de(va)]){assert.equal(notificationActionHref(n,undefined,'es'),va);assert.equal(notificationActionHref(n,undefined,'en'),'/en'+va);assert.equal(notificationPushHref(n,'es'),va);}
 assert.equal(notificationActionHref({type:'dir_reservation_received',data:{link:'/dashboard/negocio/reservas'}},undefined,'es'),'/dashboard/negocio/reservas');
 const {notifyReservationReceived}=await cargar(raiz,{'@/lib/supabase/admin':'export const createAdminClient=()=>null;'})('lib/directory/owner-notices.ts');
 let filas=[];const db={from:t=>{const q={select:()=>q,eq:()=>q,maybeSingle:async()=>({data:{id:'p2',name:'Hotel Brisas'}}),then:(ok,no)=>Promise.resolve({data:[{user_id:'u1'}]}).then(ok,no),upsert:r=>{filas=[r].flat();return {select:async()=>({data:[]})};}};return q;}};
 await notifyReservationReceived(db,{slug:'hotel-brisas',reservationId:'r1',waitlist:false});
 assert.equal(filas[0].data.link,va);
});
