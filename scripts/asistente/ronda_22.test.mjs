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
 for(const [t,l,x] of [['cuánto cuesta la castración de un gato','es','castración de un gato'],['cuánto cobra un dentista por una corona','es','corona'],['how much is a dental crown?','en','dental crown']]){const r=await uno(t,l);assert.ok(r.includes(`"${x}"`),r);assert.doesNotMatch(r,/₡|\$\d/);}
 // Who does it, the words people use for a job of the guide, and an alias of the service.
 assert.match(await uno('cuánto cobra un dentista'),/Limpieza dental: de ₡/);assert.match(await uno('cuánto cobran por quitar una muela'),/Extracción[^\n]*: de ₡/);
 assert.match(await uno('cuánto cuesta una tutoría de química'),/Tutoría académica por hora/);
});
