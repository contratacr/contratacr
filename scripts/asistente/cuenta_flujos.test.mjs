// Run: node --test scripts/asistente/cuenta_flujos.test.mjs
// Account tasks in the chat: prices, services, hours, areas, proposals, support and favorites. Nothing is written before «Confirmar».
import test from 'node:test';
import assert from 'node:assert/strict';
import {getTool,proponer,applyConfirmed,conServidor,ctxDe,cliente,pro} from './_crear-helpers.mjs';
import {conversar,hoy,valorDe} from './_flujos.mjs';
const src=new URL('../../src/lib/asistente/',import.meta.url).href;
const motor=await import(src+'flujos/motor.ts'),{getFlujo,flujoDe}=await import(src+'flujos/registro.ts'),{decidir}=await import(src+'decidir.ts');
const {cuenta}=await import(src+'flujos/cuenta/servidor.ts'),{leerDias,semanaCon}=await import(src+'flujos/cuenta/horario-texto.ts');
const Z=await import(new URL('../../src/lib/professionals/zonas-de-atencion.ts',import.meta.url).href);
const registry={applyConfirmed};
const ctx=(user=pro,extra={})=>({...ctxDe(user,extra),today:hoy});

/** The account: what it has, and every write. */
function perfil(o={}){
 const w={ficha:[],horario:[],favorito:[]};
 const ficha={id:'pro-1',professions:['electricidad','pintura'],services:[{id:'svc_e',category:'electricidad',priceAmount:30000,priceType:'por_hora',price:'₡30.000 /hora I.V.A.I.',years:5,months:0,startedAt:'2021-12',active:false,imageUrl:'x.jpg'},{id:'svc_p',category:'pintura',priceType:'a_convenir',years:2}],
  ubicacion:{workplaces:[{id:'w1',name:'Escazú, San José',address:'',level:'canton',provinciaId:'sj',cantonId:'sj-es',homeService:true}],provincia_id:'sj',canton_id:'sj-es',videoconsulta:false,coverage_country:false},...o.ficha};
 cuenta.ficha=async c=>c.user?.isProfessional?ficha:null;
 cuenta.guardarFicha=async(id,cambios)=>{w.ficha.push({id,...cambios});return !o.falla;};
 cuenta.horario=async()=>o.horario===undefined?{revision:3,weekly:[{weekday:1,start:'08:00',end:'17:00'},{weekday:6,start:'08:00',end:'12:00'}],closedDates:['2026-12-25'],specialHours:[]}:o.horario;
 cuenta.guardarHorario=async h=>{w.horario.push(h);return o.respuesta??{ok:true,status:200,data:{}};};
 return w;
}
const abre=async(id,texto,c,datos)=>{const x=conversar(motor,getFlujo(id),c);await x.abre(texto,datos);return x;};

