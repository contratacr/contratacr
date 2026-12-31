// Round 140: the open items of the 139. No model is asked here: its answers are made up.
import test from 'node:test';
import assert from 'node:assert/strict';
Object.assign(process.env,{NEXT_PUBLIC_DIR_ENABLED:'true',DIR_ENABLED:'true',PRO_ENABLED:'true',ASISTENTE_COTIZACIONES:'on',ASISTENTE_FLUJOS:'',ASISTENTE_PRIMERO_POR_MINUTO:'60'});
process.env.ASISTENTE_ORDEN='1';
const {rutaLocal}=await import('./_ruta-local.mjs'),{charlaLocal}=await import('./_charla-local.mjs');
const {cargar}=await import('./_carga.mjs'),raiz=new URL('../../',import.meta.url),c=f=>cargar(raiz,{})(`lib/asistente/${f}`);
const {enColones}=await c('jerga.ts'),{cifrasNuevas,unoPuso}=await c('sin-inventar.ts'),{tiempoDeLosDos}=await c('nada-se-pierde.ts');

test('money slang goes to the model in colones, and roof tiles stay',()=>{
 for(const [dice,queda] of [
  ['cuanto es 7 tejas mas 2 rojos y medio','cuanto es ₡700 mas ₡2500'],['son 2 rojos y medio entre 4','son ₡2500 entre 4'],['15 rojos por hora','₡15000 por hora'],
  ['don Carlos me pago 35 tejas por cortar el zacate','don Carlos me pago ₡3500 por cortar el zacate'],['quedaron en dar 3 tejas de adelanto','quedaron en dar ₡300 de adelanto'],
  ['cambiar 35 tejas por 20 mil','cambiar 35 tejas por 20 mil'],['quitar 7 tejas mas 2 laminas','quitar 7 tejas mas 2 laminas'],['compre 2 rojos y medio kilo de clavos','compre 2 rojos y medio kilo de clavos'],['2 melones y medio','₡2500000'],
  ...['se me quebraron 12 tejas y el casero no responde','necesito cambiar 7 tejas.','me dieron 20 tejas y venían quebradas','cobro por cambiar 35 tejas, son 40 mil','en el tour vimos 3 tucanes.','en el tour vimos 3 tucanes y 2 monos'].map(t=>[t,t]),['8 tucanes y 3 rojos','₡40000 y ₡3000'],['15 tejas + 4 rojos + 2 tucanes','₡1500 + ₡4000 + ₡10000'],['costs 4 tucanes and 6 tejas, ok','costs ₡20000 and ₡600, ok']])
  assert.equal(enColones(dice),queda,dice);
});

const ASADO=['somos 6 y la cuenta del asado salio en 74 400, cuanto pone cada uno'];
test('what one paid is part of the split, not taken off before it',()=>{
 const es=unoPuso('pero Kevin puso las carnes, 32 mil, como quedamos',ASADO,'es');
 assert.match(es,/12\.400 cada uno/);assert.match(es,/Kevin ya puso ₡32\.000: se le devuelven ₡19\.600/);
 assert.match(unoPuso('y yo pague 5 mil del hielo, cuanto me queda',ASADO,'es'),/Usted ya puso ₡5\.000: le falta poner ₡7\.400/);
 const en=unoPuso('but Dana paid $90 for the drinks, how much now',['4 of us, the bill was $200, how much each'],'en');
 assert.match(en,/\$50 each/);assert.match(en,/gets \$40 back/);
 assert.match(unoPuso('ya puse 5 mil, cuanto me queda',ASADO,'es'),/Usted ya puso/);assert.match(unoPuso('ya Kevin puso 5 mil, cuanto',ASADO,'es'),/Kevin ya puso/);
 for(const t of ['y ya pagó 32 mil, como quedamos','nadie puso 5 mil, cuanto','quien puso 5 mil, cuanto'])assert.equal(unoPuso(t,ASADO,'es'),null,t);
 for(const [t,a] of [['Kevin puso 32 mil aparte, como quedamos',ASADO],['Kevin puso las carnes, 32 mil',ASADO],['Kevin puso 32 mil y Ana 5 mil, como quedamos',ASADO],['Kevin puso 32 mil, cuanto queda',['cuanto es 74 400 mas 100']],['Kevin me pago 32 mil, cuanto falta',ASADO]])assert.equal(unoPuso(t,a,'es'),null,t);
});
test('the whole route answers it by code, with no model',async()=>{
 const ruta=await rutaLocal({guiada:true,ia:async()=>({choices:[{message:{content:'Cada uno pone ₡{{74400/6}}.'}}],usage:{}})});
 const r=await charlaLocal(ruta,[...ASADO,'pero Kevin puso las carnes, 32 mil, como quedamos']);
 assert.match(r[1],/19\.600/,r[1]);assert.doesNotMatch(r[1],/8\.480/);
});

test('an earlier change that the answer on screen already shows does not send the next one to the tool',()=>{
 const antes=['presupuesto para 45 personas, 4200 por plato mas 38 mil','al final son 52 personas y le hago 5% de descuento'],visto='52 × ₡4.200 = ₡218.400\nTotal con 5 % de descuento: ₡243.580';
 assert.deepEqual(cifrasNuevas(antes,'quedaron en dar 100 mil de adelanto',visto),[]);
 assert.equal(cifrasNuevas(antes,'quedaron en dar 100 mil de adelanto','Eso se hace en Cotizaciones.'),null);
 assert.equal(cifrasNuevas(['3 casados a 4000 y 2 frescos a 800','quite un fresco'],'cuanto es','3 × ₡4.000 = ₡12.000, total 13.600'),null);
});

const CV=(a,b)=>`Ana\n\nExperiencia\nMiscelánea — Supermercado, Alajuela\n${a}\n\nCajera — Supermercado, Alajuela\n${b}\n\nEducación\nNoveno año`;
test('one time said over two jobs is the total, of neither',()=>{
 const dicho=['trabaje 3 años como cajera','me equivoque, fueron 2 años y no era cajera, era miscelanea al principio y despues cajera'];
 for(const p of [CV('3 años','2 años'),CV('[tiempo]','2 años')]){const x=tiempoDeLosDos(p,dicho);
  assert.match(x,/Experiencia\n2 años en total\n\nMiscelánea/);assert.doesNotMatch(x,/3 años|\[tiempo\]|Alajuela\n2 años/);assert.match(x,/Noveno año/);}
 assert.equal(tiempoDeLosDos(tiempoDeLosDos(CV('3 años','2 años'),dicho),dicho),tiempoDeLosDos(CV('3 años','2 años'),dicho),'applied again, the same');
 const en='Experience\nDishwasher — Cafe, 2 years\n\nCook — Cafe\n\nSkills\ncooking';
 assert.match(tiempoDeLosDos(en,['2 years at the cafe, first as a dishwasher then as a cook']),/2 years in total\n\nDishwasher — Cafe\n/);
 for(const d of ['primero 2 años de miscelanea y despues cajera','fueron 2 años al principio de miscelanea y 3 años despues de cajera','2 años de cajera'])assert.equal(tiempoDeLosDos(CV('2 años','[tiempo]'),[d]),CV('2 años','[tiempo]'),d);
});
