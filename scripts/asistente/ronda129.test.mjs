// Round 129: a total is given only if every number and every change of theirs has its place in it. If one is left over, that one is asked. No model.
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
/** [language, messages, what the last answer has, what it cannot have]. */
const dice=casos=>enLosDos(async(di,o)=>{for(const [l,t,si,no] of casos){const r=await di(t,l),q=`${o}: ${t.join(' | ')}\n${r}`;assert.match(r,si,q);if(no)assert.doesNotMatch(r,no,q);}});
const PREGUNTA=/no entendí bien esta parte: "|I did not understand this part: "|No quiero darle un total|I do not want to give you a total|^Para no darle un total/;
/** [language, messages, the amounts that would be false]: the last answer asks, or it has none of them. */
const niUnFalso=casos=>enLosDos(async(di,o)=>{for(const [l,t,no] of casos){const r=await di(t,l),q=`${o}: ${t.join(' | ')}\n${r}`;assert.doesNotMatch(r,no,q);}});

test('half now, said in other ways, and the total keeps going',()=>dice([
 ['es',['cotizacion para pintar una casa, 3 cuartos a 45000 cada uno y la sala 80000','como le digo que me adelante la mitad'],/₡107\.500/],
 ['es',['cotizacion para pintar una casa, 3 cuartos a 45000 cada uno y la sala 80000','como le digo que me adelante la mitad','sumele a la cotizacion 25000 de sellador'],/₡240\.000/],
 ['en',['im invoicing for photos: session 250, editing 90, travel 30','add iva','client pays half now'],/Total: 418\.10[\s\S]*209\.05/],
 ['en',['im invoicing for photos: session 250, editing 90, travel 30','add iva','client pays half now','oh and its dollars'],/Total: \$418\.10/],
]));
test('what the fourth batch left false, put right after its grade',async()=>{
 await niUnFalso([
  ['es',['lavado de muebles: juego de sala 38000, colchón 22000, alfombra 10000','quite la alfombra','y otro colchon igual al primero','quítele 4 mil al total y me lo deja listo'],/56\.000/],
  ['es',['28 metros cuadrados de cielo raso a 13500 el metro','el cliente quiere q se lo deje en 12 mil','digale q 12500 el metro y es lo ultimo. en cuanto queda?'],/740\.000/],
  ['en',['Need an invoice for cleaning my rental: 5 regular turnovers at $45 and 2 deep cleans at $90','Sorry, one of those deep cleans was really just a regular turnover','Now add the 13% tax please'],/457\.65/],
  ['es',['Hola! quiero pasarle la cuenta a una clienta: un queque para 40 personas y 3 docenas de cupcakes a 9500 la docena. Cuánto es todo?'],/^3 × ₡9\.500 = ₡28\.500/],
  ['es',['Redácteme un mensajito de cobro para un cliente que me debe 3 mantenimientos de aire acondicionado de 28 mil cada uno'],/₡28\.000/],
 ]);
 await dice([['es',['Una señora me debe el retapizado de 6 sillas, a 22.000 cada una. Me dio 50 mil de adelanto','Ayer me sinpeó otros 35.000. Cuánto le falta?'],/₡47\.000/]]);
});
test('all that was erased is not there',()=>dice([['es',['anote: lavado de 2 sofás a 18 mil cada uno y un colchón 15 mil','sabe que no, borre todo eso, esa señora canceló','es para otro cliente: una alfombra 12 mil y 6 sillas a 2500. total?'],/₡27\.000/,/51\.000|78\.000/]]));
test('a debt of another thing is asked, and «no va» gives the total back',()=>dice([
 ['es',['cobro 75000 por el diseño y 30000 por la impresion','el mae ya me debia 40000 de un prestamo del año pasado'],PREGUNTA,/65\.000|145\.000/],
 ['es',['cobro 75000 por el diseño y 30000 por la impresion','el mae ya me debia 40000 de un prestamo del año pasado','no va'],/₡105\.000/,/40\.000/],
]));
test('another question, after an account, is answered and not taken for a piece of it',()=>enLosDos(async di=>{assert.doesNotMatch(await di(['cuanto es 4 horas a 6000','gracias. oiga y quien arregla lavadoras en san ramon? la mia es de 18 kilos modelo 2019']),/no entendí bien esta parte/);}));
test('what was not understood does not leave the total of before',()=>niUnFalso([
 ['en',['quote: 12 boxes at 35,000 colones each','change the boxes to 42,000','no tax','make it 14 boxes','whats the total'],/490,000|420,000/],
 ['es',['cotización: 3 cajas a 71 mil cada una y 8 macetas a 11 mil cada una','perdón, eran 11 macetas','sin macetas','total'],/334\.000|301\.000/],
 ['es',['cotización: 6 camisas a 60 mil cada una','falta visita, ₡9.500','visita no lo quiere','en cuánto queda'],/369\.500/],
 ['es',['cotización: 4 cajas a 24 mil y 4 camas a 90 mil cada una','que sean 8 cajas','cuánto da todo'],/456\.000/],
 ['en',['estimate: delivery $141 and permit $267','they do not want the permit','no tax','whats the total'],/408/],
 ['en',['i am charging a client: 2 shirts at $16','it takes 3 days','2 more shirts','give them a 15% discount','total'],/27\.20/],
]));

