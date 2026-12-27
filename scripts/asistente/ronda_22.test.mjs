// node --test scripts/asistente/ronda_22.test.mjs — documents edited once they are finished, from a document to a search and back, and people who write as they speak. No model.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
process.env.NEXT_PUBLIC_DIR_ENABLED='true';
const {rutaSinModelo,charlaLocal,documentoLocal}=await import('./_charla-local.mjs');
const ruta=await rutaSinModelo(),charlas=JSON.parse(readFileSync(new URL('charlas/ronda22-2026-12-24.json',import.meta.url),'utf8'));
const {malEn}=await import('./_documento-guardado.mjs');
const log=console.log;console.log=(...a)=>/^\[(?:asistente|ai-assistant)\]/.test(String(a[0]))?undefined:log(...a);
const re=(x,t)=>new RegExp(x).test(t);

test('40 conversations without the model',async t=>{
 assert.equal(charlas.length,40);assert.equal(charlas.filter(c=>c.l==='es').length,20);
 for(const [i,c] of charlas.entries())await t.test(`${i+1}. ${c.a} ${c.l} ${c.t.join(' / ')}`,async()=>{
  const {salida,guardado,confirma}=c.fin?await documentoLocal(ruta,c.t,c.l):{salida:await charlaLocal(ruta,c.t,c.l)};
  const mal=(c.v??[]).filter(([n,que,x])=>re(x,salida[n-1])!==(que==='si')).map(([n,que,x])=>`turn ${n} ${que} ${x}`);
  // `modelo`: it has to be translated. Without the model nothing is saved in the wrong language.
  if(c.modelo)assert.equal(guardado??null,null);
  assert.deepEqual([...mal,...(c.fin&&!c.modelo?malEn(c.fin,guardado):[])],[],salida.map((r,n)=>`> ${c.t[n]}\n${r.replace(/^/gm,'   ')}`).join('\n')+`\n${JSON.stringify(confirma)}`);
 });
 assert.equal(ruta.llamadas.length,0);
});

/** The saved document of one conversation. */
const guarda=async(l,...t)=>(await documentoLocal(ruta,t,l)).guardado;
const lineas=q=>q.items.map(i=>[i.description,i.quantity,i.unit_price]);
const cobra=async(l,...t)=>{const q=await guarda(l,...t);assert.ok(q,t.join(' / '));return q;};

