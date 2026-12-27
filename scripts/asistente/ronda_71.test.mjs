// node --test scripts/asistente/ronda_71.test.mjs
// Round 71: past stays past, what was told is not asked for, two lines for the boss always come, nobody waits for a model that does not answer, a sum goes on
// with «dollars btw» and «and with VAT», and the plain questions have a true answer or say that it is not known. The readings are invented.
import test from 'node:test';
import assert from 'node:assert/strict';
Object.assign(process.env,{NEXT_PUBLIC_DIR_ENABLED:'true',DIR_ENABLED:'true',PRO_ENABLED:'true',ASISTENTE_COTIZACIONES:'on',ASISTENTE_FLUJOS:''});
const {rutaLocal}=await import('./_ruta-local.mjs');
let suma=null,escrito=null,doc=null,cuelga=null;
const ruta=await rutaLocal({guiada:true,ia:async(_,i)=>{
 const s=i.messages[0].content,da=x=>{if(!x)throw Error('sin modelo');return {response:JSON.stringify(x)};};
 if(cuelga?.test(s))return new Promise(()=>{});
 if(/qué ESCRITO o DOCUMENTO necesita/.test(s))return da(escrito);
 if(/mientras prepara/.test(s))return da(doc);
 if(/Diga qué es cada número/.test(s))return da(suma&&{...suma,...(/\b(?:vat|iva)\b/i.test(i.messages[1].content)?{iva:'sumar'}:{})});
 throw Error('otra');}});
const log=console.log;console.log=(...a)=>/^\[(?:asistente|ai-assistant)\]/.test(String(a[0]))?undefined:log(...a);
const {charla}=await import('./_varios-turnos.mjs');
const {enSuTiempo}=await import('../../src/lib/asistente/tiempo-verbal.ts');
const {comprobarDocumento}=await import('../../src/lib/asistente/documento-leido.ts');
const {sinLoDicho}=await import('../../src/lib/asistente/falta.ts');
const {comprobarEscrito,decirEscrito,mensajeCorto,nombraPapel}=await import('../../src/lib/asistente/otra-carta.ts');
const {comprobarLectura,hacerCuenta,valeLeerla}=await import('../../src/lib/asistente/cuenta-leida.ts');
const {aTiempo}=await import('../../src/lib/asistente/a-tiempo.ts');
const {respuestaGeneral}=await import('../../src/lib/asistente/respuestas-generales.ts');
const ultimo=async(t,l)=>(await charla(ruta,t,l)).at(-1).texto;
const cuenta=(x,d,l='es')=>{const k=comprobarLectura({clase:'suma',pide:'total',...x},d,false,l);return k&&!('falta' in k)&&!('ofertas' in k)?hacerCuenta(k,l):k;};
const general=(t,o={})=>respuestaGeneral(t,{antes:[],dichos:[],l:'es',hoy:'2026-12-27',era:()=>false,...o});

