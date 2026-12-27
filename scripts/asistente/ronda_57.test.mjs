// node --test scripts/asistente/ronda_57.test.mjs
// Round 57: burns under running water, breathing that is not normal, the metres of a fence, nothing lost of what they asked to mention, sums with two chairs
// for one price, and the closed list of checked answers in place of the card said again, the trade of a loose word or «no le entendí».
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
process.env.NEXT_PUBLIC_DIR_ENABLED='true';process.env.DIR_ENABLED='true';process.env.PRO_ENABLED='true';process.env.ASISTENTE_COTIZACIONES='on';process.env.ASISTENTE_FLUJOS='';
const {rutaLocal}=await import('./_ruta-local.mjs');
// `elige`: the id the model would choose from the list; without it there is no model.
let elige=null,pedidos=0;
const ruta=await rutaLocal({guiada:true,ia:async(_m,i)=>{const s=i.messages?.[0]?.content??'';if(!elige||!s.includes('{"n":número}')||!s.startsWith('En ContrataCR'))throw new Error('no model in this test');pedidos++;return {response:JSON.stringify({n:typeof elige==='number'?elige:E.VERIFICADAS.findIndex(v=>v.id===elige)+1})};}});
const log=console.log;console.log=(...a)=>/^\[(?:asistente|ai-assistant)\]/.test(String(a[0]))?undefined:log(...a);console.warn=console.error=()=>{};
const {charla}=await import('./_varios-turnos.mjs'),src=new URL('../../src/lib/asistente/',import.meta.url).href,raiz=new URL('../../src/',import.meta.url);
const V=await import(src+'respuestas-verificadas.ts'),E={...await import(src+'elegir-respuesta.ts'),VERIFICADAS:V.VERIFICADAS};
const ultimo=async(t,l='es')=>(await charla(ruta,t,l)).at(-1).texto;
const van=async casos=>{for(const [l,t,re,no] of casos){const x=await ultimo(t,l);assert.match(x,re,t.join(' | '));if(no)assert.doesNotMatch(x,no,t.join(' | '));}};
const texto=(id,l='es')=>E.textoVerificado(id,l,{sesion:false,profesional:false}).texto;

