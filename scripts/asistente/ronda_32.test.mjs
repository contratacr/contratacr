// node --test scripts/asistente/ronda_32.test.mjs — somebody is sick now, prices asked in other words, the second and third message, and a model that does not answer. Its readings are repeated by hand.
import test from 'node:test';
import assert from 'node:assert/strict';
process.env.NEXT_PUBLIC_DIR_ENABLED='true';process.env.ASISTENTE_FLUJOS='';
const {rutaLocal}=await import('./_ruta-local.mjs');
let leido={},elegido={categorias:[],segura:true},caido=false;
const ruta=await rutaLocal({ia:async(_m,x)=>{if(caido)throw new Error('timeout');return String(x.messages?.[0]?.content??'').startsWith('Elija la categoría')?{response:JSON.stringify(elegido)}:{tool_calls:[{name:x.tools?.[0]?.function?.name??x.tools?.[0]?.name,arguments:leido}]};}});
const log=console.log;console.log=(...a)=>/^\[(?:asistente|ai-assistant)\]/.test(String(a[0]))?undefined:log(...a);
const src=new URL('../../src/lib/',import.meta.url).href;
const {memoriaDelChat}=await import(src+'asistente/memoria-del-chat.ts'),{saludUrgente}=await import(src+'asistente/urgencia.ts'),{pidePrecio}=await import(src+'asistente/limites.ts'),{dejaYPide}=await import(src+'asistente/volver.ts'),{idiomaDelMensaje}=await import(src+'asistente/idioma.ts');
/** Each turn: what the person writes and what the model reads in it; `null` = the model does not answer. */
async function charla(turnos,l='es'){
 const msgs=[],salida=[];
 for(const [text,accion={accion:'otra_cosa'},cual={categorias:[],segura:true}] of turnos){
  caido=accion===null;leido=accion;elegido=cual;
  const {replies}=await (await ruta.pedir({action:'propose',text,locale:l,platform:'web',lista:memoriaDelChat(msgs),context:{surface:'asistente',contexto:'publico',path:'/asistente'},history:msgs.map(m=>({role:m.role,content:m.body}))})).json();
  msgs.push({role:'user',body:text},...replies.map(q=>({role:'assistant',body:q.text??'',items:q.items,busqueda:q.busqueda,foco:q.foco})));salida.push(replies);
 }
 caido=false;return salida;
}
const todo=r=>JSON.stringify(r),texto=r=>r.map(x=>x.text??'').join('\n');

test('a fever where there is no pediatrician: hospitals, clinics, pharmacies and 9-1-1, never a request',async()=>{
 const antes=globalThis.__asistente.vacios;globalThis.__asistente.vacios=['pediatria'];
 try{for(const [turnos,l,donde] of [[['mi bebé tiene fiebre','en Los Chiles'],'es',/Hospitales en Los Chiles/],[['my baby has a fever','in Upala'],'en',/Hospitals in Upala/],[['mi bebé tiene fiebre en Los Chiles'],'es',/Hospitales en Los Chiles/]]){
  const r=await charla(turnos.map(t=>[t,null]),l);
  for(const x of r){assert.doesNotMatch(todo(x),/solicitud|request/i,turnos[0]);assert.match(todo(x),/farmacias/);}
  assert.match(texto(r[0]),/9-1-1/);assert.match(todo(r.at(-1)),donde);
 }}finally{globalThis.__asistente.vacios=antes;}
});

test('with a doctor found, the request button is gone too and the pharmacies are there',async()=>{
 for(const [t,l] of [['mi hija tiene fiebre y vomita en Heredia','es'],['my wife has been throwing up all night in Heredia','en']]){const [r]=await charla([[t,null]],l);assert.doesNotMatch(todo(r),/solicitud|request/i,t);assert.match(todo(r),/9-1-1/,t);assert.match(todo(r),/Farmacias|Pharmacies/,t);}
});

test('what is an urgency of a person, and what is not',()=>{
 for(const t of ['me corté la mano con un vidrio','se quebró el brazo jugando','he broke his arm','le picó un alacrán a mi hijo','me siento muy mal'])assert.equal(saludUrgente(t,[],'es'),true,t);
 for(const t of ['busco kien me corte el sacate','se me quebro un socio','examenes de sangre en Heredia','se me quebró la pantalla del cel','mi perro está vomitando','me corté el pelo mal','masaje para dolor de espalda'])assert.equal(saludUrgente(t,[],'es'),false,t);
 assert.equal(saludUrgente('está vomitando',['mi perro se comió un chocolate'],'es'),false);
 assert.equal(saludUrgente('ocupo un plomero',['mi hijo tiene fiebre'],'es'),false);
});

test('the price of a leaking sink, in both languages, with or without the model: the guide and who does it',async()=>{
 for(const m of [undefined,null])for(const [t,l,boton] of [['my sink is leaking, how much could it cost?','en','See who does it'],['el fregadero está goteando, ¿cuánto me puede costar?','es','Ver quién lo hace']]){
  const [[r]]=await charla([[t,m]],l);assert.equal(r.kind,'answer',t);assert.match(r.href,/guias-de-precios\/plomeria/,t);assert.ok(r.followUps.some(f=>f.label===boton),t);assert.doesNotMatch(r.text,/looking for plumbing|Busca plomer/i);
 }
});

test('what asks for a price, and what somebody charges to others',()=>{
 for(const t of ['how much could it cost','cuanto me puede costar','como cuanto me saldria pintar','and how much?','en cuanto me dejan el corte'])assert.equal(pidePrecio(t),true,t);
 for(const t of ['cuanto le cobro a un cliente','how much should i charge','how much time does it take','cuanto tiempo dura'])assert.equal(pidePrecio(t),false,t);
});

