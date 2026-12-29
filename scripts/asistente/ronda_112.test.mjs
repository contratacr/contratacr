/**
 * Round 112 (29-Dec-2026): a district told with its service, amounts that were false with no model (the tax that was already in, an amount that comes
 * off), the client that was already in the quote, and a message, a reference letter and a receipt with no model. Names and lists are invented.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {rutaLocal} from './_ruta-local.mjs';
Object.assign(process.env,{NEXT_PUBLIC_DIR_ENABLED:'true',DIR_ENABLED:'true',PRO_ENABLED:'true',ASISTENTE_COTIZACIONES:'on',ASISTENTE_FLUJOS:'',ASISTENTE_ORDEN:'1',ASISTENTE_PRIMERO_POR_MINUTO:'1000'});

const sinModelo=await rutaLocal({guiada:true});
/** The whole chat, as the browser sends it; returns the replies to each message. */
async function charla(ruta,mensajes,l='es'){
 const msgs=[],todas=[];
 for(const text of mensajes){
  const r=await ruta.pedir({action:'propose',text,locale:l,platform:'web',context:{surface:'asistente',contexto:'publico',path:'/asistente'},
   charla:msgs.map(m=>({role:m.role,content:m.body})),history:msgs.slice(-8).map(m=>({role:m.role,content:m.body,serviceId:null}))}),replies=(await r.json()).replies??[];
  msgs.push({role:'user',body:text},...replies.filter(q=>q.text).map(q=>({role:'assistant',body:q.text})));todas.push(replies);
 }
 return todas;
}
const ultimo=async(mensajes,l)=>(await charla(sinModelo,mensajes,l)).at(-1).map(x=>x.text??'').join('\n');

test('the tax that the prices already bring is taken out of them, not added',async()=>{
 const t=await ultimo(['cotización para don Álvaro: instalar 5 lámparas a 7 mil, los precios ya traen IVA','cuánto es de IVA']);
 assert.match(t,/ya va incluido: son ₡4\.027/);assert.doesNotMatch(t,/4\.550|39\.550/);
});
test('an amount that comes off is never one more line',async()=>{
 const t=await ultimo(['hágame una proforma: limpieza de tanque 35 mil, es para Condominio Los Arcos','quítele 5 mil']);
 assert.match(t,/₡30\.000/);assert.doesNotMatch(t,/₡40\.000/);
});
test('the client that came with the quote is not asked for',async()=>{
 for(const [m,l] of [[['cotización para Taller Hermanos Ruiz por soldar un portón, 55 mil','sin IVA'],'es'],[['quote: fence repair 90000 colones for Kevin Ortiz','he wants it to include paint for 20000 more'],'en']]){
  const t=await ultimo(m,l);assert.doesNotMatch(t,/cómo se llama el cliente|client's name/i,m[0]);assert.match(t,/Taller Hermanos Ruiz|Kevin Ortiz/,m[0]);}
});
test('a message told in English is written, and changed, with no model',async()=>{
 assert.match(await ultimo(['write a message to my client Paul that the parts arrived and I can install them Thursday','change Thursday to Saturday'],'en'),/Hi Paul,\nThe parts arrived and I can install them Saturday\./);
 const t=await ultimo(['tell my customer Ana the job is done and she owes 85000 colones',"don't mention the amount"],'en');
 assert.match(t,/Hi Ana,\nThe job is done\.$/);
});
test('a reference letter and a receipt, not a list of professionals',async()=>{
 const carta=await ultimo(['necesito una carta de recomendación para Wilson','trabajó conmigo en jardinería dos años','es muy puntual']);
 assert.match(carta,/Recomiendo a Wilson\. Trabajó conmigo en jardinería dos años\. Es muy puntual\./);
 const recibo=await ultimo(['recibo de 60 mil a nombre de Pablo Cruz por chapia','pagó la mitad']);
 assert.match(recibo,/Recibí de Pablo Cruz la suma de ₡30\.000 por chapia\./);
});
test('gas for the kitchen is the cylinder',async()=>{
 const [r]=(await charla(sinModelo,['dónde consigo gas para la cocina en Jacó']))[0];
 assert.match(r.href,/servicio-gas\/puntarenas\/garabito/);
});
test('a name put right is the name of the letter, and two offers with and without tax are not added',async()=>{
 const t=await ultimo(['carta de recomendación para Laura Solís, trabajó conmigo en la casa','se llama Laura Solano, no Solís']);
 assert.match(t,/Recomiendo a Laura Solano\. Trabajó conmigo en la casa\./);assert.doesNotMatch(t,/no Solís/);
 const todas=await charla(sinModelo,['first guy 25000 an hour, says 5 hours, plus iva','second one 138000 flat, iva included'],'en');
 assert.doesNotMatch(todas.at(-1).map(x=>x.text).join('\n'),/263,000/);
});
test('an order about the text is not a fact of the letter, and a receipt with no clear currency is not made up',async()=>{
 const base=['necesito una carta de recomendación para Wilson','trabajó conmigo en jardinería dos años'];
 for(const x of ['así está bien','mándemela así','hágala más corta','make it shorter'])assert.doesNotMatch(await ultimo([...base,x]),new RegExp(`Recomiendo.*${x}`,'i'),x);
 assert.match(await ultimo([...base,'ponga que es responsable']),/Trabajó conmigo en jardinería dos años\. Es responsable\./);
 assert.doesNotMatch(await ultimo(['receipt for 150 from John Reed for garden work'],'en'),/₡150/);
});
test('a model that fails is the same as none for these texts',async()=>{
 const falla=await rutaLocal({guiada:true,ia:async()=>{throw Error('sin cupo');}});
 for(const [m,l,debe] of [[['text Mrs. Diaz that I\'m running 20 minutes late','make it 40'],'en',/running 40 minutes late/],[['necesito una carta de recomendación para Wilson','trabajó conmigo en jardinería dos años'],'es',/Recomiendo a Wilson/],[['recibo de 60 mil a nombre de Pablo Cruz por chapia','pagó la mitad'],'es',/₡30\.000 por chapia/]]){
  const t=(await charla(falla,m,l)).at(-1).map(x=>x.text??'').join('\n');assert.match(t,debe,m[0]);}
});
/* Last: it puts a model in place for every route of this file. */
test('the place of the list is the one they said, when the model names a district alone',async()=>{
 const conModelo=await rutaLocal({guiada:true,ia:async()=>({response:JSON.stringify({texto:'Pregunte antes de ir.',accion:{tipo:'buscar',que:'Servicio de gas',lugar:'Jacó'}})})});
 const [r]=(await charla(conModelo,['dónde venden cilindros de gas en Jacó']))[0];
 assert.match(r.href??'',/garabito/);
});
