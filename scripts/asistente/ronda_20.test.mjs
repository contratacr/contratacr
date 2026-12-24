// node --test scripts/asistente/ronda_20.test.mjs — documents from the first message to «Confirmar» when the model does not answer.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
process.env.NEXT_PUBLIC_DIR_ENABLED='true';
const {rutaSinModelo,charlaLocal,documentoLocal}=await import('./_charla-local.mjs');
const ruta=await rutaSinModelo(),charlas=JSON.parse(readFileSync(new URL('charlas/ronda20-2026-12-24.json',import.meta.url),'utf8'));
const lib=f=>import(new URL(`../../src/${f}`,import.meta.url).href);
const {desgloseQuote,quoteTotals}=await lib('lib/quotes.ts');
const log=console.log;console.log=(...a)=>/^\[(?:asistente|ai-assistant)\]/.test(String(a[0]))?undefined:log(...a);
const re=(x,t)=>new RegExp(x).test(t);

/** What is wrong with the saved document, in words. */
export function malEn(f,g){
 if(!g)return ['no document'];
 const mal=[],ver=(que,x,v)=>{if(x!==undefined&&!re(x,String(v??'')))mal.push(`${que}: ${v} (${x})`);},todo=JSON.stringify({...g,cv:g.tipo==='carta'?{nombre:g.cv.nombre}:g.cv});
 for(const x of f.no??[])if(re(x,todo))mal.push(`says ${x}`);
 if(g.tipo==='cotizacion'){
  const l=g.items.map(i=>[i.description,i.quantity,i.unit_price]);
  if(l.length!==f.lineas.length||f.lineas.some(([d,n,p],i)=>!re(d,l[i][0])||l[i][1]!==n||l[i][2]!==p))mal.push(`lines ${JSON.stringify(l)}`);
  const moneda=g.items[0]?.currency??'CRC';if(g.items.some(i=>(i.currency??'CRC')!==moneda)||f.moneda&&moneda!==f.moneda)mal.push(`currency ${moneda}`);
  if(f.iva&&g.taxMode!==f.iva)mal.push(`tax ${g.taxMode}`);
  const t=desgloseQuote({...quoteTotals(g.items,g.taxMode),tax_mode:g.taxMode,items:g.items}).total;if(Math.abs(t-f.total)>0.005)mal.push(`total ${t}`);
  ver('client',f.cliente,g.clientName);ver('phone',f.tel,g.clientPhone);ver('email',f.correo,g.clientEmail);ver('notes',f.notas,g.notes);if(f.dias&&g.validDays!==f.dias)mal.push(`days ${g.validDays}`);
 }else{
  ver('name',f.nombre,g.cv.nombre);ver('phone',f.tel,g.cv.telefono);ver('email',f.correo,g.cv.correo);
  if(g.tipo==='cv'){
   ver('position',f.puesto,g.cv.titular);const l=g.cv.experiencia.map(x=>[`${x.title}|${x.organization}`,x.period]);
   if(l.length!==f.trabajos.length||f.trabajos.some(([d,p],i)=>!re(d,l[i][0])||!re(p,l[i][1])))mal.push(`jobs ${JSON.stringify(l)}`);
   ver('studies',f.estudios,JSON.stringify(g.cv.educacion));ver('skills',f.habilidades,g.cv.habilidades.join(', '));ver('languages',f.idiomas,g.cv.idiomas.join(', '));
  }else{const c=g.carta,t=[c.asunto,c.puesto,c.empresa,c.apertura,c.porQueEncajo,c.porQueLaEmpresa,c.cierre].join('\n');for(const x of f.dice??[])if(!re(x,t))mal.push(`does not say ${x}: ${t}`);}
 }
 return mal;
}
test('40 documents from the first message to the end, without the model',async t=>{
 assert.equal(charlas.length,40);assert.equal(charlas.filter(c=>c.l==='es').length,20);
 for(const [i,c] of charlas.entries())await t.test(`${i+1}. ${c.a} ${c.l} ${c.t.join(' / ')}`,async()=>{
  const {salida,guardado,confirma}=await documentoLocal(ruta,c.t,c.l),mal=(c.v??[]).filter(([n,que,x])=>re(x,salida[n-1].split('\n').filter(l=>!l.startsWith('{')).join('\n'))!==(que==='si')).map(([n,que,x])=>`turn ${n} ${que} ${x}`);
  assert.deepEqual([...mal,...malEn(c.fin,guardado)],[],salida.map((r,n)=>`> ${c.t[n]}\n${r.replace(/^/gm,'   ')}`).join('\n')+`\n${JSON.stringify(confirma)}`);
 });
 assert.equal(ruta.llamadas.length,0);
});
const uno=async(l,...t)=>(await charlaLocal(ruta,t,l)).at(-1);
test('dollars are read as written; what could be either currency is asked',async()=>{
 const {enCentavos,sinMoneda}=await lib('lib/asistente/flujos/documentos/moneda.ts');
 for(const [t,usd,duda] of [['$450 labor, $120 paint',[45000,12000],[]],['labor $1.200 and paint US$35.50',[120000,3550],[]],['mil quinientos dólares de mano de obra',[150000],[]],['$45,000 labor',[4500000],[4500000]]]){const r=enCentavos(t);assert.deepEqual([r.usd,r.duda],[usd,duda],t);}
 for(const t of ['make it 5 chairs','valid for 10 days','garantía de 2 años'])assert.deepEqual(enCentavos(t,true).usd,[],t);
 assert.equal(sinMoneda('mano de obra 450, pintura 120'),true);assert.equal(sinMoneda('cambiar 3 tomas y pintar 2 cuartos'),false);
 assert.match(await uno('en','make a quote','$45,000 labor'),/dollars[^]*\?|\?[^]*dollars/i);
});
test('hours at a price are all counted, and a word with an accent stays whole',async()=>{
 const {lineasDichas}=await lib('lib/asistente/flujos/documentos/lineas.ts');
 for(const t of ['₡15000 la hora por 5 horas','limpieza ₡15000 la hora por 5 horas','cleaning ₡15000 per hour, 5 hours']){const [l,...mas]=lineasDichas(t).lineas;assert.deepEqual([l.cantidad,l.precio,mas.length],[5,15000,0],t);}
 assert.match(lineasDichas('Tubería 60 mil').lineas[0].descripcion,/^Tubería$/);
});
test('a name is not kept as the position, and an employer is not either',async()=>{
 const {clasificarNombre,nombreYResto}=await lib('lib/asistente/flujos/documentos/nombres.ts'),{trabajoDicho}=await lib('lib/asistente/flujos/documentos/historia.ts');
 assert.deepEqual(nombreYResto('Brandon Hill, bartender'),{nombre:'Brandon Hill',resto:'bartender'});
 for(const t of ['Cocinero, mesero','Guest Relations, front desk','Ventas, servicio al cliente'])assert.equal(nombreYResto(t),null,t);
 for(const t of ['Tour Guide','Head Chef','Asistente Administrativa','Ama de Casa'])assert.equal(clasificarNombre(t),'cargo',t);
 assert.equal(clasificarNombre('Javier Rivera'),'duda');
 for(const [t,p,l] of [['Bar Lila 2020 a 2023','','Bar Lila'],['Diseño Gráfico 2019 a 2020','Diseño Gráfico',''],['Walmart 2019 a 2022','','Walmart'],['Mesera, Soda Tala, 2020','Mesera','Soda Tala']]){const r=trabajoDicho(t);assert.deepEqual([r.puesto,r.lugar],[p,l],t);}
});
test('the title says the place they wrote, with its canton',async()=>{
 for(const [t,x] of [['un plomero en La Fortuna','La Fortuna, San Carlos'],['dentista en el coco','El Coco, Carrillo'],['un plomero en Ciudad Quesada','Ciudad Quesada, San Carlos']])assert.match(await uno('es',t),new RegExp(x),t);
 const {lugarDe}=await lib('lib/asistente/tools/buscar/entender.ts');
 for(const [t,c] of [['El Coco, Carrillo','gu-ca'],['La Fortuna, San Carlos','al-sc'],['Puerto Viejo, Sarapiquí','he-sa2'],['Puerto Viejo, Talamanca','li-ta'],['pz','sj-pm']])assert.equal(lugarDe(t).cantonId,c,t);
});
test('another area with the same people: said, and the list is not repeated',async()=>{
 const es=await charlaLocal(ruta,['un plomero en La Fortuna','y en San Carlos?','ver más opciones'],'es');
 assert.match(es[1],/San Carlos, la opción que tengo es la misma/);assert.doesNotMatch(es[1],/\n1\. /);assert.match(es[2],/Alajuela/);
 const en=await uno('en','a plumber in La Fortuna','and in San Carlos?');assert.match(en,/the same one I already showed you/);assert.doesNotMatch(en,/\n1\. /);
});
test('an age, a town or «15 years at this» is never a job, and each pasted job keeps its own dates',async()=>{
 const {repartir}=await lib('lib/asistente/flujos/documentos/cv-reglas.ts'),r=(t,locale='es')=>repartir(t,{},{locale,today:{date:'2026-12-24'}}).datos;
 for(const [t,u] of [['Dayana Céspedes Mora, 19 años, de San Ramón','San Ramón'],['Luis Diego Barrantes, electricista, 15 años en esto, Heredia','Heredia'],['Tyler Brannock, living in Jaco, 8888 6278','Jaco']]){const d=r(t);assert.equal(d.trabajos,undefined,t);assert.equal(d.ubicacion,u,t);assert.match(d.nombre,/^(?:Dayana|Luis|Tyler)/);}
 const d=r('Bodeguero, Distribuidora El Trapiche, 2009-2014. Chofer repartidor, Panadería Doña Tita, 2014-2018. ESTUDIOS: Bachiller, Liceo de Aserrí');
 assert.deepEqual(d.trabajos.map(x=>[x.puesto,x.lugar,x.fechas]),[['Bodeguero','Distribuidora El Trapiche','2009 – 2014'],['Chofer repartidor','Panadería Doña Tita','2014 – 2018']]);assert.equal(d.estudios[0].estudio,'Bachiller');
});
test('the price of another work, or a discount, is not the price that was asked',async()=>{
 const otro=await uno('es','hacer una cotización','reparar el portón','el grabador 95 mil');assert.match(otro,/Cuánto cobra por "Reparar el portón"[^]*"El grabador"[^}]*"95000"/);
 const {lineasDichas}=await lib('lib/asistente/flujos/documentos/lineas.ts');
 assert.equal(lineasDichas('pintura de 85 metros a dos mil quinientos el metro').lineas[0].precio,2500);
 assert.deepEqual(lineasDichas('shuttle, ₡9500 one way, ₡17000 round trip').lineas.map(l=>[l.descripcion,l.precio]),[['Shuttle, one way',9500],['Round trip',17000]]);
 assert.match(await uno('en','need a quote in dollars','client: Cabinas Mar Azul','website design $850'),/Website design: \$850/);
});
test('the letter goes to who they said, without the reason in the name',async()=>{
 assert.match(await uno('es','quiero hacer una carta para la escuela de mi hijo porque va a faltar una semana'),/"destinatario":"Escuela de mi hijo"/);
 assert.match(await uno('en','i need a refrence letter for my gardener'),/recommend/);
});
