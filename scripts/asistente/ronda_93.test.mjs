/**
 * ROUND 93 (27-Dec-2026). One message that speaks of another one: a payment in thousands, half an hour, a price by quantity, somebody who does not pay; what
 * a paper said and nobody told; and the letter that did not end. No model is asked: the readers are given what the model answered.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {conCatalogo,sinCatalogo} from './_carga.mjs';
import {rutaLocal} from './_ruta-local.mjs';
import {charla} from './_varios-turnos.mjs';
Object.assign(process.env,{NEXT_PUBLIC_DIR_ENABLED:'true',DIR_ENABLED:'true',PRO_ENABLED:'true',ASISTENTE_COTIZACIONES:'on',ASISTENTE_FLUJOS:''});
const L='../../src/lib/asistente/';
const {comoLoDijo,loQueVaGratis}=await import(L+'como-lo-dijo.ts'),{conCantidades}=await import(L+'cantidad-que-cambia.ts'),{cuentaEnElTexto}=await import(L+'cuenta-en-el-texto.ts');
const {sinAnoDeMas,comprobarEscrito,textoFinal,esOtroEscrito}=await import(L+'otra-carta.ts'),{conSuTiempo}=await import(L+'documento-leido.ts'),{termino,sinCierre,quienEs}=await import(L+'conserva-lo-dicho.ts');
const {revisar,tiemposPerdidos,delModelo}=await import(L+'modelo-primero.ts'),{objetivoDe}=await import(L+'objetivo.ts'),{valeLeerla}=await import(L+'cuenta-leida.ts');
const {setCustomCategories,getCustomCategories}=await import('../../src/lib/data/categories.ts');
const suyos=(...xs)=>xs.map(content=>({role:'user',content}));

test('amounts said in one message about another one',()=>{
 assert.deepEqual(comoLoDijo(['cobro 9 mil la hora','fueron 3 horas y media']),['cobro 9 mil la hora','fueron 3.5 horas']);
 assert.equal(comoLoDijo(['vendí una sala en 280 mil','me dio 100 y el resto en 4 pagos'])[1],'me dio 100 mil y el resto en 4 pagos');
 assert.equal(comoLoDijo(['son 350 mil','ya le pagué 150'])[1],'ya le pagué 150 mil');
 assert.equal(comoLoDijo(['quiere 120 tamales','a 1300 cada uno, y si son más de 100 a 1200'])[1],'a 1200 cada uno');
 assert.equal(comoLoDijo(['quiere 80 tamales','a 1300 cada uno, y si son más de 100 a 1200'])[1],'a 1300 cada uno');
 assert.deepEqual(comoLoDijo(['instalé 3 abanicos en 54 mil','el cliente quiere 2 más al mismo precio']),['instalé 5 abanicos a 18000 cada uno','total']);
 assert.equal(comoLoDijo(['i sold 4 chairs for 100 dollars','she wants 2 more at the same price'])[0],'i sold 6 chairs at $25 each');
});
test('and what can be read in another way stays as it was said',()=>{
 for(const xs of [['son 12 mil','me dio 100'],['son 350 mil','me dio 100 colones'],['it is 350 dollars','he gave me 100'],['3 puertas a 20 mil y 2 ventanas a 15 mil','quiere 2 más al mismo precio'],['más de 100 personas llegaron'],['cobro 9 mil la hora','fueron 3 horas']])assert.deepEqual(comoLoDijo(xs),xs);
});
test('a new count that names the thing takes the place of the old one',()=>{
 const uno=(...x)=>conCantidades(x).xs[0];
 assert.equal(uno('lavar 4 sillones a 12 mil cada uno','y una alfombra en 18 mil','me dijo que los sillones son 5'),'lavar 5 sillones a 12 mil cada uno');
 assert.equal(uno('install 6 windows at 85 dollars each','they already have 2 of the windows'),'install 4 windows at 85 dollars each');
 assert.equal(uno('poda de 7 árboles a 25 mil cada uno','2 los hace el cliente'),'poda de 5 árboles a 25 mil cada uno');
 assert.equal(uno('una cotización de 40 empanadas a 700','y 3 litros de fresco a 2500 cada litro','mejor 60 empanadas'),'una cotización de 60 empanadas a 700');
 /* Of which line it is, not known: left to the next readers, with no doubt raised. */assert.equal(conCantidades(['pintar 3 cuartos por 90 mil','mejor 4 cuartos']).duda,-1);
 assert.equal(uno('pintar 2 cuartos a 65 mil cada uno','los cuartos son grandes'),'pintar 2 cuartos a 65 mil cada uno');
});
test('the bare «the chairs are 5» is written over before the model reads the sum',()=>{
 const xs=['wash 4 chairs at 12 dollars each','the chairs are 5'];assert.equal(conCantidades(xs,true).xs[0],'wash 5 chairs at 12 dollars each');assert.equal(conCantidades(xs).xs[0],xs[0]);
});
test('what goes free is asked about, and never left out in silence',()=>{
 assert.match(loQueVaGratis(['35 dollars an hour','2 hours a week for 6 weeks','first class is free'],'en'),/comes off/);
 assert.equal(loQueVaGratis(['3 puertas a 20 mil','el transporte va gratis'],'es'),null);assert.equal(loQueVaGratis(['is the first visit free'],'en'),null);
});
test('who does not pay is not one of those who split',()=>{
 assert.match(cuentaEnElTexto(['we split a 156 dollar dinner','there were 6 of us but the birthday girl doesnt pay','plus 10% tip'],'en'),/Between 5: \$171\.60 ÷ 5 = \$34\.32/);
 assert.match(cuentaEnElTexto(['somos 6 y la cena son 60 mil','mi mamá no paga','10% de propina'],'es'),/Entre 5: .*₡13\.200/);
 assert.equal(cuentaEnElTexto(['somos 8 y la cuenta fue 96 mil','los niños no pagan','10% de propina'],'es'),null);
 assert.match(cuentaEnElTexto(['somos 8, la cuenta fue 96 mil y 10% de propina'],'es'),/Entre 8/);
});
test('a paper has no year that was not said, and asks only for its gaps',()=>{
 assert.equal(sinAnoDeMas('Laboró de marzo a octubre de 2026.',['de marzo a octubre'],true),'Laboró de marzo a octubre de [año].');
 assert.equal(sinAnoDeMas('Laboró de marzo a octubre de 2025.',['de marzo a octubre de 2025'],true),'Laboró de marzo a octubre de 2025.');
 assert.equal(sinAnoDeMas('San José, 27 de diciembre de 2026.',['una carta'],true),'San José, 27 de diciembre de 2026.');
 const x=comprobarEscrito({tipo:'otro',nombre:'carta de recomendación',idioma:'es',texto:['Recomiendo a Marielos, que trabajó en mi casa 11 años.','[su nombre]'],falta:['su nombre','el número de cédula de Marielos']},['una carta de recomendación para la señora que trabajó en mi casa','se llama Marielos, 11 años'],'es');
 assert.deepEqual(x.falta,['su nombre']);
 const c=(...texto)=>comprobarEscrito({tipo:'otro',nombre:'constancia de trabajo',idioma:'es',texto,falta:[]},['hágame una constancia de que el muchacho trabajó conmigo'],'es').texto;
 assert.match(c('A quien interese: Hago constar que [nombre del muchacho] trabajó conmigo.'),/Hago constar/);assert.equal(c('Para los fines que el interesado estime convenientes.','[su nombre]'),'');
});
test('the years of a trade are not of the last place',()=>{
 assert.deepEqual(conSuTiempo(['Trabajé como cocinera en un comedor escolar durante 15 años.'],['para la hoja de vida: cocinera, 15 años','empecé en la soda de mi mamá y después en un comedor escolar'],'es'),['Tengo 15 años de experiencia como cocinera.','Trabajé como cocinera en un comedor escolar.']);
 const suyo=['Trabajé en una soda durante 3 años.'];assert.deepEqual(conSuTiempo(suyo,['trabajé en una soda 3 años'],'es'),suyo);
});
test('they are done: the whole text, with the name they just gave',()=>{
 for(const x of ['cierre la carta ya','termine el currículum','finish it','wrap it up please','Tobias Renner. finish it','listo','ya'])assert.ok(termino(x,false),x);
 for(const x of ['gracias','cierre con una frase bonita','close the door','cómo cierro la carta','terminé el colegio'])assert.ok(!termino(x,false),x);
 assert.equal(sinCierre('Tobias Renner. finish it'),'Tobias Renner');assert.equal(sinCierre('i worked in a hotel. done'),null);
 assert.equal(quienEs([{role:'assistant',content:'You can still add: your name.'}],'Tobias Renner. finish it',null,()=>false).nombre,'Tobias Renner');
 const t=textoFinal('Recomiendo a Marielos. [su nombre]','es');assert.ok(esOtroEscrito(t));assert.doesNotMatch(t,/\?|[«»“”]/);
});
test('«listo», with a text in sight, gives that text whole and with no model',async()=>{
 const ruta=await rutaLocal({guiada:true,ia:async(_,i)=>{if(!/qué ESCRITO o DOCUMENTO/.test(i.messages[0].content))throw new Error('no model');return {response:JSON.stringify({tipo:'otro',nombre:'constancia de trabajo',idioma:'es',texto:['Hago constar que Kevin Solís trabajó conmigo de marzo a octubre de 2026.','[su nombre]'],falta:['su nombre']})};}});
 const r=(await charla(ruta,['hágame una constancia de que Kevin Solís trabajó conmigo de marzo a octubre','listo'],'es')).map(x=>x.texto);await ruta.cerrar?.();
 assert.match(r[0],/octubre de \[año\]/);assert.match(r[1],/^Este es el texto final:\n"Hago constar que Kevin Solís .*\[año\]/);assert.doesNotMatch(r[1],/2026|\?/);
});
test('the model first: what was told and lost, and duties nobody told',()=>{
 assert.deepEqual(tiemposPerdidos(['manejo tráiler','6 años en una empresa de Limón y antes 2 en una bananera'],'Conductor con [cantidad] años, Limón'),['6 años','2 años']);
 assert.deepEqual(tiemposPerdidos(['tengo 45 años'],'x'),[]);assert.deepEqual(tiemposPerdidos(['6 años','perdón, 7 años'],'7 años'),[]);
 const de=(t,...d)=>revisar(t,suyos(...d),'en').fallos.map(f=>f.que).join(' ');
 const carta='I am applying for the barista job in Santa Ana. I worked at a bakery for one summer, where I served customers and kept the work area clean. I can talk whenever you want. Sincerely, [your name]';
 assert.match(de(carta,'write a cover letter for a barista job in Santa Ana','i worked at a bakery for one summer'),/served customers/);
 assert.doesNotMatch(de(carta,'write a cover letter for a barista job in Santa Ana','i worked at a bakery for one summer, i served customers and cleaned'),/served customers/);
 assert.match(de(`I'm a barista with experience at a bakery. ${carta}`,'write a cover letter for a barista job in Santa Ana','i worked at a bakery for one summer'),/es el que busca/);
});
test('the model first: 100 of 280 mil, and a wet roof',()=>{
 const x=revisar('Cada pago: ₡{{(280000-100000)/4}}.',suyos('vendí una sala en 280 mil a pagos','me dio 100 y el resto en 4 pagos'),'es');assert.equal(x.texto,'Cada pago: ₡45.000.');assert.deepEqual(x.fallos,[]);
 const f=t=>revisar(t,suyos('tengo una gotera en el techo','solo cuando llueve'),'es').fallos.some(y=>/techo/.test(y.que));
 assert.ok(f('Suba con lluvia y mire dónde se moja primero.'));assert.ok(!f('No suba al techo con lluvia ni mojado.'));
});
test('the model first: what is only worth improving never loses the answer',async()=>{
 const cv='Currículum\nGreivin Chaves\nConductor de tráiler\nLimón, [fechas]\nLicencia B3',charla=suyos('quiero mi curriculum, manejo tráiler, licencia B3','6 años en Limón, me llamo Greivin Chaves');let n=0;
 const x=await delModelo(charla,'es',async()=>{n++;return {response:cv};},{hasta:Date.now()+9000,primero:async()=>true,apoyo:false});
 assert.equal(n,2);assert.equal(x.texto,cv);
});
test('eyes: of Oftalmología when it is approved, of the specialist when it is not, and never «Cataratas»',()=>{
 const frases=['oftalmólogo','oculista','médico de los ojos','cirugía de cataratas','eye surgeon','cataract surgery'],antes=getCustomCategories();
 try{
  sinCatalogo();for(const x of frases)assert.equal(objetivoDe(x,'es')?.servicio,'medico_especialista',x);
  conCatalogo();const vis=getCustomCategories();setCustomCategories([...vis.filter(c=>c.id!=='oftalmologia'),{id:'oftalmologia',label:'Oftalmología',labelEn:'Ophthalmology',groupId:'salud'}],[],true);
  for(const x of frases)assert.equal(objetivoDe(x,'es')?.servicio,'oftalmologia',x);
 }finally{setCustomCategories(antes,[],true);}
});
test('to split a bill is not an air conditioner, and what was done and charged is a sum',()=>{
 assert.notEqual(objetivoDe('we split a 156 dollar bill','en')?.servicio,'aire_acondicionado');assert.equal(objetivoDe('split','es')?.servicio,'aire_acondicionado');
 assert.ok(valeLeerla(['instalé 3 abanicos en 54 mil']));assert.ok(!valeLeerla(['ocupo instalar 3 abanicos']));
});

test('the model first: «listo» and «how much is it all» are of the text and the sum in sight; «gracias» is not',async()=>{
 const antes=process.env.ASISTENTE_ORDEN;process.env.ASISTENTE_ORDEN='1';process.env.ASISTENTE_PRIMERO_POR_MINUTO='20';
 try{
  const pidio=[],ruta=await rutaLocal({guiada:true,ia:async(m,i)=>{if(!/Usted es el asistente|You are the assistant/.test(i.messages[0].content))throw new Error('no model');const u=i.messages.at(-1).content;pidio.push(u);
   return {response:/constancia|listo/.test(u)?'CONSTANCIA\nHago constar que Kevin Solís trabajó conmigo.\n[su nombre]\n[su teléfono]':/free/.test(u)?'10 paid hours: 10 × $35 = ${{10*35}}.':/all/.test(u)?'It is ${{10*35}} in all.':'2 × 6 × $35 = ${{2*6*35}}.'};}});
  const a=(await charla(ruta,['hágame una constancia de que Kevin Solís trabajó conmigo','listo','gracias'],'es')).map(x=>x.texto);
  assert.match(a[1],/^CONSTANCIA/);assert.match(a[2],/gusto/);assert.ok(!pidio.includes('gracias'));
  const b=(await charla(ruta,['35 dollars an hour, 2 hours a week for 6 weeks','first class is free','so how much is it all'],'en')).map(x=>x.texto);
  assert.match(b[2],/\$350/);assert.doesNotMatch(b[2],/420/);await ruta.cerrar?.();
 }finally{if(antes===undefined)delete process.env.ASISTENTE_ORDEN;else process.env.ASISTENTE_ORDEN=antes;delete process.env.ASISTENTE_PRIMERO_POR_MINUTO;}
});