test('a quote is changed after it is finished, and nothing else in it moves',async()=>{
 const base=['hacer una cotización','sellar techo 90 mil, cambiar 4 láminas a 12 mil cada una','no','Luis Mora','no'];
 assert.deepEqual(lineas(await cobra('es',...base,'no eran 4, eran 6','listo')),[['Sellar techo',1,90000],['Cambiar láminas',6,12000]]);
 assert.equal((await cobra('es',...base,'no es Luis Mora, es Luis Morales','listo')).clientName,'Luis Morales');
 assert.deepEqual(lineas(await cobra('es',...base,'saque lo de sellar el techo','no, mejor déjelo como estaba','listo')),[['Sellar techo',1,90000],['Cambiar láminas',4,12000]]);
 // With two works, an amount alone says of none: it is asked and never put on one of them.
 const {salida}=await documentoLocal(ruta,[...base,'ponga 100 mil'],'es');assert.match(salida.at(-1),/No apliqué este cambio/);assert.match(salida.at(-1),/₡90\.000/);
 const uno=['hacer una cotización','pintar portón 60 mil','no','Ana Rojas','no'];
 assert.deepEqual(lineas(await cobra('es',...uno,'mejor ponga 75 mil','listo')),[['Pintar portón',1,75000]]);
 const nota=await cobra('es',...uno,'ponga garantía de 3 meses','listo');assert.deepEqual(lineas(nota),[['Pintar portón',1,60000]]);assert.match(nota.notes,/3 meses/);
 const usd=['quote','window cleaning $15 each, 12 windows','Bay View Condos','no'];
 assert.deepEqual(lineas(await cobra('en',...usd,'it was 14 windows, not 12','done')),[['Window cleaning',14,15]]);
 assert.deepEqual(lineas(await cobra('en',...usd,'the price is $18 not $15','done')),[['Window cleaning',12,18]]);
 assert.equal((await cobra('en',...usd,"wrong client, it's Bay Vista Condos",'done')).clientName,'Bay Vista Condos');
});
test('an amount told before the work waits for it',async()=>{
 assert.deepEqual(lineas(await cobra('es','hacer una cotización','15 mil, 4 visitas','cortar el zacate','cada una','Rita Mora','no','listo')),[['Cortar el zacate (visitas)',4,15000]]);
 assert.deepEqual(lineas(await cobra('en','make a quote','$25, 3 hours','gutter cleaning','total','Kim Reed','no','done')).map(x=>x[2]),[25]);
 assert.deepEqual(lineas(await cobra('en','make a quote','$80','lawn care','no','Kim Reed','no','done')),[['Lawn care',1,80]]);
});
test('numbers said in words are read whole',async()=>{
 const {montosDe,lineasDichas}=await import('../../src/lib/asistente/flujos/documentos/lineas.ts');
 for(const [t,n] of [['treinta y cuatro mil quinientos',34500],['veintitrés mil',23000],['ciento veinte mil',120000],['doscientos cincuenta y cinco mil',255000],['quince mil',15000],['34 mil quinientos',34500],['dos mil quinientos',2500]])assert.deepEqual(montosDe(t),[n],t);
 assert.deepEqual(lineasDichas('son veintitrés sillas a treinta y cuatro mil quinientos cada una y ciento veinte mil de instalación').lineas.map(l=>[l.descripcion,l.cantidad,l.precio]),[['Sillas',23,34500],['Instalación',1,120000]]);
 // A work that starts with that letter keeps it.
 assert.deepEqual(lineasDichas('yeso 40 mil, yunque 15 mil').lineas.map(l=>l.descripcion),['Yeso','Yunque']);
});
test('the work and its price told as they speak open their quote; who asks for one does not',async()=>{
 assert.deepEqual(lineas(await cobra('es','le hice unas cortinas a una vecina y le cobro sesenta mil','no','Marta Solís','no','listo')),[['Unas cortinas',1,60000]]);
 assert.deepEqual(lineas(await cobra('en',"i'm going to build a fence for a client and charge him 450 dollars",'no','Rick Stone','no','done')).map(x=>x[2]),[450]);
 for(const t of ['ocupo una cotización de pintura para mi casa','cuánto le cobro a un señor por pintar una casa'])assert.doesNotMatch((await charlaLocal(ruta,[t],'es'))[0],/trabajo va a cotizar|Anotado/);
});
test('why they want another language is not a note of the quote',async()=>{
 const {idiomaDicho}=await import('../../src/lib/asistente/flujos/documentos/idioma.ts');
 for(const [t,i] of [['la clienta no entiende español, me la hace en inglés','en'],['my client only speaks Spanish so put it in Spanish','es'],['es gringo, pásela a inglés','en']]){const r=idiomaDicho(t);assert.equal(r?.idioma,i,t);assert.equal(r.resto,'',t);}
 assert.equal(idiomaDicho('atiendo clientes que hablan inglés'),null);
});
test('a letter: the last day, the place and who it is about',async()=>{
 const dice=g=>[g.carta.apertura,g.carta.porQueEncajo,g.carta.cierre].join('\n');
 const a=dice(await guarda('es','carta de renuncia','soy Kevin Soto, trabajo en Ferretería El Clavo como bodeguero','el último día es el viernes 9 de enero','pásela al 16','listo'));
 assert.match(a,/bodeguero en Ferretería El Clavo/);assert.match(a,/16 de enero/);assert.doesNotMatch(a,/ 9 de enero|pásela/i);
 const b=dice(await guarda('en','resignation letter','Coral Bay Rentals','Dana Price','June 4','make it June 11','done'));
 assert.match(b,/Coral Bay Rentals/);assert.match(b,/June 11/);assert.doesNotMatch(b,/June 4|make it/i);
 const c=dice(await guarda('es','ocupo una carta de recomendación para mi empleada Flor Ruiz, trabajó 3 años limpiando mi casa y es muy responsable','no fueron 3 años, fueron 5 años','me llamo Ana Castro','listo'));
 assert.match(c,/Flor Ruiz/);assert.match(c,/5 años/);assert.doesNotMatch(c,/3 años/);
});
test('a résumé: what is not the job, the study or the skill that was asked goes to its place',async()=>{
 const a=(await guarda('es','hacer currículum','salonera','Trabajé en Soda Mirna de 2018 a 2021 atendiendo mesas','estudio contabilidad en la UTN desde 2023','salonera','no','saqué el bachillerato en 2017','Excel, inglés básico','omitir','no','Marta Vega','omitir','omitir','no era 2018, era 2019','listo')).cv;
 assert.equal(a.experiencia.length,1);assert.match(a.experiencia[0].period,/2019/);assert.match(JSON.stringify(a.educacion),/Contabilidad/);assert.doesNotMatch(JSON.stringify(a.educacion),/Excel|Marta/);
 const b=(await guarda('es','Hacer currículum para Panadería Trigo Azul','dependiente','CAJERO DE SUPERMERCADO en Palí del 2015 al 2019','cobrar','manejo de caja, trabajo en equipo','no estudié','omitir','listo')).cv;
 assert.equal(b.titular,'Dependiente');assert.deepEqual(b.experiencia.map(x=>x.title),['Cajero de supermercado']);assert.equal(b.habilidades.length,2);assert.deepEqual(b.educacion,[]);
 const c=(await guarda('es','ola ocupo aser un curiculo','yo e trabajado cojiendo cafe toda la vida','con don Beto en Tarrazu','desde el 95','cojer cafe','no','no fui a la escuela','no','nada mas eso','listo')).cv;
 assert.equal(c.experiencia.length,1);assert.match(c.experiencia[0].period,/1995/);assert.match(JSON.stringify(c.experiencia[0]),/Don Beto/);assert.deepEqual(c.educacion,[]);
});
test('years as they are said; an age is not one',async()=>{
 const {periodoEn}=await import('../../src/lib/asistente/flujos/documentos/historia.ts');
 for(const [t,f] of [['desde el 95','1995 – Present'],['en el INS del 88 al 2003 limpiando','1988 – 2003'],['del 95 al 10','1995 – 2010'],['desde los 45 años',''],['del 3 al 15','']])assert.equal(periodoEn(t).fechas,f,t);
});

