/**
 * «Dónde consigo X» (28-Dec-2026, round 109). «¿Dónde consigo X?»: the shops of that kind and canton, never a claim of who has it, and a «¿ellos sí tienen?»
 * answered the same way. With «Preguntar a los negocios» off (donde_consigo_preguntar has it on) there is no offer of it. No model is asked.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {rutaLocal} from './_ruta-local.mjs';
Object.assign(process.env,{NEXT_PUBLIC_DIR_ENABLED:'true',DIR_ENABLED:'true',PRO_ENABLED:'true',ASISTENTE_COTIZACIONES:'on',ASISTENTE_FLUJOS:'',ASISTENTE_ORDEN:'1',ASISTENTE_PRIMERO_POR_MINUTO:'100'});
delete process.env.ASK_BUSINESSES_ENABLED;
const ruta=await rutaLocal({guiada:true,ia:async()=>{throw Error('sin cupo');}});
const pide=async(text,antes=[],locale='es')=>(await(await ruta.pedir({action:'propose',text,locale,platform:'web',context:{surface:'asistente',contexto:'publico',path:'/asistente'},
 charla:antes.map(content=>({role:'user',content})),history:antes.map(content=>({role:'user',content,serviceId:null}))})).json()).replies??[];

test('a part, oil or a battery: the parts store of that canton, asking before going',async()=>{
 for(const [x,l,canton] of [['dónde consigo aceite Liqui Moly en Poás','es','Po%C3%A1s'],['where can i get Liqui Moly oil in Poás','en','Po%C3%A1s'],['dónde consigo repuestos para una Hilux 2008 en Grecia','es','Grecia'],['dónde consigo una batería para carro en Atenas','es','Atenas'],['where can i find brake pads for a Yaris in Alajuela','en','Alajuela']]){
  const [r,...mas]=await pide(x,[],l);assert.match(r.href,new RegExp(`talleres\\?kind=parts.*${canton}`),x);assert.match(r.text,/conviene preguntar antes de ir|ask before you go/,x);assert.deepEqual(mas,[],x);}
});
test('hardware, pet food and medicine: the shop, and no claim that it has it',async()=>{
 for(const [x,href] of [['dónde consigo cemento y varilla en Poás',/^\/ferreterias/],['dónde consigo alimento para conejo en Cartago',/veterinarias\?kind=pet_shop/],['dónde consigo el medicamento Losartán en Turrialba',/^\/farmacias/]]){
  const [r]=await pide(x);assert.match(r.href,href,x);assert.match(r.text,/^No sé si lo tienen/,x);assert.doesNotMatch(r.text,/sí (lo )?tienen|lo venden/,x);}
});
test('«do they have it?»: it does not know, and nothing of asking them while it is off',async()=>{
 for(const [antes,x,l] of [['dónde consigo cemento en Poás','¿ellos sí tienen?','es'],['dónde venden pintura para piso en Naranjo','¿cuál la tiene?','es'],['where can i buy PVC pipe in Heredia','do they have it?','en']]){
  const r=await pide(x,[antes],l);assert.equal(r.length,1,x);assert.match(r[0].text,/no tengo el inventario|do not have the stock/,x);assert.ok(!r[0].href,x);}
});
test('to have it changed, a job or the shop itself is not asking for a thing',async()=>{
 const [cambio]=await pide('dónde me cambian el aceite del carro en Grecia');assert.doesNotMatch(cambio.href??'',/kind=parts/);
 for(const x of ['dónde hay una ferretería en Poás','dónde consigo trabajo en Heredia','busco un electricista en Heredia'])for(const r of await pide(x))assert.doesNotMatch(r.text??'',/si lo tienen/,x);
});
test('the model has no directory: it is not asked for a thing that a kind of shop sells',async()=>{
 const {esDeTienda}=await import('../../src/lib/asistente/donde-consigo.ts');
 for(const x of ['dónde consigo aceite Liqui Moly en Poás','dónde venden pintura para piso en Naranjo','dónde consigo alimento para conejo en Cartago','dónde consigo cemento en Poás'])assert.ok(esDeTienda(x,'es'),x);
 for(const x of ['dónde consigo un plomero','dónde hay un lavacar en Heredia','dónde me cambian el aceite del carro','cómo pinto una pared'])assert.ok(!esDeTienda(x,'es'),x);
});
test('already bought, their own shop or a second question is not a shopping question',async()=>{
 const {esDeTienda,pideCosa}=await import('../../src/lib/asistente/donde-consigo.ts');
 for(const x of ['la ferretería donde compré el cemento no me quiere devolver la plata','where I bought the paint they won\'t refund me','dónde consigo cemento y cuánto ocupo para una acera de 3 por 2','en mi ferretería venden poco, qué hago','la batería del carro que compré donde Juan me salió mala','los repuestos que compré donde Juan salieron malos']){
  assert.ok(!pideCosa(x)&&!esDeTienda(x,'es'),x);for(const r of await pide(x))assert.doesNotMatch(r.text??'',/si lo tienen/,x);}
 for(const x of ['dónde compro cemento en Poás','venden tornillos en Grecia?'])assert.ok(esDeTienda(x,'es'),x);
});
