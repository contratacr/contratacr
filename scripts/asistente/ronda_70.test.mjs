// node --test scripts/asistente/ronda_70.test.mjs
// Round 70: something to write to somebody is a document though nobody says «letter», no true sentence is lost, the resume is always finished, and square feet and corrected prices are worked out as said. The readings are invented: what is tested is what the code accepts, says and works out.
import test from 'node:test';
import assert from 'node:assert/strict';
Object.assign(process.env,{NEXT_PUBLIC_DIR_ENABLED:'true',DIR_ENABLED:'true',PRO_ENABLED:'true',ASISTENTE_COTIZACIONES:'on',ASISTENTE_FLUJOS:''});
const {rutaLocal}=await import('./_ruta-local.mjs');
let suma=null,escrito=null,doc=null,preguntas=[];
const ruta=await rutaLocal({guiada:true,ia:async(_,i)=>{
 const s=i.messages[0].content,u=i.messages[1]?.content??'',da=x=>{const y=typeof x==='function'?x(u):x;if(!y)throw Error('sin modelo');return {response:JSON.stringify(y)};};
 if(/qué ESCRITO o DOCUMENTO necesita/.test(s)){preguntas.push('escrito');return da(escrito);}
 if(/mientras prepara/.test(s)){preguntas.push('doc');return da(doc);}
 if(/Diga qué es cada número/.test(s))return da(suma);
 throw Error('otra');}});
const log=console.log;console.log=(...a)=>/^\[(?:asistente|ai-assistant)\]/.test(String(a[0]))?undefined:log(...a);
const {charla}=await import('./_varios-turnos.mjs');
const {comprobarLectura,hacerCuenta,valeLeerla}=await import('../../src/lib/asistente/cuenta-leida.ts');
const {comprobarEscrito,decirEscrito,escritoDe,valeLeerEscrito}=await import('../../src/lib/asistente/otra-carta.ts');
const {comprobarDocumento,decirDocumento,pideElTexto}=await import('../../src/lib/asistente/documento-leido.ts');
const {enSuIdioma}=await import('../../src/lib/asistente/falta.ts');
const {tareasDeTodero}=await import('../../src/lib/asistente/dos-pedidos.ts');
const lee=(x,d,l='es')=>comprobarLectura({clase:'suma',pide:'total',...x},d,false,l);
const cuenta=(x,d,l='es')=>{const k=lee(x,d,l);return k&&!('falta' in k)&&!('ofertas' in k)?hacerCuenta(k,l):k;};
const ultimo=async(t,l)=>(await charla(ruta,t,l)).at(-1).texto;

