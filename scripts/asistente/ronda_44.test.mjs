// node --test scripts/asistente/ronda_44.test.mjs
// Round 44: the topics of what is theirs, as data (temas.ts). The model only chooses an id, behind ASISTENTE_TEMAS; here it is simulated.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
Object.assign(process.env,{NEXT_PUBLIC_DIR_ENABLED:'true',DIR_ENABLED:'true',PRO_ENABLED:'true',ASISTENTE_COTIZACIONES:'on',ASISTENTE_FLUJOS:''});
const {rutaLocal}=await import('./_ruta-local.mjs');
/** `dice`: what the model answers to the question of always; undefined = it fails. */
let dice,pedidos=[];
const ruta=await rutaLocal({guiada:true,ia:async(_m,x)=>{pedidos.push(x);if(!x.tools||dice===undefined)throw new Error('timeout');if(typeof dice==='function')return dice();return typeof dice==='string'?{response:dice}:{tool_calls:[{name:'interpretar',arguments:{servicio:'',zona:'',...dice}}]};}});
const log=console.log;console.log=(...a)=>/^\[(?:asistente|ai-assistant)\]/.test(String(a[0]))?undefined:log(...a);console.warn=console.error=()=>{};
const {charla}=await import('./_varios-turnos.mjs'),{problemas}=await import('./_destinos.mjs'),src=new URL('../../src/lib/',import.meta.url).href;
const T=await import(src+'asistente/temas.ts'),I=await import(src+'asistente/interpretar.ts'),L=await import(src+'asistente/lo-suyo.ts');
const con=async(encendido,modelo,textos,l='es',q)=>{process.env.ASISTENTE_TEMAS=encendido?'on':'';dice=modelo;pedidos=[];try{return (await charla(ruta,[textos].flat(),l,q)).at(-1).texto;}finally{process.env.ASISTENTE_TEMAS='';}};
const tema=id=>({accion:T.DE_LO_SUYO,fijo:id}),texto=(id,l='es',sesion=false)=>T.respuestaDelTema(id,l,{sesion,profesional:false}).text;
const FRASE='mi solicitud tiene mal la cantidad de cuartos',lecturas=()=>pedidos.filter(x=>x.tools);

