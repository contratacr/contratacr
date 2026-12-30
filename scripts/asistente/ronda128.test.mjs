// Round 128: amounts that were false in quotes, simple invoices, receipts, balances and letters with money. No model: its bad answers are made up here.
import test from 'node:test';
import assert from 'node:assert/strict';
Object.assign(process.env,{NEXT_PUBLIC_DIR_ENABLED:'true',DIR_ENABLED:'true',PRO_ENABLED:'true',ASISTENTE_COTIZACIONES:'on',ASISTENTE_FLUJOS:'',ASISTENTE_PRIMERO_POR_MINUTO:'60'});
delete process.env.ASISTENTE_ORDEN;
const {cargar}=await import('./_carga.mjs'),raiz=new URL('../../',import.meta.url),c=f=>cargar(raiz,{})(`lib/${f}`);
const {rutaLocal:rutaSola}=await import('./_ruta-local.mjs'),{charlaLocal}=await import('./_charla-local.mjs');
/** As the browser: the whole chat goes in `charla`, and not only the last eight. */
const rutaLocal=async o=>{const r=await rutaSola(o),pedir=r.pedir;let ch=[];r.pedir=async b=>{if(!b.history.length)ch=[];const x=await pedir({...b,charla:ch.slice(-40)}),j=await x.clone().json();ch.push({role:'user',content:b.text},...(j.replies??[]).filter(q=>q.text?.trim()).map(q=>({role:'assistant',content:q.text.slice(0,900)})));return x;};return r;};
const ruta=await rutaLocal({guiada:true}),con=async(orden,f)=>{if(orden)process.env.ASISTENTE_ORDEN=orden;else delete process.env.ASISTENTE_ORDEN;try{return await f();}finally{delete process.env.ASISTENTE_ORDEN;}};
const enLosDos=async f=>{for(const orden of ['','1'])await con(orden,()=>f(async(t,l='es')=>(await charlaLocal(ruta,t,l)).at(-1),orden?'on':'off'));};
/** [language, messages, what the last answer has, what it cannot have]. */
const dice=casos=>enLosDos(async(di,o)=>{for(const [l,t,si,no] of casos){const r=await di(t,l),q=`${o}: ${t.join(' | ')}\n${r}`;assert.match(r,si,q);if(no)assert.doesNotMatch(r,no,q);}});

test('a line, a count or a price put right takes the place of the one before',()=>dice([
 ['en',['make an estimate for Jim Sample: paint 3 bedrooms 40000 each, living room 55000','only 2 bedrooms','living room is 60000','total?'],/Total: ₡140,000/,/195,000/],
 ['es',['cotización: 6 sillas a 24 mil y una mesa a 95 mil','quiere solo 4 sillas','más 12 mil del flete','cuánto da todo'],/Total: ₡203\.000/,/251\.000/],
 ['es',['cotización de 12 almuerzos a 3500 y 12 frescos a 800','ahora son 15 de cada uno','más 5 mil de transporte'],/₡69\.500/,/56\.600/],
 ['es',['hacer una cotizacion','reparar techo 180 mil','y cambiar 5 laminas a 14 mil','eran 7 laminas','el techo mejor en 165','cuanto es'],/₡263\.000/,/2\.310\.000/],
 ['en',['10 chairs at $12 and 2 tables at $45','the chairs are $14'],/Total: \$230/,/258/],
]));
test('a line that is taken out, or some of it, is out of the total',()=>dice([
 ['es',['hacer cotizacion','corte de pelo 5 mil y tinte 25 mil','el tinte es 30 mil','quite el corte'],/Total: ₡30\.000/,/55\.000|25\.000/],
 ['es',['proforma: 4 lámparas a 32 mil y 3 abanicos a 27 mil','la clienta quitó un abanico','cuánto queda'],/₡182\.000/,/209\.000/],
 ['es',['cotización de limpieza: 3 apartamentos a 28 mil','y 2 oficinas a 35 mil','una oficina la quitaron','le sumo 6 mil de productos','total'],/1 oficina: ₡35\.000[\s\S]*Total: ₡125\.000/,/160\.000/],
]));
test('what is dictated comes with what it adds up to, before the next question',()=>dice([
 ['es',['quiero cotizarle a un cliente','mano de obra 120 mil, materiales 85 mil','descuento de 10 mil','la mano de obra es 110 mil'],/^Va en los precios[^\n]*Con eso, la cuenta va en ₡185\.000\. ¿Cómo se llama el cliente\?/],
 ['es',['quiero cotizarle a un cliente','mano de obra 120 mil, materiales 85 mil','mas iva'],/₡231\.650/],
 ['en',['make a quote','cut grass 25000 and trim 3 trees 10000 each',"it's 4 trees"],/Total: ₡65,000/],
]));
test('another client begins another account',()=>dice([['es',['cotización para Ana: silla 40 mil y mesa 90 mil','ahora otro cliente, para Luis: portón 200 mil y pintura 30 mil','cuánto es el total'],/Total: ₡230\.000/,/360\.000/]]));