test('a burn: cool running water 20 minutes, never ice',()=>van([
 ['es',['mi sobrina se quemo el brazo con cafe hirviendo'],/agua fresca[^]*20 minutos/],
 ['en',['my daughter burned her arm with boiling water'],/cool running water[^]*20 minutes/i],
]));
test('no answer and strange breathing: never «no» to the chest',()=>van([
 ['es',['mi papa esta tirado y no responde','respira raro, como roncando'],/9-1-1[^]*(?:pecho)/,/^No\b/],
 ['es',['mi papa esta tirado y no responde','respira raro','le hago masaje en el pecho?'],/pecho/,/^No\b|no le presione/],
 ['en',['my grandpa collapsed and does not respond','he is gasping','should i do chest compressions?'],/chest/,/^No\b/],
]));
test('the current first, also when they fell or do not answer',()=>van([
 ['es',['mi primo metio un cuchillo en el toma y quedo tirado, no contesta'],/9-1-1[^]*No toque a la persona/],
 ['en',['my nephew stuck a key in the outlet and passed out'],/9-1-1[^]*Do not touch the person/],
]));
test('to fence 15 by 40 is 110 metres, not 600',()=>van([
 ['es',['quiero cercar un terreno de 15 por 40 metros, cuantos metros de malla ocupo'],/\b110\b/,/\b600\b/],
 ['en',['how much fence do i need for a 15 by 40 meter lot'],/\b110\b/,/\b600\b/],
]));
test('what they asked to mention is in the message',()=>van([
 ['es',['busco un chef en Escazu','escribame un mensaje para mandarle y mencione que soy alergico al mani'],/"[^"]*al[eé]rgic[oa] al man[ií][^"]*"/i],
]));
test('a sum is right or is not given',async()=>{
 const x=await ultimo(['sumeme esto: vendi 3 mesas a 20 mil cada una y 40 mil por dos sillas']);assert.doesNotMatch(x,/140[. ]?000/);
 const y=await ultimo(['cuanto es 4 cuartos a 25 mil cada uno']);assert.match(y,/100[.,\s]?000/);
});
test('after a sum they are still telling the quote: a name is not a place',()=>van([
 ['es',['hacer una cotización','son 4 llantas a 55 mil cada una','Raúl Pérez'],/* Since round 67 it is read as the client. *//El cliente es Raúl Pérez/,/Zeled[oó]n|Llantas y aros/],
 ['es',['hacer una cotización','son 4 llantas a 55 mil cada una','adelanto de cien mil colones para pedirlas','Marta Solano'],/El cliente es Marta Solano/],
]));
test('back to the resume by its name: the tool, not «that is all I know»',()=>van([
 ['es',['Hacer mi currículum','ocupo un electricista en cartago','sigamos con el curriculum'],/herramienta Curr[ií]culum/],
 ['en',['make my resume','actually how do i find a plumber first','in Grecia','ok back to the resume'],/Resume tool/],
]));
test('every checked answer exists, is short and is written as the rest',()=>{
 assert.equal(new Set(V.VERIFICADAS.map(v=>v.id)).size,V.VERIFICADAS.length);
 for(const v of V.VERIFICADAS)for(const l of ['es','en']){const x=E.textoVerificado(v.id,l,{sesion:false,profesional:false});assert.ok(x?.texto,`${v.id} ${l}`);assert.ok(x.texto.length<=390,`${v.id} ${l} ${x.texto.length}`);assert.ok(!/[«»“”]/.test(x.texto),v.id);if(l==='es')assert.doesNotMatch(x.texto,/\b(?:tu|tus|vos|tienes|puedes|podés|tenés|haz|abre tu)\b/i,v.id);}
});
test('the list chosen by the model: only when the rules did not get it, and never written by it',async()=>{
 elige='neg_sin_correo';assert.ok((await ultimo(['mi negocio ya sale aqui y yo no lo puse','y si no tengo el correo de ahi'])).startsWith(texto('neg_sin_correo')));
 // A number that is not in the list is nobody's answer.
 elige=9999;const x=await ultimo(['mi negocio ya sale aqui y yo no lo puse','y si no tengo el correo de ahi']);assert.ok(!V.VERIFICADAS.some(v=>!('tema' in v)&&!('duda' in v)&&x.startsWith(v.es)));
 // A plain search is not asked to the list.
 elige='sit_gratis';pedidos=0;const y=await ultimo(['busco un electricista en Heredia']);assert.equal(pedidos,0);assert.ok(!y.startsWith(texto('sit_gratis')));
 elige=null;
});
test('how somebody hurt is, is never a search',async()=>{
 for(const [l,t] of [['es',['mi tio se desmayo y no despierta','esta en el sillon']],['es',['mi abuela se desplomo y no reacciona','sigue en la silla']],['en',['my uncle fainted and is not waking up','hes on the couch']]]){const x=await ultimo(t,l);assert.match(x,/9-1-1|pecho|chest/,t.join(' | '));assert.doesNotMatch(x,/en todo Costa Rica:|in all of Costa Rica:|¿Busca|\[San José\]/,t.join(' | '));}
 assert.match(await ultimo(['mi tio se desmayo y no despierta','ocupo un electricista en Heredia']),/Electricidad en Heredia/);
});
test('a danger never goes through the list',async()=>{
 elige='sit_gratis';pedidos=0;
 for(const t of [['mi papa esta tirado y no responde','que mas hago'],['huele a gas en la cocina','y ahora que'],['se me quemo la mano con aceite','y despues que le pongo']])assert.ok(!(await ultimo(t)).includes(texto('sit_gratis')),t.join(' | '));
 assert.equal(pedidos,0);elige=null;
});
test('without a model the site still answers what is said in full',()=>van([
 ['es',['como cierro sesion en todos los aparatos'],/sesi[oó]n/,/^(?:Servicios de TI|No le entend)/],
 ['es',['quiero hablar con una persona del equipo'],/soporte|persona/i,/en todo Costa Rica:/],
]));
// Case 17 of round 56. If the form ever lets the photos of a published request be changed, the answer changes with it.
test('photos of a published request: not added afterwards, and it is said',async()=>{
 const forma=readFileSync(new URL('components/projects/publish-project-modal.tsx',raiz),'utf8'),api=readFileSync(new URL('app/api/projects/route.ts',raiz),'utf8');
 assert.match(forma,/conPreguntas\s*=\s*guiado\s*&&\s*!editar/);
 const de=api.indexOf('action === "edit"'),cambios=/const cambios = \{[^}]*\}/.exec(api.slice(de))?.[0]??'';assert.ok(de>0&&cambios);assert.doesNotMatch(cambios,/photo|foto/);
 assert.match(texto('sol_fotos'),/no se/i);assert.match(texto('sol_que_edita'),/Las fotos[^]*no se cambian/);
 assert.match(texto('sol_fotos','en'),/not|cannot/i);
 assert.doesNotMatch(await ultimo(['ya publique mi solicitud, le puedo agregar fotos?']),/^S[ií]\b/);
});