test('price: everything in one message, summary with the current one, saves only on confirm',async()=>{
 const w=perfil(),x=await abre('cambiar_precio','Cambiar el precio de electricidad a 35 mil',ctx());
 assert.equal(x.ultima.kind,'confirm');assert.match(valorDe(x.ultima,'Precio nuevo'),/^Desde ₡35\.000 \/hora/);assert.match(valorDe(x.ultima,'Precio actual'),/30\.000/);assert.equal(w.ficha.length,0);
 const r=await x.confirma(registry);assert.equal(r.ok,true);
 const [s,otro]=w.ficha[0].services;assert.equal(s.id,'svc_e');assert.equal(s.priceAmount,35000);assert.equal(s.priceType,'por_hora');assert.equal(s.active,false,'state kept');assert.equal(s.imageUrl,'x.jpg');assert.equal(s.years,5);assert.equal(otro.id,'svc_p');
 assert.deepEqual(w.ficha[0].professions,['electricidad','pintura']);
});
test('price: step by step, consult price, correction and cancel',async()=>{
 const w=perfil(),x=await abre('cambiar_precio','Quiero cambiar mis precios',ctx());
 assert.deepEqual(x.ultima.chips.map(c=>c.label),['Electricidad','Pintura']);
 await x.dice('Pintura');assert.match(x.ultima.text,/Desde qué precio/);await x.dice('Consultar precio');assert.equal(valorDe(x.ultima,'Precio nuevo'),'Consultar precio');
 await x.dice('Cambiar precio a 80 mil');assert.match(valorDe(x.ultima,'Precio nuevo'),/80\.000/);
 assert.equal((await x.dice('cancelar')).via,'cancelado');assert.equal(w.ficha.length,0);
});
test('price: in English, without a session and without a profile',async()=>{
 perfil();const x=await abre('cambiar_precio','Change the price of electrical work to 40,000 per hour',ctx(pro,{locale:'en'}));
 assert.equal(x.ultima.kind,'confirm');assert.match(valorDe(x.ultima,'New price'),/^From ₡40,000 \/hour/);
 const v=await abre('cambiar_precio','Cambiar mis precios',ctx(null));assert.equal(v.ultima.kind,'answer');assert.match(v.ultima.href,/\/login\?redirect=/);
 assert.match((await abre('cambiar_horario','Cambiar mi horario',ctx(cliente))).ultima.href,/registro\/profesional$/);
 assert.equal((await applyConfirmed({tool:'cambiar_precio',input:{datos:{servicio:'electricidad',precio:'1000'}}},ctx(cliente))).ok,false);
});
test('add a service: asks what the form requires; experience and price are read as people say them',async()=>{
 const w=perfil(),x=await abre('agregar_servicio','Quiero agregar un servicio',ctx());
 assert.match(x.ultima.text,/Qué servicio/);await x.dice('plomería');await x.dice('25 mil');assert.match(x.ultima.text,/por hora o por el trabajo/);await x.dice('Por trabajo');
 assert.match(x.ultima.text,/experiencia/);await x.dice('mucha');assert.match(x.ultima.text,/5 años/);await x.dice('3 años');await x.dice('Omitir');
 assert.equal(valorDe(x.ultima,'Experiencia'),'3 años');assert.match(valorDe(x.ultima,'Precio'),/Desde ₡25\.000/);assert.equal(w.ficha.length,0);
 assert.equal((await x.confirma(registry)).ok,true);const s=w.ficha[0].services.at(-1);
 assert.deepEqual([s.category,s.priceAmount,s.priceType,s.years,s.startedAt,s.active],['plomeria',25000,'por_proyecto',3,'2023-12',true]);assert.deepEqual(w.ficha[0].professions,['electricidad','pintura','plomeria']);assert.equal(w.ficha[0].services.length,3);
});
test('add a service: the words of the model work too, and an existing one is updated',async()=>{
 const w=perfil(),r=await proponer('agregar_servicio',{servicio:'electricista',precio:'28 mil',unidad:'la hora',experiencia:'',descripcion:''},ctx());
 assert.equal(r.kind,'question');assert.match(r.text,/descripción/);
 const x=await abre('agregar_servicio','Agregar electricidad a mis servicios, 28 mil la hora',ctx());await x.dice('Omitir');
 assert.match(valorDe(x.ultima,'Al confirmar'),/Ya ofrece/);await x.confirma(registry);assert.equal(w.ficha[0].services.length,2);assert.equal(w.ficha[0].services[0].id,'svc_e');assert.equal(w.ficha[0].services[0].startedAt,'2021-12');
});
test('hours: how people say them',()=>{
 const d=(t)=>{const m=leerDias(t);return m&&[...m].sort((a,b)=>a[0]-b[0]).map(([n,f])=>`${n} ${f.map(x=>`${x.start}-${x.end}`).join('+')||'x'}`).join(', ');};
 assert.equal(d('lunes a miércoles de 8 a 12 y de 1 a 5, domingo cerrado'),'1 08:00-12:00+13:00-17:00, 2 08:00-12:00+13:00-17:00, 3 08:00-12:00+13:00-17:00, 7 x');
 assert.equal(d('de 8 a 5 los lunes y de 8 a 12 los sábados'),'1 08:00-17:00, 6 08:00-12:00');
 assert.equal(d('Friday 9am to 6:30pm, Saturday 9 to noon'),'5 09:00-18:30, 6 09:00-12:00');
 assert.equal(d('viernes de 6 a 10 de la noche'),'5 18:00-22:00');assert.equal(d('cierro los domingos'),'7 x');
 assert.equal(d('lunes de 8 a 5 y cerrado los domingos'),'1 08:00-17:00, 7 x');
 for(const t of ['de 8 a 5','lunes a viernes','lunes de 8:10 a 5','lunes 8','cierro los domingos, lunes a viernes de 8 a 5'])assert.equal(d(t),null,t);
 assert.equal(semanaCon([{weekday:1,start:'08:00',end:'17:00'}],leerDias('sábado de 8 a 12')).length,2,'the other days stay');
 assert.equal(semanaCon([{weekday:7,start:'08:00',end:'17:00'}],leerDias('lunes a viernes de 8 a 5')).length,5,'a whole week replaces');
});
test('hours: only the day that changes, the whole week in the summary, days off kept and the revision sent',async()=>{
 const w=perfil(),x=await abre('cambiar_horario','Cambiar mi horario',ctx());assert.equal(x.ultima.chips.length,3);
 await x.dice('no sé');assert.match(x.ultima.text,/No entendí el horario/);await x.dice('sábado cerrado');
 assert.match(valorDe(x.ultima,'Horario'),/Lunes: 8 am a 5 pm/);assert.match(valorDe(x.ultima,'Horario'),/Martes a domingo: Cerrado/);assert.match(valorDe(x.ultima,'Horario actual'),/Sábado: 8 am a 12 pm/);
 await x.dice('martes de 9 a 6');assert.match(valorDe(x.ultima,'Horario'),/Martes: 9 am a 6 pm/);assert.equal(w.horario.length,0);
 assert.equal((await x.confirma(registry)).ok,true);
 assert.deepEqual(w.horario[0],{revision:3,weekly:[{weekday:1,start:'08:00',end:'17:00'},{weekday:2,start:'09:00',end:'18:00'}],closedDates:['2026-12-25'],specialHours:[]});
});
test('hours: changed in another window, unavailable, and in English',async()=>{
 perfil({respuesta:{ok:false,status:409,data:{}}});const x=await abre('cambiar_horario','My hours are Monday to Friday from 8 to 5',ctx(pro,{locale:'en'}));
 assert.equal(x.ultima.kind,'confirm');assert.match(valorDe(x.ultima,'Hours'),/Monday to Friday: 8 am to 5 pm/);
 const r=await x.confirma(registry);assert.equal(r.ok,false);assert.match(r.error,/another window/);assert.equal(r.siguiente.kind,'question');
 perfil({horario:null});assert.equal((await abre('cambiar_horario','Cambiar mi horario',ctx())).ultima.kind,'answer');
});
test('areas: add several, one unknown place is named, remove, and never without any',async()=>{
 const w=perfil(),x=await abre('cambiar_zonas','Agregar una zona',ctx());assert.match(x.ultima.text,/cantones o provincias/);
 await x.dice('Santa Ana y Zxqvw');assert.match(x.ultima.text,/No reconocí "Zxqvw"/);await x.dice('Santa Ana y toda la provincia de Heredia');
 assert.equal(valorDe(x.ultima,'Sus zonas quedan'),'Escazú, San José\nSanta Ana, San José\nToda la provincia de Heredia');assert.equal(valorDe(x.ultima,'Se quita'),undefined);assert.equal(w.ficha.length,0);
 assert.equal((await x.confirma(registry)).ok,true);const c=w.ficha[0];
 assert.deepEqual(c.search_cantones,['sj-es','sj-sa']);assert.deepEqual(c.coverage_provincias,['he']);assert.equal(c.provincia_id,'sj');assert.equal(c.canton_id,'sj-es');assert.equal(c.workplaces.length,3);
 const y=await abre('cambiar_zonas','Quitar una zona',ctx());assert.deepEqual(y.ultima.chips.map(c=>c.label),['Escazú, San José']);
 await y.dice('Escazú, San José');assert.equal(y.ultima.kind,'answer');assert.match(y.ultima.text,/al menos una zona/);
});
test('areas: replace all, the whole country with its base, in English',async()=>{
 const w=perfil(),x=await abre('cambiar_zonas','Change my areas to Santa Ana',ctx(pro,{locale:'en'}));
 assert.equal(valorDe(x.ultima,'Your areas will be'),'Santa Ana, San José');assert.equal(valorDe(x.ultima,'Removed'),'Escazú, San José');
 await x.confirma(registry);assert.deepEqual(w.ficha[0].search_cantones,['sj-sa']);
 const p=perfil(),y=await abre('cambiar_zonas','cambiar mis zonas a todo Costa Rica',ctx());
 assert.equal(valorDe(y.ultima,'Trabaja desde'),'Escazú, San José','from the profile');await y.confirma(registry);
 assert.equal(p.ficha[0].coverage_country,true);assert.equal(p.ficha[0].canton_id,'sj-es');
});
test('areas: the columns are the ones Mi perfil saves',()=>{
 const fijo={id:'l',name:'Taller',address:'x',lat:9.9,lng:-84.1,provinciaId:'sj',cantonId:'sj-es',homeService:false,receivesClients:true};
 const c=Z.columnasDeLugares(Z.conZona([fijo],'canton:sj-sa'),{videoconsulta:false,videoEnTodoElPais:false});
 assert.equal(c.base.service_type,'fixed,mobile');assert.equal(c.base.lat,9.9);assert.deepEqual(c.lugares.search_cantones,['sj-es','sj-sa']);assert.equal(c.cobertura.coverage_areas.length,1);
 assert.deepEqual(Z.zonasDe(Z.sinZona(Z.conZona([fijo],'canton:sj-sa'),'canton:sj-sa')),[]);assert.equal(Z.conZona(Z.conZona([fijo],'pais'),'pais').length,2);
 assert.deepEqual(Z.lugaresDeLaFicha({provincia_id:'sj',canton_id:'sj-es'}).map(x=>x.cantonId),['sj-es'],'an old profile keeps its place');
});