const {cuentaExacta,trae,otroTotal}=await c('asistente/cuenta-exacta.ts'),total=(t,l='es')=>cuentaExacta(t.at(-1),t.slice(0,-1),l)?.claves[0]??null;
test('phones, identity numbers, dates and hours are no amounts',()=>{
 for(const [t,l,v] of [
  [['cotización para Rosa Ejemplo, teléfono 8888 1234: pintar 85 mil y lijar 15 mil'],'es',100000],[['cotización, cédula 1 1111 1111: silla 40 mil y mesa 90 mil'],'es',130000],
  [['cotización para el 15 de enero del 2027: sonido 120 mil y luces 80 mil'],'es',200000],[['quote for March 3 at 2 pm: cleaning $90 and windows $33'],'en',123],
 ])assert.equal(total(t,l),v,t.join());
});
test('money as people say it: words, rojos, millions and a half, area, hours, advance, the rate',async()=>{
 for(const [t,l,v] of [
  [['cotización: portón cincuenta rojos y visita diez rojos'],'es',60000],[['cotización: techo 2 y medio millones y canoas 800 mil'],'es',3300000],
  [['cotización: piso de 3 x 4 metros, a 12 mil el metro, y 20 mil de transporte'],'es',164000],[['cotización: 4 ventanas a 45 mil','un 10% de descuento'],'es',162000],
  [['cotización: cámara 120 dólares y la instalación 35 mil colones','el tipo de cambio es 500'],'es',95000],
 ])assert.equal(total(t,l),v,t.join());
 const {conRojos}=await c('quote-ai.ts');assert.doesNotMatch(conRojos('cincuenta rojos'),/rojos/);assert.equal(conRojos('pantalones rojos'),'pantalones rojos');
});
test('not sure of one piece: no total at all',()=>{
 for(const [l,...t] of [
  ['es','cotización: revisión 20 mil y arreglo 40 mil','el arreglo quizá, o 50 mil'],['en','quote: labor 400 dollars, tile 250','she will buy the tile herself','total'],
  ['es','cotización: cámara 120 dólares y la instalación 35 mil colones','total'],['es','cotización: visita $50 y repuesto 35 mil','la visita es 25 mil colones','total'],
  ['es','4 días a 30 mil el día','materiales 50 mil','el último día es solo medio día','total'],['es','cotización: 3 puertas a 45 mil','con 10 % de descuento','la instalación 20 mil','total'],
  ['en','babysitter is 4000 colones an hour. fri 3 hrs, sat 5 hrs, sun 2 hrs','total'],['es','cotización: silla 40 mil y mesa 90 mil','a 7500 entonces'],
  ['es','cotización de catering para 40 personas','8500 por persona y 15 mil de transporte','una de las mesas sale en 20 mil','total'],['en','i worked from 2020 to 2021 and need a resume','total'],
  ['en','quote: 5 shelves, he told me the price but i forgot','plus 10000 for install','total'],['es','el porton sale en 350000','ya le di 100 mil y despues otros 125 mil','total'],
 ])assert.equal(cuentaExacta(t.at(-1),t.slice(0,-1),l),null,t.join(' | '));
});
test('an answer with another total is another total, and the same account said another way is not',()=>{
 const k=cuentaExacta('cuánto es el total',['cotización: 4 puertas a 45 mil cada una y 20 mil de transporte'],'es');
 for(const t of ['Total: ₡200.000','4 × ₡45.000 + ₡20.000 = ₡200.000.','El total es 200 mil.']){assert.equal(trae(t,k),true,t);assert.equal(otroTotal(t,k),false,t);}
 for(const t of ['Total: ₡220.000','El total es 180.000.','4 × ₡45.000 + ₡22.000 = ₡202.000.'])assert.equal(otroTotal(t,k),true,t);
 assert.equal(otroTotal('¿Cuántas puertas son?',k),false);
});
test('a receipt: the identity number, the phone and the date go as such',()=>enLosDos(async(di,o)=>{
 const r=await di(['recibo para Ana Ejemplo cédula 1 1111 1111 por 45 mil de clases de guitarra']);assert.match(r,/Ana Ejemplo, cédula 1[ -]1111[ -]1111[\s\S]*45[.,]?000|45 mil/,o);
 assert.match(await di(['recibo por 60 mil de Julia Ejemplo por el alquiler del cuarto, fecha 2/12/2026']),/2\/12\/2026/,o);
}));
test('a letter to collect: the amount and since when, as they said',()=>enLosDos(async(di,o)=>{
 assert.match(await di(['carta de cobro para Mario Inventado, me debe 145 mil desde el 3 de noviembre']),/Mario Inventado[\s\S]*145[.,]000[\s\S]*3 de noviembre/,o);
 assert.match(await di(['letter asking Paul Sample for the 250 dollars he owes me since March 3'],'en'),/Paul Sample[\s\S]*\$?250[\s\S]*March 3/,o);
}));
test('opening the tool is still only that, and what they pay to others is not a quote of theirs',()=>enLosDos(async(di,o)=>{
 assert.doesNotMatch(await di(['Make a quote for John Sample, two doors at 25000 each'],'en'),/50,000/,o);
 assert.doesNotMatch(await di(['me cobraron la limpieza del sillon 27mil','y el colchon 18mil']),/Esta es la cuenta/,o);
}));
test('found with the talks kept apart: who does not want a line, the next client, half of a payment told in words, and «abono» of a garden',()=>dice([
 ['es',['ocupo cotizar una fiesta: animador 60 mil, inflable 45 mil, algodón de azúcar 25 mil','el inflable no lo quieren','cuánto queda en total'],/Total: ₡85\.000/,/130\.000/],
 ['en',['quote: haircut 12, color 45, blow dry 15, all dollars','she doesnt want the color','whats the total'],/Total: \$27/,/72/],
 ['es',['cotización: cambiar llavín 18 mil','para otro cliente: portón eléctrico 240 mil y control 15 mil','cuánto es este último'],/₡255\.000/,/273\.000/],
 ['en',['quote for Mr. Sample: gutters 60000 colones and roof patch 95000 colones','new customer, Ms. Demo: painting 120000 colones','total for her'],/₡120,000/,/275,000/],
 ['en',['materials $210 and labor $300, they pay 40% now and the rest when i finish. how much is each'],/\$204[\s\S]*\$306/],
 ['es',['pintar dos cuartos a 45 mil cada uno','quite uno','total'],/₡45\.000/],
 ['es',['trabajo de jardín 48 mil, abono 12 mil'],/₡60\.000/,/Adelanto|36\.000/],
]));
/* Last: a route with a model takes the place of the one with none. */
const conModelo=(t,ia)=>con('1',async()=>(await charlaLocal(await rutaLocal({guiada:true,ia:async()=>({choices:[{message:{content:ia}}],usage:{}})}),t,'es')).at(-1));
test('a false total of the model does not go out, and a true one is not touched',async()=>{
 const P=['cotización: 4 puertas a 45 mil cada una y 20 mil de transporte'],Q='cuánto es el total';
 for(const [t,ia,si,no] of [
  [['cotización: pintura 60 mil y mano de obra 90 mil','la mano de obra es 100 mil',Q],'Total: {{60000+90000+100000}}.\n[[suma: 60000+90000+100000 = 250000]]',/Total: ₡160\.000/,/250\.000/],
  [['cotización para Ana: silla 40 mil y mesa 90 mil','ahora otro cliente, para Luis: portón 200 mil y pintura 30 mil',Q],'Total: {{40000+90000+200000+30000}}.\n[[suma: 40000+90000+200000+30000 = 360000]]',/Total: ₡230\.000/,/360\.000/],
  [[...P,'mejor son 6 puertas',Q],'El total es {{4*45000+20000}}.\n[[suma: 4*45000+20000 = 200000]]',/Total: ₡290\.000/,/200\.000/],
  [[...P,'quite el transporte',Q],'El total es {{4*45000+20000}}.\n[[suma: 4*45000+20000 = 200000]]',/Total: ₡180\.000/,/200\.000/],
  [['cobro 85 mil por arreglar el portón, mi teléfono es 8888 1234',Q],'Total: {{85000+88881234}}.\n[[suma: 85000 + 88881234 = 88966234]]',/./,/88\.966\.234/],
 ]){const r=await conModelo(t,ia);assert.match(r,si,t.join(' | '));assert.doesNotMatch(r,no);}
 const bien=await conModelo([...P,'mejor son 6 puertas',Q],'Son 6 puertas: {{6*45000}}. Más {{20000}} de transporte.\nTotal: {{6*45000+20000}}.\n[[suma: 6*45000 + 20000 = 290000]]');assert.match(bien,/^Son 6 puertas: [\s\S]*290\.000/);
});