test('a treatment that the guide does not have is said so, without the amounts of another one',async()=>{
 const uno=async(t,l='es')=>(await charlaLocal(ruta,[t],l)).at(-1);
 for(const [t,l,x] of [['cuánto cobra un dentista por un implante','es','implante'],['how much is a dental implant?','en','dental implant']]){const r=await uno(t,l);assert.ok(r.includes(`"${x}"`),r);assert.doesNotMatch(r,/₡|\$\d/);}
 // Who does it, the words people use for a job of the guide, and an alias of the service.
 assert.match(await uno('cuánto cobra un dentista'),/Limpieza dental: de ₡/);/* No typical price since round 87. */assert.match(await uno('cuánto cobran por quitar una muela'),/Extracción[^\n]*₡/);
 /* One source only since round 87. */assert.match(await uno('cuánto cuesta una tutoría de química'),/no tengo un precio publicado/i);
});

test('what is not a name, a position or a skill never goes there',async()=>{
 const cv=async(l,...t)=>{const g=await guarda(l,...t);assert.ok(g,t[0]);return g.cv;};
 let d=await cv('es','hacer mi curriculum','de miscelánea','nunca he trabajado','noveno año','no, eso es todo','soy puntual y tengo licencia B1','omitir','Rosa Mora Vega','listo');
 assert.equal(d.nombre,'Rosa Mora Vega');assert.match(d.habilidades.join(),/Puntual/);
 // The position they apply for, and not «applying to».
 d=await cv('es','quiero mi cv para postular a chofer de camión','me llamo Iván Rojas Mora, 8888 4455','de 2015 a 2020 en Transportes Mora, chofer, repartía mercadería','no','omitir','omitir','omitir','listo');
 assert.match(d.titular,/^Chofer de cami/i);
 // Two jobs told one after the other: the second one does not take the place of the first.
 d=await cv('es','curriculum de cajera','trabajé en Súper La Canasta como 2 años, cobraba y acomodaba','y de 2018 a 2021 en una librería de Cartago, vendía útiles','cajera','no','omitir','omitir','omitir','listo');
 assert.equal(d.experiencia.length,2);assert.match(JSON.stringify(d.experiencia),/Canasta.*2 años|2 años.*Canasta/);assert.match(JSON.stringify(d.experiencia),/Librer/i);
 // An order about the document is not a skill.
 d=await cv('en','resume for a cashier','I was a cashier at Mega Market from 2018 to 2021, rang up customers','no','high school, 2014','no','can you take out my last job?','skip','skip','done');
 assert.ok(!(d?.habilidades??[]).some(x=>/take out/i.test(x)),JSON.stringify(d));
});
test('a quote: whose it is with their treatment, and a work that goes out',async()=>{
 const d=await guarda('es','cotizar limpieza para la señora Marta Ruiz: 40 metros a mil quinientos el metro y transporte 12 mil','el transporte ya no','no','sin iva','listo');
 assert.equal(d.clientName,'Marta Ruiz');assert.deepEqual(d.items.map(i=>[i.description,i.quantity,i.unit_price]),[['Limpieza, metros',40,1500]]);
});
test('«6 tomacorrientes a 8500, …» is each one, and «a 60 mil los dos» is both',async()=>{
 const {lineasDichas}=await import('../../src/lib/asistente/flujos/documentos/lineas.ts'),de=t=>lineasDichas(t).lineas.map(l=>[l.cantidad,l.precio]);
 assert.deepEqual(de('revisar tablero 45 mil, 6 lámparas a 8500, mano de obra 60000'),[[1,45000],[6,8500],[1,60000]]);assert.deepEqual(de('4 puertas a 12.500, pintura 30 mil'),[[4,12500],[1,30000]]);
 assert.equal(de('pintar 2 cuartos a 60 mil los dos').reduce((n,[c,p])=>n+c*p,0),60000);
});
test('a price for each page, more of them, and a table told in a roundabout way',async()=>{
 const de=async(l,...t)=>(await guarda(l,...t)).items.map(i=>[i.quantity,i.unit_price]);
 assert.deepEqual(await de('en','quote for Mark Reed, typing of 9 pages at $12 a page','no','actually 11 pages','no','done'),[[11,12]]);
 assert.deepEqual(await de('es','cotización para Ana Ruiz, corrección de 20 páginas a 2 mil la página y envío 3 mil','mejor 25 páginas','no','listo'),[[25,2000],[1,3000]]);
 const g=await guarda('es','necesito una cotización','vea es que le voy a hacer un portón a una señora y le voy a cobrar noventa mil','doña Rita Soto','no','listo');
 assert.deepEqual(g.items.map(i=>[i.description,i.unit_price]),[['Un portón',90000]]);
});
test('putting a price back, with its work named, is that price and never a note',async()=>{
 const g=await guarda('es','cotización para Ana Ruiz, pintar sala 90 mil y puerta 25 mil','la sala a 95 mil','no, deje la sala en 90 mil como estaba','no','listo');
 assert.deepEqual(g.items.map(i=>i.unit_price),[90000,25000]);assert.equal(g.notes,'');
 const h=await guarda('en','quote for Mark Reed, paint the porch $300 and fix gate $80','no','leave the porch at $250','no','done');assert.deepEqual(h.items.map(i=>i.unit_price),[250,80]);
});
