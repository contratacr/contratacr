/** «Dónde consigo X», with «Preguntar a los negocios» on: offered only for hardware stores and car parts stores, with their canton. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {rutaLocal} from './_ruta-local.mjs';
Object.assign(process.env,{NEXT_PUBLIC_DIR_ENABLED:'true',DIR_ENABLED:'true',PRO_ENABLED:'true',ASK_BUSINESSES_ENABLED:'true',ASISTENTE_COTIZACIONES:'on',ASISTENTE_FLUJOS:'',ASISTENTE_ORDEN:'1',ASISTENTE_PRIMERO_POR_MINUTO:'100'});
const ruta=await rutaLocal({guiada:true,ia:async()=>{throw Error('sin cupo');}});
const pide=async(text,antes=[],locale='es')=>(await(await ruta.pedir({action:'propose',text,locale,platform:'web',context:{surface:'asistente',contexto:'publico',path:'/asistente'},
 charla:antes.map(content=>({role:'user',content})),history:antes.map(content=>({role:'user',content,serviceId:null}))})).json()).replies??[];
const enlace=r=>r.find(x=>/preguntar-a-negocios/.test(x.href??''))?.href??null;

test('hardware and parts: the link with the kind and the canton',async()=>{
 assert.equal(enlace(await pide('dónde consigo cemento y varilla en Poás')),'/preguntar-a-negocios?rubro=ferreterias&canton=al-po');
 assert.equal(enlace(await pide('where can i get Liqui Moly oil in Poás',[],'en')),'/en/preguntar-a-negocios?rubro=repuestos&canton=al-po');
 assert.equal(enlace(await pide('¿ellos sí tienen?',['dónde consigo repuestos para una Hilux en Grecia'])),'/preguntar-a-negocios?rubro=repuestos&canton=al-gr');
});
test('no other kind of shop gets it',async()=>{
 for(const x of ['dónde consigo alimento para conejo en Cartago','dónde consigo el medicamento Losartán en Turrialba','dónde consigo una llanta para moto en Liberia','busco un electricista en Heredia'])assert.equal(enlace(await pide(x)),null,x);
});
test('each offered link is an address the site understands',async()=>{
 const {problemas}=await import('./_destinos.mjs');
 for(const [x,l] of [['dónde consigo cemento en Poás','es'],['where can i get Liqui Moly oil in Poás','en'],['where can i buy PVC pipe in Heredia','en']])assert.deepEqual(problemas(enlace(await pide(x,[],l)),{locale:l}),[],x);
});