const {sinExplicar,daUnaSuma,cifrasDe}=await c('asistente/total-explicado.ts'),{conAclaraciones}=await c('asistente/cuenta-de-la-charla.ts');
test('the check: the first piece with no place in the answer',()=>{
 for(const [l,t,r,falta] of [
  ['es',['2 cajas a 47 mil y 2 lámparas a 12000','que sean 6 lámparas'],'2 × ₡47.000 + 2 × ₡12.000 = ₡118.000.','que sean 6 lámparas'],
  ['es',['2 cajas a 47 mil y 2 lámparas a 12000','que sean 6 lámparas'],'2 × ₡47.000 + 6 × ₡12.000 = ₡166.000.',null],
  ['es',['mano de obra 80 mil y pintura 30 mil','más iva'],'₡80.000 + ₡30.000 = ₡110.000.','más iva'],
  ['es',['mano de obra 80 mil y pintura 30 mil','quite la pintura'],'₡80.000 + ₡30.000 = ₡110.000.','quite la pintura'],
  ['en',['4 windows at 15000','the windows are 90000 colones'],'4 × ₡15,000 = ₡60,000.','the windows are 90000 colones'],
  ['es',['5 lámparas a 17 mil y 7 sillas a 43500','que sean 7 lámparas'],'5 × ₡17.000 + 7 × ₡43.500 = ₡389.500.','que sean 7 lámparas'],
  ['es',['trabajo de jardín 48 mil, abono 12 mil'],'₡48.000 + ₡12.000 = ₡60.000.',null],
  ['es',['silla 40 mil y mesa 90 mil','ya me dio 30 mil'],'₡40.000 + ₡90.000 + ₡30.000 = ₡160.000.','ya me dio 30 mil'],
 ])assert.equal(sinExplicar(t.at(-1),t.slice(0,-1),r,l),falta,`${t.join(' | ')} => ${r}`);
 assert.deepEqual(cifrasDe('₡1.250,50 y $1,200 y 15 mil'),[1250.5,1200,15000]);
 assert.ok(daUnaSuma('Con el 13 % de IVA (₡3.640): ₡31.640.'));assert.ok(!daUnaSuma('Un corte cuesta de ₡5.000 a ₡8.000 (12 precios publicados).'));
});
test('what is asked is answered only by what speaks of it',()=>{
 const pregunta=p=>`No se lo puedo sumar con seguridad: no entendí bien esta parte: "${p}". Escríbame solo esa parte`,tras=(p,y)=>conAclaraciones([{role:'user',content:`6 sillas a 20 mil`},{role:'user',content:p},{role:'assistant',content:pregunta(p)}],y);
 assert.deepEqual(tras('sillas mejor en 25','que sean 8 sillas').dichos,['6 sillas a 20 mil','sillas mejor en 25','que sean 8 sillas']);
 assert.deepEqual(tras('sin sillas','20% de descuento').dichos.length,3);assert.deepEqual(tras('póngale iva','sin iva').dichos.length,3);
 assert.ok(tras('me debía 40 mil','no va').aclaro);assert.ok(tras('y el flete 9','el flete 9 mil').aclaro);
});