test('what to say to the boss, the landlord or the school is something to write; a search, a trade or a thank you is not',()=>{
 for(const x of ['what do i send my boss','need to tell my landlord the sink broke','how do i let my kids school know hes out friday','qué le pongo a la maestra','como le digo a mi jefe que no llego','tengo que avisarle al casero que me voy','quiero algo educado pa dejarles','can you make it something i can email them','al casero: no voy a poder pagar completo este mes','la maestra me pidio q justificara las tardias de mi hija','ocupo reclamar en la tienda, la lavadora no centrifuga'])assert.equal(valeLeerEscrito([x],false),true,x);
 for(const x of ['busco un plomero para mi jefe','necesito un pintor en Heredia','send me a plumber','quién arregla refris','how much is a painter','busco una tienda de lavadoras','ocupo que me reparen la lavadora'])assert.equal(valeLeerEscrito([x],false),false,x);
 assert.equal(valeLeerEscrito(['qué le digo a mi jefe','gracias'],true),false);
});
test('a true sentence stays: the hour, the thousands and what is written short are the same said another way',()=>{
 const da=(texto,d,l='es')=>comprobarEscrito({tipo:'otro',nombre:'nota',idioma:l,texto,falta:[]},d,l).texto;
 assert.match(da(['Tengo una cita en el EBAIS a las 3:30 p. m.'],['tengo cita en el EBAIS','a las 3 y media']),/3:30/);
 assert.match(da(['Recibí de doña Carmen la suma de 45.000 colones.','Pagó 20.000 en efectivo y 25.000 por SINPE.'],['me pagaron 45 mil','fue doña Carmen','20 en efectivo y 25 por sinpe']),/45\.000.*20\.000.*25\.000/);
 assert.match(da(['I will not be coming in tomorrow due to illness.'],['tell my boss im not coming in tmrw','im sick'],'en'),/illness/);
 assert.match(da(['Les solicito de la manera más amable que no dejen el portón tapado.'],['me tienen el portón tapado','algo para dejarles']),/amable/);
 // And what was not said still goes.
 assert.doesNotMatch(da(['Tengo cita a las 4:30 p. m.','Falté por la cita.'],['falté','la cita es a las 3 y media']),/4:30/);
 assert.doesNotMatch(da(['Falté el lunes 12 de enero.','Le escribo por mi ausencia.'],['falté el lunes']),/12/);
 assert.doesNotMatch(da(['Es una persona responsable.','Trabajó conmigo.'],['trabajó conmigo']),/responsable/);
});
test('a sentence that falls is written again once, and a fact in the middle of a paper is not a search',async()=>{
 const d=['hagame un recibo, me pagaron 45 mil','fue doña Carmen por lavar los sillones'];let n=0;
 const run=async()=>({response:JSON.stringify(n++?{tipo:'otro',nombre:'recibo',idioma:'es',texto:['Recibí 45 mil de doña Carmen por lavar los sillones.','[su nombre]'],falta:[]}:{tipo:'ninguno'})});
 assert.match((await escritoDe(d,'es',run,{},true)).texto,/doña Carmen/);assert.equal(n,2);
 n=0;const mal=async()=>({response:JSON.stringify({tipo:'otro',nombre:'recibo',idioma:'es',texto:n++?['Recibí 45 mil de doña Carmen.']:['Recibí 45 mil.','Pagó doña Carmen el 5 de mayo.'],falta:[]})});
 const k=await escritoDe(d,'es',mal);assert.match(k.texto,/Carmen/);assert.doesNotMatch(k.texto,/mayo/);assert.equal(n,2);
 n=0;assert.equal((await escritoDe(['hagame un recibo','busco un plomero en Heredia'],'es',async()=>{n++;return {response:'{"tipo":"ninguno"}'};},{},true)).tipo,'ninguno');assert.equal(n,1);
});
test('what is missing goes in the language of the chat, and is asked kindly',()=>{
 assert.deepEqual(enSuIdioma(['nombre completo','fecha','nombre del casero','número de apartamento'],'en'),['your name','the date',"the landlord's name"]);
 assert.deepEqual(enSuIdioma(['Full name','fecha','año'],'es'),['su nombre','la fecha']);
 const di=(falta,l)=>decirEscrito({tipo:'otro',nombre:'x',texto:'Le escribo.',falta,legal:false},l,true);
 assert.match(di(['la fecha'],'es'),/solo falta un dato: la fecha\. Si me lo escribe, lo agrego\./);
 assert.match(di(['the date','your name'],'en'),/missing: the date and your name\. Write them to me/);assert.doesNotMatch(di(['la fecha'],'es'),/Para completarlo, dígame/);
});
test('the resume: only what they told, the last correction, nothing unfinished as done',()=>{
 const d=['quiero mi curriculum','soy electricista, 14 años','tengo el titulo del INA','no perdon, el curso no lo termine'];
 const k=comprobarDocumento({quiere:'pregunta',texto:['Soy electricista con 14 años de experiencia.','Tengo el título del INA.','Soy bilingüe.','Tengo 20 años de experiencia.'],falta:['su nombre','logros'],confirmar:['14 años']},d,'es');
 assert.equal(k.texto,'Soy electricista con 14 años de experiencia.');assert.deepEqual(k.falta,['su nombre']);assert.deepEqual(k.confirmar,[]);assert.equal(k.quiere,'dato');
 assert.match(comprobarDocumento({quiere:'dato',texto:['Tengo el curso del INA sin terminar.'],falta:[]},d,'es').texto,/sin terminar/);
 assert.equal(comprobarDocumento({quiere:'otra',texto:['Soy electricista.']},d,'es'),null);
 assert.equal(comprobarDocumento({quiere:'pregunta',texto:['Soy electricista.']},[...d,'lleva foto?'],'es'),null);
 assert.equal(comprobarDocumento({quiere:'dato',texto:['Me operaron de la espalda.','No tengo título.']},['mi curriculum','me operaron de la espalda, no tengo título'],'es'),null);
 const w=comprobarDocumento({quiere:'estado',texto:['I waited tables for maybe a year.'],falta:[],confirmar:['maybe a year']},['cv please','waited tables, not sure how long, maybe a year','is it done?'],'en');
 assert.deepEqual(w.confirmar,['maybe a year']);assert.match(decirDocumento(w,'cv','en'),/paste it yourself in the Resume tool:\n"I waited tables/);
});
test('in the route: each fact brings the text so far with the empty tool; another matter and a boast leave it; off, the rules',async()=>{
 const t=['quiero hacer mi curriculum','trabaje 3 años en una ferreteria'];doc={quiere:'dato',texto:['Trabajé 3 años en una ferretería.'],falta:['su nombre'],confirmar:[]};
 const r=(await charla(ruta,t)).at(-1);assert.match(r.texto,/Así va el texto, solo con lo que me contó:\n"Trabajé 3 años en una ferretería\."/);assert.match(r.texto,/tab=cv&nuevo=1/);assert.doesNotMatch(r.texto,/[«»]/);
 assert.match(await ultimo([...t,'busco un plomero en Heredia']),/Fontanería/);
 assert.match(await ultimo([t[0],'hablo un poquito de ingles','ponga ingles avanzado, suena mejor']),/Eso no lo pongo/);
 preguntas=[];process.env.ASISTENTE_DOCUMENTO_LEIDO='off';assert.match(await ultimo(t),/Va en "Experiencia"/);assert.ok(!preguntas.includes('doc'));delete process.env.ASISTENTE_DOCUMENTO_LEIDO;
 doc=null;assert.match(await ultimo(t),/Va en "Experiencia"/);
 // With no model, a figure that corrects itself does not change the years of another job.
 assert.doesNotMatch(await ultimo(['i want a resume','did customer support 4 yrs at a phone company','then 2 yrs team lead, actually it was 1 year and a half','write it'],'en'),/support 1 /);
});
test('they told their work and ask for the text without saying «resume»: it is written',async()=>{
 assert.equal(pideElTexto(['soy niñera','cuide dos chiquitos 3 años','pongalo en texto']),'cv');assert.equal(pideElTexto(['im applying to a hostel front desk','before that retail in canada, 2 years','summary pls']),'cv');
 assert.equal(pideElTexto(['trabajo haciendo uñas desde la casa','5 años','me ayuda con un mensaje corto pa mandarles']),'carta');
 for(const t of [['busco niñera','3 años tiene mi hijo','pongalo en texto'],['soy niñera','busco trabajo','cuantos cobran'],['pongalo en texto']])assert.equal(pideElTexto(t),null,t[0]);
 doc={quiere:'texto',texto:['Cuidé dos niños por 3 años.'],falta:[]};assert.match(await ultimo(['soy niñera','cuide dos chiquitos 3 años, de 2 y 5','tengo curso de primeros auxilios','pongalo en texto']),/Cuidé dos niños por 3 años/);doc=null;
});
test('in the route: «what do i send my boss» gets a text; danger still goes first',async()=>{
 escrito={tipo:'otro',nombre:'absence note',idioma:'en',texto:['I will not be coming in tomorrow.','[Your name]'],falta:['fecha']};
 const r=await ultimo(['what do i send my boss, im not coming in tomorrow'],'en');/* Round 71: the message, without the note about tools and without asking a date that «tomorrow» already said. */assert.match(r,/^You can copy this text.*not be coming in tomorrow/s);assert.match(r,/More options/);assert.doesNotMatch(r,/There is no tool|the date/);assert.doesNotMatch(r,/fecha/);
 preguntas=[];assert.match(await ultimo(['mi hijo convulsiona, qué le digo a la maestra']),/9-1-1/);assert.deepEqual(preguntas,[]);escrito=null;
});
test('sums: a corrected price, square feet, who does not pay, their own share, and an amount with no place is asked',()=>{
 const t=cuenta({renglones:[{que:'jardín',precio:4500,veces:[3,5]}],sin_usar:[4000]},['fueron 3 dias de 5 horas','a 4 mil la hora','no mentira, quedamos en 4500 la hora']);assert.match(t,/₡67\.500/);assert.match(t,/Usé el precio que corrigió, no ₡4\.000/);assert.doesNotMatch(t,/De qué es/);
 assert.match(cuenta({renglones:[{que:'tile',precio:2.5,veces:[120]}]},['he charges $2.50 per sq ft','its 120 sq ft','total?'],'en'),/= \$300/);
 const s=cuenta({renglones:[{que:'fumigar',precio:150000}],personas:5,pagado:2000,pide:'cada_uno'},['salio en 150 mil','somos 6 casas','la casa 4 no va a poner nada','yo ya adelante 2 mil, cuenta en mi parte']);assert.match(s,/÷ 5 = ₡30\.000/);assert.match(s,/le faltan ₡28\.000/);
 assert.match(cuenta({renglones:[{que:'puerta',precio:20000}],sin_usar:[7000]},['la puerta son 20 mil','y 7 mil','total']),/No conté ₡7\.000\. ¿De qué es\?/);
 assert.match(lee({renglones:[{que:'vacuna',precio:14000}]},['vacuna 14 mil y 6','cuanto es']).falta,/6 mil más o una cantidad/);
 assert.equal(valeLeerla(['i gave him 50','30 more and the paint is 25','what do i owe him total']),true);
 assert.equal(valeLeerla(['cuanto cuesta pintar 2 cuartos y 1 sala']),false);
});
test('with no model: square feet are multiplied, and numbers nobody could place are asked about',async()=>{
 suma=null;assert.match(await ultimo(['the tile guy charges $2.50 per sq ft','its 120 sq ft'],'en'),/120 × \$2\.50 = \$300/);
 suma={clase:'suma',renglones:[{que:'x',precio:30000}],pide:'total'};assert.match(await ultimo(['i gave the guy 50 yesterday','he says 30 more and the paint is 25','so what do i owe him total'],'en'),/without being sure of what each number is/);suma=null;
});
test('several jobs for a handyman: which one first, and never one trade for all of them',async()=>{
 assert.deepEqual(tareasDeTodero('es q son varias cosas, una llave que gotea y colgar unas repisas',['ocupo un todero'],'es'),['una llave que gotea','colgar unas repisas']);
 assert.equal(tareasDeTodero('una llave que gotea',['ocupo un todero'],'es'),null);assert.equal(tareasDeTodero('una llave que gotea y colgar unas repisas',['hola'],'es'),null);
 assert.match(await ultimo(['ocupo un todero','una llave que gotea y colgar unas repisas']),/¿Con cuál empezamos\?.*\[Una llave que gotea\]/s);
});
test('paying for something else is not paying the site',async()=>{
 assert.doesNotMatch(await ultimo(['do i need to pay the marchamo if the car barely gets used'],'en'),/nothing to pay|ContrataCR is free/);
 for(const x of ['do i have to pay for this app','do i need to pay to use it'])assert.match(await ultimo([x],'en'),/free|nothing/i,x);assert.match(await ultimo(['tengo que pagar algo']),/gratis|no le paga|nada/i);
});
