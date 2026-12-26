// node --test scripts/asistente/ronda_60.test.mjs
// Round 60: a question about the work itself is never «noted» as a detail, and who tells what happened without asking for anybody gets no list for it.
import test from 'node:test';
import assert from 'node:assert/strict';
process.env.NEXT_PUBLIC_DIR_ENABLED='true';process.env.DIR_ENABLED='true';process.env.PRO_ENABLED='true';process.env.ASISTENTE_COTIZACIONES='on';process.env.ASISTENTE_FLUJOS='';
const {rutaLocal}=await import('./_ruta-local.mjs');
let elige=null;const src=new URL('../../src/lib/asistente/',import.meta.url).href;
const {VERIFICADAS}=await import(src+'respuestas-verificadas.ts'),{esPregunta,cuentaAlgo}=await import(src+'es-pregunta.ts');
const ruta=await rutaLocal({guiada:true,ia:async(_m,i)=>{if(!elige||!(i.messages?.[0]?.content??'').startsWith('En Costa Rica alguien'))throw new Error('no model in this test');return {response:JSON.stringify({n:elige==='nada'?0:DEL_TRABAJO.findIndex(v=>v.id===elige)+1})};}});
const {DEL_TRABAJO}=await import(src+'elegir-respuesta.ts');
const log=console.log;console.log=(...a)=>/^\[(?:asistente|ai-assistant)\]/.test(String(a[0]))?undefined:log(...a);console.warn=console.error=()=>{};
const {charla}=await import('./_varios-turnos.mjs');
const van=async casos=>{for(const [l,t,re,no] of casos){const x=(await charla(ruta,t,l)).at(-1).texto;assert.match(x,re,t.join(' | '));if(no)assert.doesNotMatch(x,no,t.join(' | '));}};