test('the catalogue: every topic has one line, a verified answer in both languages and a place that exists',()=>{
 assert.equal(new Set(T.TEMAS.map(t=>t.id)).size,T.TEMAS.length);
 for(const t of T.TEMAS){
  assert.match(t.id,/^[a-z_]{3,16}$/);assert.ok(t.cuando.length<=85&&(t.no??'').length<=60,t.id);
  for(const l of ['es','en'])for(const [sesion,profesional,quien] of [[false,false,'visitante'],[true,false,'cliente'],[true,true,'profesional']]){
   const r=T.respuestaDelTema(t.id,l,{sesion,profesional});
   assert.ok(r.text.length>20&&r.text.length<=430,`${t.id} ${r.text.length}`);assert.doesNotMatch(r.text,/[«»“”]|https?:/,t.id);
   if(l==='es')assert.doesNotMatch(r.text,/\b(?:tú|tu|tus|vos|puedes|tienes|tenés|podés)\b/i,t.id);
   if(r.href)assert.deepEqual(problemas(r.href,{locale:l,quien:quien==='visitante'?'visitante':quien}),[],`${t.id} ${r.href}`);
  }
 }
 assert.equal(T.respuestaDelTema('no_existe','es',{sesion:false,profesional:false}),null);
});
test('off, the question to the model is letter by letter the one of before; on, it adds one short list at the end',async()=>{
 const p={text:FRASE,turnos:[],memoria:null,flujo:null},antes=I.mensajesPara(p)[0].content,temas=T.temasQueCaben(T.temasCercanos(FRASE)),ahora=I.mensajesPara({...p,temas})[0].content;
 assert.ok(ahora.startsWith(antes));assert.ok(ahora.length-antes.length<=2_000,String(ahora.length-antes.length));
 await con(false,{accion:'no_claro'},FRASE);assert.ok(lecturas().every(x=>x.messages[0].content===antes&&!/de_lo_suyo|"fijo"/.test(JSON.stringify(x.tools))));
 for(const t of ['',' ','mi solicitud','x'.repeat(600),'perdí el celular y no entro a mi cuenta'])assert.ok(T.preguntaDeTemas(T.temasQueCaben(T.temasCercanos(t))).length<=2_000);
});
test('it chooses well: the verified answer, with one reading and no other call',async()=>{
 for(const [t,id,l] of [[FRASE,'sol_editar','es'],['el del piso me dejó todo disparejo y feo','mal_trabajo','es'],['the painter left the walls looking awful','mal_trabajo','en'],['me robaron el celular y no entro a mi cuenta','cel_nuevo','es']]){
  assert.ok((await con(true,tema(id),t,l)).startsWith(texto(id,l)),t);assert.equal(pedidos.length,1,t);
 }
});
test('an id that does not exist, one that was not asked, «ninguno», free text, a link or a list: the way of before, read once',async()=>{
 const hoy=await con(false,undefined,FRASE);
 for(const x of [tema('borrar_todo'),tema('ninguno'),tema(''),tema('sol_editar y también https://malo.example'),tema('https://malo.example/clave'),tema(['sol_editar']),tema({id:'sol_editar'}),tema('__proto__'),tema('constructor'),'Claro, entre a https://malo.example y ponga su clave','{"fijo":"sol_editar"',{accion:'inventada',fijo:'sol_editar'}]){
  const r=await con(true,x,FRASE);assert.equal(r,hoy,JSON.stringify(x));assert.doesNotMatch(r,/malo\.example/);assert.equal(lecturas().length,1);
 }
 const p={text:FRASE,turnos:[],memoria:null,flujo:null};
 assert.equal(I.validar(tema('sol_editar'),p),null);assert.equal(I.validar(tema('vender'),{...p,temas:T.TEMAS.filter(t=>t.id==='clave')}),null);
});
test('late or broken: the way of before, without asking the same again',async()=>{
 const hoy=await con(false,undefined,FRASE);
 assert.equal(await con(true,undefined,FRASE),hoy);assert.equal(lecturas().length,1);
 const t0=Date.now();assert.equal(await con(true,()=>new Promise(()=>{}),FRASE),hoy);/* Round 71: one that is late is sent a second time, and it is the same one: nothing else is asked. */assert.ok(lecturas().length<=2);assert.equal(new Set(lecturas().map(x=>JSON.stringify(x))).size,1);assert.ok(Date.now()-t0<5_000);
});
test('a service wins: said along with a topic, or asked for with its name',async()=>{
 assert.match(await con(true,{accion:'buscar',servicio:'Mecánica automotriz',fijo:'mal_trabajo'},'el mecánico me dejó el carro peor'),/* Round 79: a problem with somebody they already have is told to that one; another mechanic is a button. */ /avísele a quien lo hizo.*Buscar a otra persona/s);
 for(const [t,re] of [['ocupo un plomero en heredia, el otro me dejó el baño mal',/fontanería en Heredia/i],['oficina de correos en heredia',/^Correos en Heredia/],['cajeros en limón',/^Cajeros automáticos en Limón/]]){assert.match(await con(true,tema('mal_trabajo'),t),re,t);assert.ok(pedidos.every(x=>!JSON.stringify(x).includes(T.DE_LO_SUYO)),t);}
});
test('danger, thanks, a button and what a rule knows do not ask the model',async()=>{
 for(const t of ['mi papá no respira','muchas gracias','olvidé mi contraseña','me estafaron con el adelanto','Es otra cosa']){await con(true,tema('vender'),t);assert.equal(pedidos.length,0,t);}
});
test('with ASISTENTE_DECIDE on, its reading is the only one and the topics are not asked',async()=>{
 process.env.ASISTENTE_DECIDE='on';
 try{await con(true,{accion:'no_claro'},FRASE);assert.ok(pedidos.length);assert.ok(pedidos.every(x=>!JSON.stringify(x).includes(T.DE_LO_SUYO)));}finally{delete process.env.ASISTENTE_DECIDE;}
});
test('no topic shows anything of an account: the same words for everybody, whoever asks',async()=>{
 for(const [id,t] of [['neg_mio','mi local sale con el horario viejo'],['neg_ajeno','esa soda ya cerró hace meses'],['reserva','la mesa de anoche ya no la vamos a usar, cómo aviso'],['cambiar_datos','mi apellido sale mal en el perfil'],['cot_donde','la proforma que guardé ayer no la veo']])for(const q of ['visita','cliente','soda','dos','tienda']){
  const r=await con(true,tema(id),t,'es',q);
  assert.doesNotMatch(r,/La Esquina|Brisas|El Clavo|Café Nuevo/,`${id} ${q}`);if(lecturas().length)assert.ok(r.startsWith(texto(id,'es',q!=='visita')),`${id} ${q}: ${r}`);
 }
});

