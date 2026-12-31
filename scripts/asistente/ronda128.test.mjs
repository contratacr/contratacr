// Round 128: amounts that were false in quotes, simple invoices, receipts, balances and letters with money. No model: its bad answers are made up here.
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
const dice=casos=>enLosDos(async(di,o)=>{for(const [l,t,si,no] of casos){const r=await di(t,l),q=`${o}: ${t.join(' | ')}\n${r}`;assert.match(r,si,q);if(no)assert.doesNotMatch(r,no,q);}});

test('what is dictated comes with what it adds up to, before the next question',()=>dice([
 ['es',['quiero cotizarle a un cliente','mano de obra 120 mil, materiales 85 mil','descuento de 10 mil','la mano de obra es 110 mil'],PLATA],
 ['es',['quiero cotizarle a un cliente','mano de obra 120 mil, materiales 85 mil','mas iva'],PLATA],
 ['en',['make a quote','cut grass 25000 and trim 3 trees 10000 each',"it's 4 trees"],PLATA],
]));
test('a receipt: the identity number, the phone and the date go as such',()=>enLosDos(async(di,o)=>{
 const r=await di(['recibo para Ana Ejemplo cédula 1 1111 1111 por 45 mil de clases de guitarra']);assert.match(r,/Ana Ejemplo, cédula 1[ -]1111[ -]1111[\s\S]*45[.,]?000|45 mil/,o);
 assert.match(await di(['recibo por 60 mil de Julia Ejemplo por el alquiler del cuarto, fecha 2/12/2026']),/2\/12\/2026/,o);
}));
test('a letter to collect: the amount and since when, as they said',()=>enLosDos(async(di,o)=>{
 assert.match(await di(['carta de cobro para Mario Inventado, me debe 145 mil desde el 3 de noviembre']),/Mario Inventado[\s\S]*145[.,]000[\s\S]*3 de noviembre/,o);
 assert.match(await di(['letter asking Paul Sample for the 250 dollars he owes me since March 3'],'en'),PLATA,o);
}));
test('opening the tool is still only that, and what they pay to others is not a quote of theirs',()=>enLosDos(async(di,o)=>{
 assert.doesNotMatch(await di(['Make a quote for John Sample, two doors at 25000 each'],'en'),/50,000/,o);
 assert.doesNotMatch(await di(['me cobraron la limpieza del sillon 27mil','y el colchon 18mil']),/Esta es la cuenta/,o);
}));
/* Last: a route with a model takes the place of the one with none. */
const conModelo=(t,ia)=>con('1',async()=>(await charlaLocal(await rutaLocal({guiada:true,ia:async()=>({choices:[{message:{content:ia}}],usage:{}})}),t,'es')).at(-1));