test('a sentence keeps the time they said it in, in Spanish and in English',()=>{
 for(const [x,d,sale] of [['Cuido a mi abuela.',['tambien cuide a mi abuela'],'Cuidé a mi abuela.'],['Trabajé en una soda.',['trabajo en una soda'],'Trabajo en una soda.'],['Vendo ropa.',['vendi ropa por facebook'],'Vendí ropa.'],['Soy cocinera en un hotel.',['era cocinera en un hotel'],'Fui cocinera en un hotel.'],['Cuido niños.',['ahora cuido niños','ya no cuido niños'],'Cuidaba niños.']])assert.equal(enSuTiempo(x,d,'es'),sale,x);
 for(const [x,d,sale] of [['I work at a hostel.',['i worked at a hostel 2 yrs'],'I worked at a hostel.'],['I worked at a hostel.',['i work at a hostel'],'I work at a hostel.'],['I take care of my grandma.',['took care of my grandma'],'I took care of my grandma.'],['I am a line cook.',['i was a line cook'],'I was a line cook.'],['I clean houses.',['i dont clean houses anymore'],'I cleaned houses.']])assert.equal(enSuTiempo(x,d,'en'),sale,x);
 // What is already right, or is another job, is not touched.
 for(const [x,d,l] of [['Trabajo en un hotel.',['trabaje en una soda','ahora trabajo en un hotel'],'es'],['Busco trabajo de cocinera.',['trabaje de cocinera'],'es'],['Tengo 3 años de experiencia.',['trabaje 3 años'],'es'],['Soy de Cartago.',['era cajera','soy de cartago'],'es'],['Mi mamá trabajaba conmigo.',['mi mama trabajo conmigo'],'es'],['I drive a truck.',['i drove a bus','now i drive a truck'],'en'],['I am looking for work.',['worked at a bar'],'en']])assert.equal(enSuTiempo(x,d,l),x,x);
 const k=comprobarDocumento({quiere:'texto',texto:['Trabajé en una soda.','Cuido a mi abuela.'],falta:[]},['trabaje en una soda','tambien cuide a mi abuela'],'es');assert.equal(k.texto,'Trabajé en una soda. Cuidé a mi abuela.');
});
test('what was told is not asked for, also when it was told that there is none',()=>{
 assert.deepEqual(sinLoDicho(['su nombre','estudios','su teléfono'],['no termine el cole']),['su nombre','su teléfono']);
 assert.deepEqual(sinLoDicho(['otros trabajos o estudios','su nombre'],['no termine el cole']),['su nombre']);
 assert.deepEqual(sinLoDicho(['su teléfono','experiencia'],['no tengo telefono','nunca he trabajado']),[]);
 assert.deepEqual(sinLoDicho(['education','work experience','your name'],['i dropped out of high school','never had a job']),['your name']);
 assert.deepEqual(sinLoDicho(['estudios','su teléfono'],['trabaje en una soda']),['estudios','su teléfono']);
});
test('two lines for the boss: short, without the note about tools, and never lost when the model does not come',async()=>{
 const dichos=['what do i send my boss? im sick tomorrow and cant go'];
 const k=comprobarEscrito({tipo:'otro',nombre:'sick note',idioma:'en',texto:['Good morning. I am sick and I cannot go tomorrow, [date].','[your name]'],falta:['the date','your name']},dichos,'en');assert.equal(k.texto,'Good morning. I am sick and I cannot go tomorrow.');assert.deepEqual(k.falta,[]);
 assert.doesNotMatch(decirEscrito(k,'en',!nombraPapel(dichos)),/There is no tool|brackets/);assert.equal(nombraPapel(['ocupo una carta de renuncia']),true);
 assert.deepEqual(mensajeCorto(dichos,'en'),{clave:'msjEnfermo',dia:' tomorrow'});assert.deepEqual(mensajeCorto(['que le digo a mi jefe, voy a llegar tarde hoy'],'es'),{clave:'msjTarde',dia:' hoy'});
 // A child is not the one who writes, and two days are not one.
 assert.equal(mensajeCorto(['como le digo a mi jefe que mi hijo esta enfermo'],'es').clave,'msjCompletar');
 escrito=null;assert.match(await ultimo(dichos,'en'),/I am sick and I will not be able to go to work tomorrow/);
 assert.match(await ultimo(['que le digo a mi jefe, estoy enfermo y mañana no puedo ir']),/no voy a poder ir a trabajar mañana/);
 // «Mi hija», when it is a son, is left out.
 {const fuera=[];comprobarEscrito({tipo:'otro',idioma:'es',texto:['Mi hija falta el viernes.','Mi hijo falta el viernes.'],falta:[]},['mi hijo va a faltar el viernes, que le digo a la maestra'],'es',fuera);assert.deepEqual(fuera,['Mi hija falta el viernes.']);}
 // A simple message to the landlord is not something to sign.
 assert.equal(comprobarEscrito({tipo:'otro',nombre:'acuerdo de pago',idioma:'es',texto:['Le puedo dar 100 mil el 30.'],falta:[]},['que le mando al casero, le debo 180 mil y le puedo dar 100 mil el 30'],'es').legal,false);
 assert.match(await ultimo(['mi hijo convulsiona, qué le digo a la maestra']),/9-1-1/);
});
test('nobody waits: the late one is asked again, the first that comes counts, and all share one deadline',async()=>{
 let n=0;const t0=Date.now(),segunda=aTiempo(()=>++n===1?new Promise(()=>{}):Promise.resolve('dos'),Date.now()+4000);assert.equal(await segunda('m',{max_tokens:100}),'dos');assert.equal(n,2);assert.ok(Date.now()-t0<2500);
 n=0;const rapida=aTiempo(async()=>{n++;return 'uno';},Date.now()+4000);assert.equal(await rapida('m',{max_tokens:100}),'uno');assert.equal(n,1);
 await assert.rejects(aTiempo(()=>new Promise(()=>{}),Date.now()+500)('m',{}),/sin tiempo/);await assert.rejects(aTiempo(async()=>'x',Date.now()-1)('m',{}),/sin tiempo/);
 cuelga=/./;const t1=Date.now(),r=await ultimo(['what do i send my boss? im sick tomorrow and cant go'],'en'),ms=Date.now()-t1;cuelga=null;assert.match(r,/I am sick/);assert.doesNotMatch(r,/I cannot help/);assert.ok(ms<6000,`${ms} ms`);
});
test('a sum that is open goes on with the currency, the tax or one amount more; a third and cents are read',async()=>{
 for(const x of ['dollars btw','y con iva?','and with vat?','its dollars','cuanto es'])assert.equal(valeLeerla(['labor 420','parts 85',x],true),true,x);
 for(const x of ['gracias','busco pintor en Heredia','somos de Heredia'])assert.equal(valeLeerla(['labor 420','parts 85',x],true),false,x);
 const d=['7 windows at 240 dollars each','they pay a third up front, how much is left'];assert.match(cuenta({renglones:[{que:'windows',veces:[7],precio:240}],adelanto_pct:33.33},d,'en'),/A third is \$560, and \$1,120 is left/);
 assert.match(cuenta({renglones:[{que:'fence',veces:[40],precio:0.9}]},['40 feet of fence at 90 cents a foot, how much'],'en'),/= \$36/);
 suma={clase:'suma',renglones:[{que:'labor',precio:420,rebaja_pct:15},{que:'parts',precio:85}],pide:'total'};assert.match(await ultimo(['i did 420 of labor for a client, 15% off, plus 85 of parts, whats the total','dollars btw','and with vat?'],'en'),/\$499\.46/);suma=null;
 assert.match(await ultimo(['son 45 y 20','y lo otro eran 15','dolares']),/\$45 \+ \$20 \+ \$15 = \$80/);
});
test('the aguinaldo: how it is worked out, the sum with what they said, and when it is due',async()=>{
 assert.match(await ultimo(['como le calculo el aguinaldo a la señora q me limpia 2 dias por semana','le pago 15 mil por dia','entro en marzo']),/₡15\.000 × 2 días × 39 semanas = ₡1\.170\.000\n₡1\.170\.000 ÷ 12 = ₡97\.500/);
 assert.match(await ultimo(['gano 320 mil al mes y trabaje 4 meses, cuanto me toca de aguinaldo']),/₡106\.667/);
 assert.equal(general('cuando se paga el aguinaldo').clave,'genAguinaldoTarde');assert.equal(general('cuando se paga el aguinaldo',{hoy:'2026-12-05'}).clave,'genAguinaldoCuando');
 assert.equal(general('busco un abogado, no me pagan el aguinaldo y ocupo una carta'),null);
});
test('SINPE for a visitor, the septic tank, a guy for the house, a name in Spanish: an answer, and not a list',async()=>{
 const en=await charla(ruta,['can i use sinpe as a tourist','ok then how do i pay the plumber'],'en');assert.match(en[0].texto,/account in colones.*passport/s);assert.match(en[1].texto,/cash, card or bank transfer/);
 assert.match(await ultimo(['how often do i pump the septic tank'],'en'),/did not find an official period for Costa Rica.*3 to 5 years.*Do not open it/s);
 for(const x of ['need a guy for stuff around the house','looking for someone to fix a bunch of things at my place'])assert.match(await ultimo([x],'en'),/What has to be done first/,x);
 assert.match(await ultimo(['ocupo a alguien para unos arreglos de la casa']),/¿Qué hay que hacer primero/);assert.match(await ultimo(['i need a guy'],'en'),/What do you need the person for/);
 assert.match(await ultimo(['my gutters are falling off','what are they called in spanish'],'en'),/"canoas"/);
 assert.equal(general('busco un plomero en Heredia'),null);assert.equal(general('necesito un electricista para la casa'),null);
});
test('what is not known is said, with who does know it',async()=>{
 for(const [x,re] of [['me pueden cobrar iva por cortar el zacate?',/Ministerio de Hacienda/],['que dia pasa la basura en escazu',/municipalidad/],['cada cuanto hay que pintar la casa',/No tengo un plazo verificado/]]){const r=await ultimo([x]);assert.match(r,re,x);assert.doesNotMatch(r,/No le entendí|Con eso no puedo/,x);}
 // With a list on the screen, «how often» is for them.
 assert.match(await ultimo(['ocupo pintor en escazu','cada cuanto hay que hacerlo']),/Los perfiles no lo dicen|También quiero saber|quien haga|quien le interese/i);
});