const solicitud={id:'11111111-2222-4333-8444-555555555555',titulo:'Una fuga',lugar:'Alajuela',suya:false,abierta:true,recibePropuestas:true,propia:null};
const conSolicitud=(o={})=>{cuenta.solicitud=async()=>({...solicitud,...o});};
test('proposal: price, date and message; sent once with the data of the form',async()=>{
 perfil();conSolicitud();const ll=conServidor({ruta:()=>({ok:true,status:200,data:{ok:true,updated:false}})}),datos={solicitud:'una-fuga-11111111'};
 const x=await abre('enviar_propuesta','Quiero enviar una propuesta',ctx(),datos);assert.match(x.ultima.text,/Cuánto cobraría/);
 await x.dice('45 mil, puedo mañana');assert.match(x.ultima.text,/mensaje corto/);await x.dice('Llevo 10 años en esto, incluye materiales.');
 assert.equal(valorDe(x.ultima,'Precio'),'₡45.000');assert.equal(valorDe(x.ultima,'Puede empezar'),'Mañana');assert.equal(ll.rutas.length,0);
 const r=await x.confirma(registry);assert.equal(r.ok,true);assert.deepEqual(ll.rutas[0].body,{projectId:solicitud.id,mode:'price',price:45000,priceMax:null,startWhen:'tomorrow',message:'Llevo 10 años en esto, incluye materiales.'});
});
test('proposal: range, visit, English, and the cases where it cannot be sent',async()=>{
 perfil();conSolicitud();const datos={solicitud:'una-fuga-11111111'};
 const x=await abre('enviar_propuesta','Le cobro de 40 a 60 mil, puedo hoy',ctx(),datos);await x.dice('Con garantía.');assert.equal(valorDe(x.ultima,'Precio máximo'),'₡40.000 a ₡60.000');assert.equal(valorDe(x.ultima,'Precio'),undefined);
 const y=await abre('enviar_propuesta','send a proposal',ctx(pro,{locale:'en'}),datos);await y.dice('I need to visit to quote');await y.dice('This week');await y.dice('I can go on Tuesday.');assert.equal(valorDe(y.ultima,'Price'),'Needs a visit to quote');
 for(const [o,re] of [[{suya:true},/es suya/],[{abierta:false},/ya se cerró/],[{recibePropuestas:false},/no recibe propuestas/],[{propia:'otra'},/ya no se puede cambiar/]]){conSolicitud(o);assert.match((await abre('enviar_propuesta','Enviar propuesta',ctx(),datos)).ultima.text,re);}
 conSolicitud();assert.match((await abre('enviar_propuesta','Enviar propuesta',ctx(cliente),datos)).ultima.href,/registro\/profesional/);
 assert.match((await abre('enviar_propuesta','Enviar una propuesta',ctx())).ultima.href,/\/solicitudes$/);
 const v=await abre('enviar_propuesta','Le cobro 45 mil, puedo hoy',ctx(null),datos);await v.dice('Con garantía.');assert.equal(v.ultima.card.pideSesion,true,'the session is asked for at the end');
});
test('support: with an account it asks two things; without one, also name and email',async()=>{
 const ll=conServidor({ruta:()=>({ok:true,status:200,data:{ok:true}})});
 const x=await abre('caso_soporte','Quiero reportar un problema',ctx(cliente));assert.equal(x.ultima.chips.length,6);await x.dice('Cuenta, inicio de sesión o datos');
 await x.dice('no');assert.match(x.ultima.text,/un poco más/);await x.dice('No me llega el código para entrar.');assert.equal(ll.rutas.length,0);
 const r=await x.confirma(registry);assert.match(r.href,/tab=soporte/);assert.equal(ll.rutas[0].body.topic,'subject1');assert.equal(ll.rutas[0].path,'/api/contact');
 const y=await abre('caso_soporte','report a problem',ctx(null,{locale:'en'}));await y.dice('Other');await y.dice('The page is blank on my phone.');await y.dice('Ana');await y.dice('ana@example.com');
 assert.equal(y.ultima.card.pideSesion,undefined);assert.match((await y.confirma(registry)).text,/ana@example\.com/);assert.equal(ll.rutas[1].body.subject,'Other');
});
test('favorites: save what is open, remove it, and say when it is already so',async()=>{
 const w=perfil();let guardado=false;cuenta.favorito=async(c,t)=>t==='tubos'?{id:'p9',nombre:'Tubos',guardado}:null;cuenta.guardarFavorito=async(c,f,g)=>{w.favorito.push([c,f.id,g]);guardado=g;return true;};
 const f=getFlujo('favorito'),datos=f.contexto({path:'/en/profesionales/tubos'});assert.deepEqual(datos,{cosa:'perfil:tubos'});
 const x=await abre('favorito','Guardar en favoritos',ctx(cliente),datos);assert.equal(valorDe(x.ultima,'Guardar en favoritos'),'Tubos');assert.equal(w.favorito.length,0);assert.equal((await x.confirma(registry)).ok,true);
 assert.match((await abre('favorito','Guardar en favoritos',ctx(cliente),datos)).ultima.text,/Ya tiene/);
 const y=await abre('favorito','Remove from favorites',ctx(cliente,{locale:'en'}),datos);assert.equal(y.ultima.card.confirmLabel,'Remove from favorites');await y.confirma(registry);
 assert.deepEqual(w.favorito,[['perfil','p9',true],['perfil','p9',false]]);
 assert.equal((await abre('favorito','Guardar en favoritos',ctx(cliente),{cosa:'perfil:nada'})).ultima.kind,'answer');assert.equal((await abre('favorito','Guardar en favoritos',ctx(null),datos)).ultima.card.pideSesion,true);
});
test('a failed save says so and keeps the summary; the tools are write tools with their permission',async()=>{
 perfil({falla:true});const x=await abre('cambiar_precio','Cambiar el precio de pintura a 50 mil',ctx());const r=await x.confirma(registry);assert.equal(r.ok,false);assert.match(r.error,/No se pudo guardar/);
 for(const [n,a] of [['cambiar_precio','professional'],['cambiar_horario','professional'],['cambiar_zonas','professional'],['agregar_servicio','professional'],['enviar_propuesta','professional'],['favorito','signed_in'],['caso_soporte','public']]){const t=getTool(n);assert.equal(t.write,true);assert.equal(t.authParaAplicar,a);}
});
test('what starts each one, and what does not',()=>{
 for(const [t,id] of [['cambiar el horario','cambiar_horario'],['quiero cambiar el horario de mi cita',null],['necesito cambiar llantas a buen precio',null],['agregar áreas verdes al jardín',null],['poner cámaras en mi zona',null],['quitar Heredia de mis zonas','cambiar_zonas'],['abrir un caso legal',null],['how do I change my prices','cambiar_precio']])assert.equal(flujoDe(t)?.id??null,id,t);
 const en=(t,path)=>decidir(t,{pagina:'es',user:pro,path});
 assert.equal(en('Me interesa, le cobro 45 mil','/solicitudes/una-fuga-11111111').flujo,'enviar_propuesta');assert.notEqual(en('Busco plomero en Heredia','/solicitudes/una-fuga-11111111').flujo,'enviar_propuesta');
 assert.equal(getFlujo('cambiar_precio').interrumpe,false,'«cambiar precio» inside another flow is a correction');
});