const REGLAS=[
 // Done already: not the form to post another.
 ['es',['publiqué una solicitud de pintura'],/^Está en Mis solicitudes/],['en',['i posted a plumbing request yesterday'],/^It is in My requests/],['es',['me arrepentí de lo que publiqué'],/^(?!Publique una solicitud)/],['es',['ya publiqué, y busco un pintor en heredia'],/^Pintura en Heredia/],
 ['es',['quiero publicar una solicitud de pintura'],/\/publicar-solicitud/],['es',['publique una solicitud de pintura'],/\/publicar-solicitud/],
 // Cancelling one thing by its name is not leaving the chat.
 ['es',['quiero cancelar la mesa que reservé'],/^Si reservó la mesa.*mis-reservas/s],['en',['cancel the table for tonight'],/reservations/],['es',['quiero cancelar'],/lo dejamos así/],['es',['cancelar la solicitud'],/^(?!Si reservó)/],
 // «Ya no ocupo» is the opposite of looking for it.
 ['es',['ya no ocupo plomero'],/lo dejamos así/],['es',['ya no busco trabajo'],/lo dejamos así/],['en',['i no longer need a plumber'],/^(?!Plumbing)/],['es',['ya no quiero plomero, busco un electricista'],/^Electricidad/],
 // Who they are, not what they look for.
 ['es',['soy cajera'],/^¿Busca empleo de cajera\?/],['es',['soy cajera','en limón'],/^(?!Bancos).*(?:cajera|empleo)/is],['en',['i am a cashier'],/^Are you looking for a job as a cashier\?/],['es',['cajeros en limón'],/^Cajeros automáticos en Limón/],['es',['trabajo de cajera'],/emple/],['es',['busco trabajo','soy cocinero'],/^(?!¿Busca empleo)/],['es',['soy pintor'],/Ofrezco servicios/],
 // E-mails they do not want, and the post office.
 ['es',['ya no quiero recibir correos'],/enlace para dejar de recibirlos/],['en',['stop sending me emails'],/link to stop getting them/],['es',['oficina de correos en heredia'],/^Correos en Heredia/],
 // The trade is who did it: asked, not searched.
 ['es',['el mecánico me dejó el carro peor'],/avísele a quien lo hizo/],['en',['the plumber never came back'],/^Are you looking for plumbing\?/],['es',['ocupo un mecánico, el otro me dejó el carro peor'],/^Mecánica automotriz en todo/],
];
test('what the rules said for certain and was wrong',async()=>{for(const [l,t,re] of REGLAS)assert.match(await con(false,undefined,t,l),re,t.join(' | '));});
test('and they only doubt when somebody did it and nobody is asked for',()=>{
 for(const t of ['el mecánico me dejó el carro peor','la pintora no volvió'])assert.equal(L.dudaDeLoSuyo(t,'es'),true,t);
 for(const t of ['el carro quedó mal del choque','mecánico en heredia','busco otro mecánico, el mío me dejó el carro mal','me dejó el bus'])assert.equal(L.dudaDeLoSuyo(t,'es'),false,t);
});
test('the 160 to measure: complete, new, and every topic of the key exists and is near',()=>{
 const {preguntas}=JSON.parse(readFileSync(new URL('preguntas/ronda44-temas.json',import.meta.url),'utf8')),ids=new Set(T.TEMAS.map(t=>t.id));
 assert.equal(preguntas.length,160);assert.equal(preguntas.filter(p=>p.l==='en').length,50);assert.equal(preguntas.filter(p=>p.e==='servicio').length,50);assert.equal(new Set(preguntas.map(p=>p.t)).size,160);
 for(const p of preguntas)if(p.e==='servicio')assert.ok(p.c);else assert.ok(p.e.every(x=>ids.has(x)),p.t);
});
test('choosing which ones to ask is quick',()=>{T.temasCercanos('una');const t0=performance.now();for(let i=0;i<200;i++)T.temasCercanos('publiqué una solicitud hace días y el señor que contraté me dejó mal la cotización '.repeat(3));assert.ok((performance.now()-t0)/200<10);});