test('questions without their signs, and details that only look like one',()=>{
 for(const x of ['por donde empiezo','quien paga','me la puede explicar','sirve lo que venden en el super','cuanto espacio ocupa','el mantenimiento quien lo hace','could it be a leak','que tengo que guardar','puede ser del trabajo anterior','sera que la rompen','vale la pena'])assert.ok(esPregunta(x),x);
 for(const x of ['que no use cloro','puede ser en la tarde','es de madera','la puerta es de metal','son tres cuartos','como 30 personas','que sea amable','es para la cochera','si es posible el sabado','when it rains it leaks','somos como 60'])assert.ok(!esPregunta(x),x);
 for(const x of ['hice un trato de palabra con un albañil','a guy offered to fix my gate for half the price','no me gusto lo que me hicieron en el pelo','my water bill doubled','el vecino corto un arbol y cayo en mi cerca','no entiendo la factura que me dieron'])assert.ok(cuentaAlgo(x),x);
 for(const x of ['tengo hormigas por todo lado','my roof is rusty','se me quedo la llave adentro','la ducha me da toques','quiero remodelar el baño','ocupo un albañil, hice un trato con otro y quedo mal','mi vecino necesita un pintor'])assert.ok(!cuentaAlgo(x),x);
});
test('with no model, a question is never noted and does not go in the message',()=>{elige=null;return van([
 ['es',['quiero remodelar el baño','por donde empiezo'],/./,/Anotado|En qué provincia/],
 ['es',['tengo hormigas por todo lado','sirve lo que venden en el super'],/./,/Anotado|En qué provincia/],
 ['es',['ocupo un pintor en heredia','quien paga la pintura','son tres cuartos','deme el mensaje'],/tres cuartos/,/quien paga/],
 ['es',['ocupo un pintor en heredia','son tres cuartos'],/Anotado: "son tres cuartos"/],
]);});
test('the checked answers of the work are chosen in the middle of a search',async()=>{
 for(const [id,l,t,re] of [
  ['tra_empezar','es',['quiero remodelar el baño','por donde empiezo'],/fotos y medidas/],
  ['tra_mientras','es',['quiero remodelar el baño','se puede usar mientras'],/qué días no lo va a poder usar/],
  ['tra_arreglo','en',['my roof is rusty','can it be painted or do i replace it'],/how long the fix would last/],
  ['tra_trato','es',['hice un trato de palabra con un albañil'],/por escrito hoy/],
  ['tra_barato','en',['a guy offered to fix my gate for half the price'],/similar work/],
  ['tra_fuga','en',['my water bill doubled'],/meter/],
  ['tra_quien_paga','es',['ocupo alguien que arregle una cerca','quien paga si la rompio el vecino'],/depende de cómo pasó/],
 ]){elige=id;await van([[l,t,re]]);}
 // None of them: what there was stays.
 elige='nada';await van([['es',['no me gusto lo que me hicieron en el pelo'],/No le entendí/]]);elige=null;
});
test('who was already let down keeps the answer of the claim',async()=>{
 elige='sit_plata';await van([['es',['contrate a un pintor y me dejo la mitad sin pintar','ya le pague todo'],/Reclámele por escrito/],['en',['i hired a painter off this site and he ghosted me','he has my deposit'],/Claim it in writing/]]);
 elige=null;await van([['es',['contrate a un pintor y me dejo la mitad sin pintar','ya le pague todo','que puedo hacer'],/./,/no adelante plata/]]);
});
test('after one of them, the search goes on',async()=>{
 elige='tra_empezar';const r=await charla(ruta,['quiero remodelar el baño','por donde empiezo','ahora busqueme a alguien en grecia'],'es');elige=null;
 assert.match(r.at(-1).texto,/remodelaci/i);assert.match(r.at(-1).texto,/profesionales\/remodelacion\/alajuela/);
});
test('the same one asked again has something new to say',async()=>{
 elige='tra_arreglo';const r=await charla(ruta,['my roof is rusty','can it be painted or do i replace it','so can it be painted'],'en');elige=null;assert.match(r.at(-1).texto,/send this with the photos/);assert.doesNotMatch(r.at(-1).texto,/As I said/);
 for(const v of VERIFICADAS)if(v.mas)for(const l of ['es','en'])assert.ok(v.mas[l].length<=300&&!/[«»“”]/.test(v.mas[l]),v.id);
});
test('said by rule, with no model',()=>{elige=null;return van([
 ['es',['le hago una pregunta'],/Claro, dígame/],['en',['can i ask you something'],/go ahead/],['es',['una consulta'],/Claro, dígame/],
 ['es',['como se si es real el que me escribe','me pide la clave'],/No se la dé a nadie/],
 ['es',['queremos hacer una piscina','ocupa permiso'],/municipalidad/,/Gestor/],
 ['es',['quiero remodelar el baño','tiene que ser en verano'],/la lluvia atrasa/],
 ['en',['a guy offered to fix my gate','sounds too good'],/similar work/],
 ['es',['si yo soy menor de edad puedo trabajar'],/antes de los 15/],['es',['si yo soy menor de edad puedo trabajar','tengo 16'],/tarjeta de identidad de menores/],['en',['can i get a job if im 16'],/./],
 ['en',['a guy offered to paint my house','sounds too good','he wants cash up front'],/do not pay anything yet/,/to get a job/],
 ['es',['me pide la clave','que hago'],/bloquee ese contacto/],
 ['es',['me da miedo que me estafen'],/./,/Reclámele/],
 ['es',['ocupo pintor en heredia','y si no tengo factura'],/recibo de lo que le pagué/],
]);});
test('the thread: where at their place, someone else there, jobs like that',()=>{elige=null;return van([
 ['en',['wedding planner','on the beach'],/./,/atracciones/],
 ['en',['my gate is broken, i need a welder','ok find me someone else in atenas'],/Atenas|Alajuela/,/not among the things/],
 ['es',['donde veo empleos asi'],/empleos/,/"veo/],
 ['en',['a guy offered to paint my house for half the price','ok find me someone else in atenas'],/Atenas|Alajuela/,/not among|did not quite/],
 ['es',['ocupo contador en heredia','quien me ayuda con eso'],/cualquiera de la lista/],
]);});
