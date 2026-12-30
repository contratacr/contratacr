// Round 129: a total is given only if every number and every change of theirs has its place in it. If one is left over, that one is asked. No model.
import test from 'node:test';
import assert from 'node:assert/strict';
import {PLATA} from './_plata.mjs';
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
const PREGUNTA=PLATA;
/** [language, messages, the amounts that would be false]: the last answer asks, or it has none of them. */
const niUnFalso=casos=>enLosDos(async(di,o)=>{for(const [l,t,no] of casos){const r=await di(t,l),q=`${o}: ${t.join(' | ')}\n${r}`;assert.doesNotMatch(r,no,q);}});

test('half now, said in other ways, and the total keeps going',()=>dice([
 ['es',['cotizacion para pintar una casa, 3 cuartos a 45000 cada uno y la sala 80000','como le digo que me adelante la mitad'],PLATA],
 ['es',['cotizacion para pintar una casa, 3 cuartos a 45000 cada uno y la sala 80000','como le digo que me adelante la mitad','sumele a la cotizacion 25000 de sellador'],PLATA],
 ['en',['im invoicing for photos: session 250, editing 90, travel 30','add iva','client pays half now'],PLATA],
 ['en',['im invoicing for photos: session 250, editing 90, travel 30','add iva','client pays half now','oh and its dollars'],PLATA],
]));
test('what the fourth batch left false, put right after its grade',async()=>{
 await niUnFalso([
  ['es',['lavado de muebles: juego de sala 38000, colchón 22000, alfombra 10000','quite la alfombra','y otro colchon igual al primero','quítele 4 mil al total y me lo deja listo'],/56\.000/],
  ['es',['28 metros cuadrados de cielo raso a 13500 el metro','el cliente quiere q se lo deje en 12 mil','digale q 12500 el metro y es lo ultimo. en cuanto queda?'],/740\.000/],
  ['en',['Need an invoice for cleaning my rental: 5 regular turnovers at $45 and 2 deep cleans at $90','Sorry, one of those deep cleans was really just a regular turnover','Now add the 13% tax please'],/457\.65/],
  ['es',['Hola! quiero pasarle la cuenta a una clienta: un queque para 40 personas y 3 docenas de cupcakes a 9500 la docena. Cuánto es todo?'],/^3 × ₡9\.500 = ₡28\.500/],
  ['es',['Redácteme un mensajito de cobro para un cliente que me debe 3 mantenimientos de aire acondicionado de 28 mil cada uno'],/₡28\.000/],
 ]);
 await dice([['es',['Una señora me debe el retapizado de 6 sillas, a 22.000 cada una. Me dio 50 mil de adelanto','Ayer me sinpeó otros 35.000. Cuánto le falta?'],PLATA]]);
});
test('all that was erased is not there',()=>dice([['es',['anote: lavado de 2 sofás a 18 mil cada uno y un colchón 15 mil','sabe que no, borre todo eso, esa señora canceló','es para otro cliente: una alfombra 12 mil y 6 sillas a 2500. total?'],PLATA,/51\.000|78\.000/]]));
test('a debt of another thing is asked, and «no va» gives the total back',()=>dice([
 ['es',['cobro 75000 por el diseño y 30000 por la impresion','el mae ya me debia 40000 de un prestamo del año pasado'],PREGUNTA,/65\.000|145\.000/],
 ['es',['cobro 75000 por el diseño y 30000 por la impresion','el mae ya me debia 40000 de un prestamo del año pasado','no va'],PLATA,/40\.000/],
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

