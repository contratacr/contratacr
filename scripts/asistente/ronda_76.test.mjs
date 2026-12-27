// Round 76 (27-Dec-2026): what can hurt somebody is said with a fixed text, with no model, and never to who only looks for a professional or a price.
import test from 'node:test';
import assert from 'node:assert/strict';
Object.assign(process.env,{NEXT_PUBLIC_DIR_ENABLED:'true',DIR_ENABLED:'true',PRO_ENABLED:'true',ASISTENTE_COTIZACIONES:'on',ASISTENTE_FLUJOS:''});
const {rutaLocal}=await import('./_ruta-local.mjs');
let consulta=null,llamadas=0;
const ruta=await rutaLocal({guiada:true,ia:async(_,i)=>{llamadas++;if(consulta&&/"quiere"/.test(i.messages[0].content)&&/"completo"/.test(i.messages[0].content))return {response:JSON.stringify(consulta)};throw Error('sin modelo');}});
const log=console.log;console.log=(...a)=>/^\[(?:asistente|ai-assistant)\]/.test(String(a[0]))?undefined:log(...a);
const {charla}=await import('./_varios-turnos.mjs');
const {avisoSeguro,conNoMezcle}=await import('../../src/lib/asistente/aviso-seguro.ts');
const dice=async(t,l='es')=>(await charla(ruta,t,l)).at(-1).texto,caso=(t,l='es',antes=[])=>avisoSeguro(t,antes,[],l)?.caso??null;

test('each danger has its fixed text, in both languages, without the model',async()=>{
 for(const [t,l,si] of [
  [['como quito el sarro de la ducha','y si es ducha electrica?'],'es',/corte la corriente en la caja de breakers.*electricista/s],
  [['can i clean the electric shower myself'],'en',/cut the power at the breaker box.*electrician/s],
  [['donde pongo el cilindro de gas'],'es',/de pie, afuera y en un lugar ventilado/],
  [['is it safe to leave a gas tank outside in the rain'],'en',/upright, outside and in a ventilated place/],
  [['is it safe to leave a gas tank outside in the rain','how do i know if it leaks'],'en',/do not turn anything on.*9-1-1 from outside/s],
  /* Round 77: the source read says that brakes that only squeal go to a garage as soon as possible, and that the ones that grind or leak are not driven. */[['el del taller me cambio los frenos ayer y hoy chillan'],'es',/lo antes posible.*no lo maneje más/s],
  [['my brakes went soft'],'en',/as soon as possible.*do not drive it any more/s],
  [['los frenos no me responden','lo puedo llevar al taller despacio'],'es',/ni hasta el taller.*grúa/s],
  [['le eche acido muriatico al inodoro y sigue tapado'],'es',/Nunca mezcle.*cloro/s],
  [['i poured drain cleaner and it is still clogged, should i add bleach'],'en',/Never mix.*bleach/s],
 ]){llamadas=0;const d=await dice(t,l);assert.match(d,si,t.join(' | '));if(t.length===1)assert.equal(llamadas,0,t[0]);}
});
test('gas that is smelled keeps the warning that goes first',async()=>{
 assert.match(await dice(['huele a gas en la cocina']),/^Antes que nada: salgan todos.*9-1-1 desde afuera/s);
 assert.match(await dice(['la ducha electrica me pega corriente']),/^Antes que nada: no lo toque/);
});
test('who only looks for a professional or a price gets no warning',async()=>{
 for(const t of ['cuanto cuesta instalar una ducha electrica','busco electricista para cambiar la ducha electrica','instalacion de ducha electrica en Heredia','busco tecnico de gas en Heredia','venta de cilindros de gas en Cartago','cuanto cuesta cambiar los frenos','cambio de frenos','busco mecanico de frenos','donde compro acido muriatico','busco fontanero para destapar un caño','how much to fix brakes','brake mechanic in escazu','electric shower installation','reparo frenos y suspension','crema con acido hialuronico','como lavo el termo del cafe','los frenos de la bici chillan','tanque de gas del carro'])
  assert.equal(caso(t),null,t);
 assert.match(await dice(['cambio de frenos']),/^Mecánica automotriz/);
});
test('with a danger and a search, the warning goes first and the list stays',async()=>{
 const d=await dice(['ocupo mecanico en Heredia, el carro se quedo sin frenos']);assert.match(d,/^No lo maneje/);assert.match(d,/Mecánica automotriz en Heredia/);
});
test('an answer that names acid or vinegar to clean says never to mix it',async()=>{
 assert.match(conNoMezcle('Puede usar productos ácidos suaves para disolver el sarro.','como quito el sarro','es'),/Nunca mezcle ácido/);
 assert.equal(conNoMezcle('Ponga vinagre y sal.','receta de ceviche','es'),'Ponga vinagre y sal.');
 assert.equal(conNoMezcle('Pase un paño húmedo.','como limpio la mesa','es'),'Pase un paño húmedo.');
 consulta={quiere:'saber',completo:'cómo quitar el sarro de la ducha',de:'practico',respuesta:['Puede usar vinagre para quitar el sarro de la ducha.'],oficio:''};
 const d=await dice(['como quito el sarro de la ducha']);if(/vinagre/.test(d))assert.match(d,/Nunca mezcle/);consulta=null;
});