test('back to what was asked before, in the place it ended up with',async()=>{
 const [,,r]=await charla([['un electricista en Heredia',null],['ahora un cerrajero',null],['volvamos al electricista',null]]);assert.match(texto(r),/Electricidad en Heredia/);
 const [,b]=await charla([['we need a cleaner and someone to fix the washing machine in Heredia',null],['the washing machine first',null]],'en');assert.match(todo(b),/reparacion-electrodomesticos/);assert.doesNotMatch(texto(b),/Noted/);
 const [,c]=await charla([['un electricista en Heredia',null],['ahora un cerrajero',null]]);assert.match(texto(c),/Cerrajería en Heredia/);assert.doesNotMatch(todo(c),/atiende=ahora/);
});

test('leaving one thing and asking for another in the same message',()=>{
 for(const [t,x] of [['actually forget it, I need a vet','I need a vet'],['never mind the plumber, do you have electricians','do you have electricians'],['olvídelo, ya lo arreglé',null],['forget it',null]])assert.equal(dejaYPide(t,'en'),x,t);
});

test('saved on another device: the account, the right page for each thing, and support when it was already done',async()=>{
 for(const [t,l,href] of [['guardé un perfil en la compu y en el celular no aparece','es',/tab=saved/],['cambié de teléfono y perdí el currículum que tenía hecho','es',/tab=cv/],["the resume i made on my laptop isn't on my phone",'en',/tab=cv/],['hice una cotización en la compu y en el teléfono no aparece','es',/\/cotizar/]]){const [[r]]=await charla([[t,null]],l);assert.match(r.text,/cuenta|account/,t);assert.match(r.href,href,t);}
});

test('the model does not answer: options with a button, never a refusal nor a guess said as certain',async()=>{
 const [[primo]]=await charla([['my cousin needs work, he has waited tables for years, near jaco',null]],'en');assert.match(primo.text,/jobs/);assert.match(primo.href,/empleos/);
 for(const [t,l] of [['my cousin needs work, he has waited tables','en'],['a rock cracked my windshield on the way to la fortuna','en'],['busco alguien que haga pozos, en la finca no hay acueducto','es']]){const [r]=await charla([[t,null]],l);assert.doesNotMatch(texto(r),/cannot|can't|no puedo|no se puede|have not found|no encontré/i,t);assert.ok(r.some(x=>x.href||x.items?.length||x.chips?.length||x.followUps?.length),t);}
 const [[poco]]=await charla([['quien afila cuchillos y tijeras de cocina por hatillo',null]]);assert.equal(poco.kind,'question');assert.ok(poco.chips.length>=2);
});

test('the language of a sentence is not the one of the name of a place',()=>{assert.equal(idiomaDelMensaje("actually it's Playas del Coco",'en',['need my AC serviced']),'en');assert.equal(idiomaDelMensaje('mejor en Playas del Coco','en',['ocupo un plomero']),'es');});

test('a detail that brings the place searches there, and a place that is not a canton is asked',async()=>{
 const dato={accion:'agrega_detalle'};
 const [,a]=await charla([['ocupo un fontanero'],['me gotea el tubo, vivo en San Pablo de Heredia',dato]]);assert.match(todo(a),/plomeria\/heredia/);assert.doesNotMatch(texto(a),/provincia o cantón/);
 const [,b]=await charla([['un plomero en Heredia'],['otro que no sea ese, ojalá de Alajuela',{accion:'mas_resultados'}]]);assert.match(texto(b),/en Alajuela/);
 const [,c]=await charla([['an optician in Heredia'],['near multiplaza',null]],'en');assert.match(texto(c),/Close to where/);
});

test('another need in a later message is not a detail of the first',async()=>{
 const dato={accion:'agrega_detalle'};
 const [,a]=await charla([['a dog sitter in Uvita'],['also who can service the ac before we go',dato,{categorias:['Aire acondicionado'],segura:true}]],'en');assert.match(texto(a),/Air conditioning in Uvita/);
 const [,b]=await charla([['un plomero en Heredia'],['también es en el segundo piso',dato]]);assert.match(texto(b),/Anotado/);
 const [,c]=await charla([['un plomero en Heredia'],['¿también trabajan domingos?',null]]);assert.doesNotMatch(texto(c),/Puede ser una de estas/);
 const [,d]=await charla([['uniformes en Cartago'],['son 12, con número en la espalda',dato]]);assert.doesNotMatch(texto(d),/teléfono/);
});

test('after 9-1-1: what they go on telling is still 9-1-1, and a hospital or another need is answered',async()=>{
 const [a,b,c]=await charla([['mi abuela se cayó y no se puede levantar',null],['le duele demasiado',null],['hay alguna farmacia en Grecia',null]]);
 assert.match(texto(a),/9-1-1/);assert.match(texto(b),/9-1-1/);assert.match(texto(c),/Farmacias en Grecia/);
});

test('the model does not answer a second message: the same need in that place, or a question; never a search of loose words',async()=>{
 const [,a]=await charla([['a dog sitter',null],['we live in uvita',null]],'en');assert.match(texto(a),/Pet sitting & dog walking in Uvita/);
 const [,b]=await charla([['tutorías de mate',null],['esta en noveno, vivimos en coronado',null]]);assert.match(texto(b),/Coronado/);assert.doesNotMatch(texto(b),/noveno vivimos/);
 const [,d]=await charla([['my drone stopped turning on after a little splash',null],['is there anyone who fixes these near liberia',null]],'en');assert.doesNotMatch(texto(d),/have not found/);
 const [,c]=await charla([['un plomero en Heredia',null],['tambien ocupo alquilar una cancha en desamparados',null]]);assert.doesNotMatch(texto(c),/Todavía no encontré/);assert.ok(c.some(x=>x.chips?.length||x.followUps?.length));
});
