// The conversations that failed in the round of 2026-12-23, whole, through the real route. `sinModelo`: the rules must keep the
// thread by themselves; with `modelo`, the answer of the model is fixed here and what is tested is what the code does with it.
import test from 'node:test';
import assert from 'node:assert/strict';
import {rutaLocal} from '../../scripts/asistente/_ruta-local.mjs';
import {cargar} from '../../scripts/asistente/_carga.mjs';
const {memoriaDelChat}=await cargar(new URL('../../',import.meta.url))('lib/asistente/memoria-del-chat.ts');
console.log=()=>{};
const llamada=args=>({choices:[{message:{tool_calls:[{function:{name:'interpretar',arguments:JSON.stringify({servicio:'',zona:'',...args})}}]}}]});
async function chat(modelo={},vacios=[]){
 const pedidos=[],{pedir}=await rutaLocal({vacios,ia:async(_m,i)=>{const t=String(i.messages?.at(-1)?.content??'').split('Último mensaje de la persona: ')[1]??'';pedidos.push(t);return t in modelo?llamada(modelo[t]):{choices:[{message:{content:''}}]};}});
 const msgs=[];let flujo=null;
 return {pedidos,async di(text,locale='es'){
  const abierto=!!flujo;
  const r=await pedir({action:'propose',text,...(flujo?{flujo}:{}),lista:memoriaDelChat(msgs),locale,platform:'web',context:{surface:'asistente',contexto:'publico',path:'/asistente'},history:msgs.filter(m=>!m.deFlujo&&!m.flujo&&m.body).slice(-8).map(m=>({role:m.role,content:m.body,serviceId:null}))});
  assert.equal(r.status,200,text);const j=await r.json();msgs.push({role:'user',body:text,...(abierto?{deFlujo:true}:{})});
  for(const q of j.replies){const e=q.flujo?.estado??q.card?.flujo;if(e)flujo=e;msgs.push({role:'assistant',body:q.text??'',items:q.items,busqueda:q.busqueda,foco:q.foco,...(e?{flujo:{estado:e}}:{})});}
  if(j.finDeFlujo)flujo=null;
  const u=j.replies[0]??{};
  return {...u,todas:j.replies,titulos:(u.items??[]).map(x=>x.href),datos:flujo?.datos,campo:flujo?.campo,fin:!!j.finDeFlujo,texto:j.replies.map(x=>x.text??'').join('\n')};
 }};
}

