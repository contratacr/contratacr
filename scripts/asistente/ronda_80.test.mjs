// Round 80 (27-Dec-2026): a category named by its name is looked for where they said.
import test from 'node:test';
import assert from 'node:assert/strict';
Object.assign(process.env,{NEXT_PUBLIC_DIR_ENABLED:'true',DIR_ENABLED:'true',PRO_ENABLED:'true',ASISTENTE_COTIZACIONES:'on',ASISTENTE_FLUJOS:''});
const {rutaLocal}=await import('./_ruta-local.mjs'),ruta=await rutaLocal({guiada:true,ia:async()=>{throw new Error('sin modelo');}});
const log=console.log;console.log=(...a)=>/^\[(?:asistente|ai-assistant)\]/.test(String(a[0]))?undefined:log(...a);
const {charla}=await import('./_varios-turnos.mjs'),{conNegocio}=await import('./_negocios.mjs');
const dice=async(t,l='es')=>(await charla(ruta,t,l)).at(-1).texto;

test('«primero lo de X»: X by its name, or by the word they used, in the place they said',async()=>{
 const dos='ocupo cortar el zacate y tambien arreglar un porton electrico en santa ana';
 for(const [l,t,re] of [['es',[dos,'primero lo de herreria'],/^Herrería en Santa Ana/],['es',[dos,'primero lo del porton'],/^Portones eléctricos en Santa Ana/],['es',['ocupo cortar el zacate en santa ana','mejor lo de pintura'],/^Pintura en Santa Ana/],['es',['ocupo cortar el zacate en santa ana','primero lo de herreria en heredia'],/^Herrería en Heredia/],['en',['i need my lawn mowed in santa ana','first the welding'],/^Welding in Santa Ana/]])assert.match(await dice(t,l),re,t.join(' / '));
 assert.doesNotMatch(await dice(['ocupo cortar el zacate en santa ana','primero lo del precio']),/★/);
});
test('with only the text of the chat, the place is the one of the last list',async()=>{
 const pide=async(a,b,text)=>{const history=[{role:'user',content:a},{role:'assistant',content:b}];return (await conNegocio('visita',async()=>(await ruta.pedir({action:'propose',text,locale:'es',platform:'web',context:{surface:'asistente',contexto:'publico',path:'/asistente'},charla:history,history})).json())).replies[0].text;};
 assert.match(await pide('ocupo cortar el zacate','Jardinería en Santa Ana y en los cantones más cercanos:','primero lo de herreria'),/^Herrería en Santa Ana/);
 assert.match(await pide('ocupo cortar el zacate','Jardinería en todo Costa Rica:','primero lo de herreria'),/^Herrería en todo Costa Rica/);
});