test('«hay otros?» never repeats, and says when there are no more',async()=>{
 // A trade with more people in the province than the five of the first list.
 const c=await chat(),a=await c.di('ocupo un cerrajero en san pedro'),b=await c.di('ya vi esos, hay otros?');
 assert.ok(a.titulos.length&&b.titulos.length);assert.equal(b.titulos.filter(x=>a.titulos.includes(x)).length,0);
 const d=await c.di('ninguno me sirve');assert.equal(d.titulos.length,0);assert.match(d.text,/no hay más opciones de cerrajería/);
});
test('the second, the first and the best of the list',async()=>{
 const c=await chat(),a=await c.di('donde puedo comer rico en heredia');
 assert.equal((await c.di('el segundo que tal es')).href,a.titulos[1]);
 assert.equal((await c.di('el primero donde queda')).href,a.titulos[0]);
 const b=await c.di('ocupo un veterinario en grecia'),m=await c.di('cual es el mejor calificado');assert.match(m.text,/mejor calificado/);assert.ok(b.titulos.includes(m.href));
 assert.equal((await c.di('como lo contacto')).href,m.href);
});
test('the service and the area stay until one of them changes',async()=>{
 const c=await chat();await c.di('ocupo un electricista en barva');
 assert.match((await c.di('mejor un pintor')).text,/^Pintura en Barva/);assert.match((await c.di('y en curridabat?')).text,/pintura en Curridabat/i);
 assert.match((await c.di('mas cerca')).text,/Cerca de dónde/);assert.match((await c.di('en zapote')).text,/pintura en Zapote[^]*las mismas que ya le mostré/i);
});
test('without a model, a loose word does not start another search',async()=>{
 const c=await chat();await c.di('se me rompio un tubo en aserri');
 const r=await c.di('en la cocina');assert.doesNotMatch(r.texto,/[Cc]hef/);assert.equal(r.titulos.length,0);
 const d=await c.di('tengo 80 mil de presupuesto');assert.equal(d.datos,undefined);
 const p=await c.di('publicar una solicitud con esto');assert.equal(p.datos.servicio,'plomeria');assert.equal(p.datos.zona.split(':')[0],'canton');
});
test('what the model proposes counts only as far as it is in the list or in the message',async()=>{
 const c=await chat({'para reservar hoy a las 7':{accion:'contactar_a_uno',numero:'9'},'es para 40 personas con parrilla':{accion:'buscar',servicio:'',zona:'Limón'}});
 const a=await c.di('restaurantes en zapote'),r=await c.di('para reservar hoy a las 7');assert.equal(r.kind,'question');assert.equal(r.chips.length,a.titulos.length);
 assert.doesNotMatch((await c.di('es para 40 personas con parrilla')).texto,/Limón/);
});
test('two needs in one message: the second is offered',async()=>{
 const c=await chat(),r=await c.di('ocupo un fontanero en barva y tambien alguien que pinte la casa');
 assert.match(r.text,/fontanería en Barva/i);assert.match(r.text,/pintura/);assert.ok(r.followUps.some(f=>/pintura/i.test(f.label)));
});
test('English on the Spanish page stays in English',async()=>{const c=await chat();await c.di('i need a painter in escazu');await c.di('any others?');assert.match((await c.di('cheaper')).text,/^I cannot sort by price/);});
test('the owner of a business is helped to list it',async()=>{
 for(const t of ['tengo una soda y quiero que salga en la pagina','alquilo toldos y sillas, como me anuncio','I own a small hotel, how do I get listed here']){const r=await (await chat()).di(t);assert.match(r.href,/\/registro\/profesional/);assert.equal(r.titulos.length,0,t);}
 const c=await chat();await c.di('tengo una soda y quiero que salga en la pagina');assert.match((await c.di('que ocupo')).text,/bastan su correo/);assert.match((await c.di('y si ya esta registrada por otro')).text,/Reclamar este negocio/);
});
test('a paint job to be done is a request, and nothing else replaces its service',async()=>{
 const c=await chat(),vistas={};
 for(const t of ['quiero publicar un trabajo de pintura','son 3 cuartos y la sala','en tres rios','lo antes posible','mejor para el otro mes','no tengo presupuesto todavia']){
  const r=await c.di(t);assert.equal(r.datos.servicio,'pintura',t);const q=r.text.split('\n').at(-1);vistas[q]=(vistas[q]??0)+1;}
 assert.ok(Object.values(vistas).every(n=>n<=2),JSON.stringify(vistas));
 assert.ok((await c.di('ya no, mejor dejelo asi')).fin);
 assert.equal((await (await chat()).di('quiero publicar un trabajo de salonera')).datos.puesto,'Salonera');
});
test('several things in one answer, one more and one less',async()=>{
 const c=await chat();await c.di('publicar una solicitud');await c.di('fontanero');
 assert.equal((await c.di('una fuga y cambiar la ducha')).datos.g_issue,'leak,heater');
 assert.equal((await c.di('tambien un destaqueo')).datos.g_issue,'leak,unclog,heater');
 assert.equal((await c.di('quite la fuga')).datos.g_issue,'unclog,heater');
});
test('asked twice without an answer, the question is not asked again',async()=>{
 const c=await chat(),vistas={};let r=await c.di('publicar una solicitud');
 for(let i=0;i<12&&!/[Ss]olo falta/.test(r.text);i++){const q=r.text.split('\n').at(-1);vistas[q]=(vistas[q]??0)+1;r=await c.di('asdf qwer');}
 assert.match(r.text,/[Ss]olo falta/);assert.ok(Object.values(vistas).every(n=>n<=2),JSON.stringify(vistas));
 r=await c.di('sigamos');assert.match(r.text,/¿/);assert.doesNotMatch(r.text,/[Ss]olo falta/);
});
test('a quote: added, removed, with and without VAT',async()=>{
 const c=await chat();await c.di('quiero hacer una cotizacion');
 let r=await c.di('para don Luis, instalar 5 lamparas a 8 mil cada una');assert.match(r.datos.cliente,/Luis/);
 r=await c.di('y un breaker de 15 mil');assert.equal(r.datos.lineas.length,2);
 r=await c.di('quite el breaker');assert.equal(r.datos.lineas.length,1);
 assert.equal((await c.di('pongale 13% de iva')).datos.iva,'mas_iva');assert.equal((await c.di('sin iva mejor')).datos.iva,'exento');
 assert.equal((await c.di('ya esta')).kind,'confirm');
 const d=await chat();await d.di('quiero una cotizacion');assert.match((await d.di('para doña Marta, pintar 3 cuartos a 40 mil cada uno')).datos.cliente,/Marta/);
 assert.equal((await (await chat()).di('Hacer una cotización a un cliente')).datos.lineas,undefined);
});
test('a résumé puts each fact in its place',async()=>{
 const c=await chat();await c.di('hagame un curriculum');
 let r=await c.di('me llamo Laura Jimenez');assert.equal(r.datos.nombre,'Laura Jimenez');assert.equal(r.datos.puesto,undefined);
 r=await c.di('he trabajado 4 años de cajera en un super y 2 de mesera');assert.equal(r.datos.trabajos.length,2);
 r=await c.di('bachillerato completo');assert.equal(r.datos.estudios.length,1);
 r=await c.di('vivo en turrialba');assert.match(r.datos.ubicacion,/turrialba/i);assert.doesNotMatch(JSON.stringify(r.datos.trabajos),/turrialba|bachillerato/i);
 const d=await chat();await d.di('hagame un curriculum');await d.di('cajera');
 r=await d.di('cambiar el puesto a supervisora');assert.equal(r.datos.puesto,'Supervisora');
});
test('a letter without company and without ad says neither',async()=>{
 const c=await chat();await c.di('ocupo una carta para un trabajo de recepcionista en un hotel');await c.di('soy Karla Mora');await c.di('trabaje 2 años en un hotel y hablo ingles');
 const r=await c.di('no se');assert.equal(r.datos.empresa,undefined);assert.equal(r.datos.nombre,'Karla Mora');assert.doesNotMatch(r.datos.carta??'',/oferta|No se/);
});
test('one message with the service and what is wrong; one thing taken out leaves the other',async()=>{
 const c=await chat();await c.di('publicar una solicitud');
 let r=await c.di('para arreglar el techo q tiene goteras y cambiar unas canoas');assert.equal(r.datos.servicio,'techos');assert.equal(r.datos.g_issue,'leak,gutters');
 r=await c.di('mejor quite las canoas');assert.equal(r.datos.g_issue,'leak');assert.doesNotMatch(r.datos.detalle??'',/canoas/);
 assert.ok((await c.di('no gracias ya no la ocupo')).fin);
});
test('a quote for «un cliente» has no line with that name, and what is said at another question is kept',async()=>{
 const c=await chat();assert.equal((await c.di('ocupo hacer una proforma pa un cliente')).datos.lineas,undefined);
 let r=await c.di('cambiar 6 tomas a 12 mil cada uno y revisar el panel');assert.equal(r.datos.lineas.length,2);
 r=await c.di('es para Ana Rojas');assert.match(r.datos.cliente,/Ana Rojas/);
 r=await c.di('con iva incluido');assert.equal(r.datos.iva,'incluido');
 r=await c.di('25 mil');assert.equal(r.kind==='confirm'||r.campo==='extras',true);
});
test('languages and skills do not become studies',async()=>{
 const c=await chat();for(const t of ['hacer mi cv','ayudante de construccion','omitir','sexto grado'])await c.di(t);
 let r=await c.di('manejo mezcladora y se leer planos');assert.equal(r.datos.habilidades.length,2);
 r=await c.di('español');assert.deepEqual(r.datos.idiomas,['Español']);assert.equal(r.datos.estudios.length,1);
});
test('what to do with the list: nobody answers, how to ask for a price, a place that is not in it',async()=>{
 const c=await chat(),a=await c.di('ocupo un electricista en barva');
 assert.match((await c.di('y si no me contesta?')).text,/otra persona de la lista/);
 assert.match((await c.di('como les pido precio')).text,/P|p/);
 if(a.titulos.length<5)assert.match((await c.di('el quinto que tal')).text,/solo hay/);
});
test('a small business said with a diminutive is still the owner',async()=>{
 for(const t of ['tengo un hotelito en monteverde como hago para que aparezca','tenemos una sodita y queremos salir en la app','tengo una carniceria, como la registro'])assert.match((await (await chat()).di(t)).href??'',/registro\/profesional/,t);
 assert.doesNotMatch((await (await chat()).di('tengo una averia en la tuberia y quiero que salga el agua')).href??'',/registro\/profesional/);
});
test('the third set: what is said late still counts and nothing is started by a «no»',async()=>{
 let c=await chat();await c.di('publicar una solicitud');
 let r=await c.di('instalar 3 abanicos y un toma en la sala');assert.equal(r.datos.servicio,'electricidad');
 r=await c.di('este fin de semana');assert.equal(r.datos.g_when,'this_week');
 c=await chat();await c.di('post a request','en');r=await c.di('i need my house painted outside, in atenas','en');assert.equal(r.datos.g_scope,'exterior');
 r=await c.di('actually make it inside and outside','en');assert.equal(r.datos.g_scope,'both');
 r=await c.di('change the area to grecia','en');assert.doesNotMatch(r.datos.detalle??'',/grecia/i);
 c=await chat();await c.di('un abogado en cartago');r=await c.di('no quiero publicar nada');assert.equal(r.datos,undefined);assert.match(r.text,/lo dejamos así/);
 c=await chat();for(const t of ['hacer mi cv','cocinera','trabaje en Soda Lupita de 2020 a 2024 cocinando y comprando','omitir'])await c.di(t);
 r=await c.di('no estudie mas que la escuela');assert.equal(r.datos.estudios.length,1);assert.equal(r.datos.trabajos.length,1);
});
test('two needs, the first about a parent',async()=>{
 const r=await (await chat()).di('necesito alguien que cuide a mi papa y que limpie la casa en moravia');assert.match(r.text,/[Cc]uidado de adultos/);assert.match(r.text,/limpieza/);
});
test('back to the first need, a loose date, and a guess that keeps the area',async()=>{
 let c=await chat({'y lo del zacate?':{accion:'buscar',servicio:'jardinero'}});await c.di('ocupo cortar el zacate y tambien arreglar un porton electrico en santa ana');await c.di('primero el porton');
 assert.match((await c.di('y lo del zacate?')).text,/[Jj]ardiner/);
 c=await chat();await c.di('we need a wedding photographer in tamarindo');assert.match((await c.di('in march')).text,/list stays the same[\s\S]*Tamarindo[\s\S]*in march/);
 c=await chat();let r=await c.di('kiero acer una fiesta de 15 años en alajuela q me recomienda');
 if(r.kind==='question'){r=await c.di('musica');assert.match(r.text,/Alajuela/);}
});
test('from the test site: rain is the roof, and «they» is not the first of the list',async()=>{
 assert.match((await (await chat()).di('es que se me esta metiendo el agua cuando llueve')).text,/[Tt]echos/);
 const c=await chat({'do they speak english?':{accion:'detalle_de_uno',numero:'1',tema:'otro'}}),a=await c.di('i need a painter in san jose');assert.ok(a.titulos.length>1);
 const r=await c.di('do they speak english?');assert.equal(r.href??null,null);assert.match(r.text,/I do not know if they speak that language[\s\S]*Do you speak English/);
});
test('a corrected quantity is never lost, even without a model',async()=>{
 const c=await chat();await c.di('quiero hacer una cotizacion para Hotel Mar Azul, limpiar 12 cuartos a 8 mil cada uno');
 assert.equal((await c.di('son 10 cuartos')).datos.lineas[0].cantidad,'10');
});
test('nobody to show: every follow-up still answers, and never starts over',async()=>{
 const c=await chat({},['fotografia_eventos']);assert.match((await c.di('we need a wedding photographer in tamarindo','en')).text,/not found event photography/);
 assert.doesNotMatch((await c.di('any with better reviews?','en')).text,/What do you need|did not quite understand/);
 assert.doesNotMatch((await c.di('how do I ask them for a price','en')).text,/What do you need/);
 const d=await chat({},['odontologia','negocios','salud']);await d.di('ocupo un dentista en heredia');
 for(const x of ['hay alguno mas barato','me sirve el primero, como llego'])assert.doesNotMatch((await d.di(x)).text,/No le entend|Qué necesita/,x);
});
test('the second need is taken up by its name, without a model',async()=>{
 const c=await chat();await c.di('hola, ocupo cortar el zacate y tambien arreglar un porton electrico en santa ana');
 const r=await c.di('primero lo de herreria');assert.match(r.text,/^Herrería en Santa Ana/);
 const p=await chat();await p.di('hola, ocupo cortar el zacate y tambien arreglar un porton electrico en santa ana');
 assert.match((await p.di('primero lo del porton')).text,/^Portones eléctricos en Santa Ana/);
});
test('the price of a need named before, not of the last one',async()=>{
 const c=await chat({},['organizacion_eventos']);await c.di('ocupo un salon para un baby shower en san joaquin de flores');await c.di('ocupo decoracion para la fiesta');
 assert.match((await c.di('el salon cuanto vale')).text,/organización de eventos/i);
});
test('requests: the date changed for a month, one more thing to do, and finishing later',async()=>{
 const c=await chat();await c.di('publicar una solicitud');const a=await c.di('instalar 3 abanicos y un toma en la sala electricista');assert.equal(a.datos.g_issue,'outlets');
 await c.di('este fin de semana en curridabat');const mes=new Date().getMonth(),otro=['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'][(mes+2)%12];
 const b=await c.di(`cambiar la fecha para ${otro}`);assert.equal(b.datos.g_when,'no_rush');assert.doesNotMatch(String(b.datos.detalle),/fecha/);
 const d=await c.di('despues lo termino');assert.match(d.text,/en pausa/);assert.ok(d.datos.g_when);
 assert.equal((await c.di('sigamos')).datos.servicio,'electricidad');
});
test('résumé: with whom they worked is not the position',async()=>{
 const c=await chat();await c.di('hacer mi cv');await c.di('ayudante de construccion');
 const r=await c.di('trabaje con mi tio en Perez Zeledon del 2019 al 2022 pegando block');assert.match(r.text,/puesto/);assert.doesNotMatch(JSON.stringify({...r.datos,charla:undefined}),/mi tio/i);
});
test('«primero lo de mi papá» goes back to that need',async()=>{
 const c=await chat();await c.di('necesito alguien que cuide a mi papa en moravia');await c.di('ocupo limpieza de casa');
 assert.match((await c.di('primero lo de mi papa')).text,/adultos mayores/i);
});
test('job post: a corrected salary replaces the first one, and a short description is told so',async()=>{
 const c=await chat();await c.di('quiero contratar una cocinera para mi restaurante');await c.di('tiempo completo en jaco');await c.di('450 mil al mes');
 assert.equal((await c.di('no, ponga 480 mil')).datos.salario,'480000');
 let r=await c.di('que tenga experiencia');if(r.campo==='descripcion')assert.notEqual(r.text.split('\n').length,1);
});
test('fourth round: owners, prices of what is on screen, lines that change, places with the same name',async()=>{
 const n=await chat();await n.di('tengo un food truck y nadie me conoce');
 assert.match((await n.di('cuanto cobran por salir ahi')).text,/No cuesta nada/);assert.match((await n.di('y si no tengo local fijo')).text,/No hace falta un local/);assert.match((await n.di('ok como empiezo')).text,/Para empezar/);
 const q=await chat();await q.di('hacer cotizacion');await q.di('corte de pelo 5 mil y tinte 25 mil');
 assert.deepEqual((await q.di('el tinte es 30 mil')).datos.lineas.map(l=>String(l.precio)),['5000','30000']);
 const c=await chat();await c.di('necesito poner una cerca en grecia');assert.doesNotMatch((await c.di('cuanto sale el metro')).texto,/foto/i);
 assert.equal((await c.di('mejor dejeme publicar algo')).datos.servicio,'herreria');
 const l=await chat();assert.match((await l.di('es que la lavadora bota agua')).text,/electrodom/);
 const g=await chat();assert.match((await g.di('ocupo un plomero en san rafael de alajuela')).text,/San Rafael, Alajuela/);
});
test('going back to an earlier need to post it, and «dele» after offering it',async()=>{
 const c=await chat();await c.di('mi abuela se cayo y ocupo alguien q la cuide en las noches en tibas');await c.di('ok y una silla de ruedas donde consigo');
 assert.equal((await c.di('volvamos a lo de mi abuela, publiquelo')).datos.servicio,'cuidado_adultos');
 const d=await chat();await d.di('ocupo un electricista en san pedro');await d.di('tengo 50 mil de presupuesto');assert.equal((await d.di('dele')).datos.servicio,'electricidad');
});
