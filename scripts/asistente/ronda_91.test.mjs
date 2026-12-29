// node --test scripts/asistente/ronda_91.test.mjs
// Round 91: a house that was just fumigated and a pool whose bottom is not seen, read by the risk; and a new quantity does not lose the other amounts.
import test from 'node:test';
import assert from 'node:assert/strict';
Object.assign(process.env,{NEXT_PUBLIC_DIR_ENABLED:'true',DIR_ENABLED:'true',PRO_ENABLED:'true',ASISTENTE_COTIZACIONES:'on',ASISTENTE_FLUJOS:''});
const {rutaLocal}=await import('./_ruta-local.mjs');
const ruta=await rutaLocal({guiada:true,ia:async()=>{throw Error('sin modelo');}});
const log=console.log;console.log=(...a)=>/^\[(?:asistente|ai-assistant)\]/.test(String(a[0]))?undefined:log(...a);
const {charla}=await import('./_varios-turnos.mjs');
const {noTodavia}=await import('../../src/lib/asistente/antes-de-volver.ts');
const {cuantasUnidades}=await import('../../src/lib/asistente/cuantas-unidades.ts');
const fin=async(l,...t)=>(await charla(ruta,t,l)).at(-1).texto;

test('after a fumigation nobody goes in before the time that whoever did it gives, and what the baby touches is cleaned',async()=>{
 for(const t of [['cuánto tiempo hay que esperar para bañarse después de fumigar la casa','tengo un bebé'],['ayer fumigaron el apartamento','ya puede entrar la bebe?'],['fumigaron por cucarachas','mi hijo gatea, es peligroso?'],['tiraron veneno para hormigas en toda la casa','tengo gemelos de 6 meses']]){
  const x=await fin('es',...t);assert.match(x,/No entren todavía, y menos el bebé\..*plazo que indique quien fumigó.*confírmelo.*ventile.*limpie lo que el bebé toca/,t[0]);assert.doesNotMatch(x,/\d+ ?(?:horas?|minutos?|días?)/);
 }
 for(const t of [['the exterminator just left','when can my newborn go back in'],['they had the house fumigated today','is it ok for the baby']])assert.match(await fin('en',...t),/Do not go in yet, least of all the baby\..*time given by whoever treated.*air the house and clean what the baby touches/,t[0]);
 // Somebody feels unwell: out, and 9-1-1 first.
 assert.match(await fin('es','fumigaron hace una hora y me siento mareado'),/^Llame ya al 9-1-1[^]*aire fresco/);
 assert.match(await fin('en','the exterminator just left','my head hurts and i feel sick'),/9-1-1/);
 // Before it is done, with the list on screen.
 assert.match(await fin('es','fumigación en Heredia','tengo un recién nacido'),/plazo que indique quien fumiga/);
});
test('a pool whose bottom is not seen: nobody gets in',async()=>{
 for(const t of [['my pool turned cloudy after the rain','can the kids swim'],['cant see the bottom of the pool, party is today'],['is the hot tub safe, the water is foamy and cloudy']])assert.match(await fin('en',...t),/Nobody gets in yet.*clear and the bottom easy to see/,t[0]);
 for(const t of [['la piscina amaneció verde','se pueden meter los chiquitos?'],['el agua de la piscina esta turbia, nos podemos bañar'],['no se ve el fondo de la piscina','es peligroso?']])assert.match(await fin('es',...t),/Nadie se mete todavía.*clara y verse bien el fondo/,t[0]);
 assert.match(await fin('es','le eche cloro a la piscina hace un rato, ya se pueden meter'),/Todavía no\. Esperen el tiempo que diga la etiqueta/);
});
test('the green pool, with no question: the list of who cleans it and the notice, and the talk goes on',async()=>{
 for(const [l,re,...t] of [['en',/Nobody should get in until the water is clear.*Pool cleaning/s,'my pool turned green over the weekend'],['es',/Que nadie se meta hasta que el agua esté clara.*Limpieza de piscinas/s,'la piscina amaneció turbia'],['en',/In which province/,'my pool turned green over the weekend','the pump is making a grinding noise too']])assert.match(await fin(l,...t),re,t.at(-1));
});
test('what it cost, what somebody says to do, and a loose «ok», are not the notice',()=>{
 for(const [l,x,...h] of [['es','fumigamos las casas del condominio, salio en 150 mil'],['es','la casa 4 no pone nada, entonces entre los demas','fumigamos las casas del condominio, salio en 150 mil'],['es','mi esposo dice que les eche veneno','se metio un murcielago al cielo raso'],['en','ok and can you find me another one, this guy looks busy','the pool turned green overnight']])assert.equal(noTodavia(x,h,l),null,x);
});
test('whoever looks for somebody or a price gets that',()=>{
 for(const [l,x] of [['es','busco quien fumigue en Heredia'],['es','cuanto cuesta fumigar una casa'],['es','fumigaron hace dos meses y volvieron las cucarachas'],['en','pool cleaning in Escazu, the water is green'],['es','quiero pintar la piscina de verde'],['en','is there a pool at the hotel'],['es','la pared está sucia']])assert.equal(noTodavia(x,[],l),null,x);
});
test('a new quantity keeps the price of each and what goes apart',async()=>{
 for(const x of ['client wants 20 shirts now','make it 20 shirts','she needs 20 shirts instead'])assert.match(await fin('en','quote: 14 custom t shirts at 9 dollars each','plus 25 for the design',x),/20 × \$9 \+ \$25 = \$205/,x);
 for(const x of ['ahora quiere 18 gorras','el cliente ocupa 18 gorras'])assert.match(await fin('es','cotizacion de 12 gorras bordadas a 7 mil cada una','mas 20 mil del diseño',x),/18 × ₡7\.000 \+ ₡20\.000 = ₡146\.000/,x);
 assert.match(await fin('en','quote for 10 chairs at 20 dollars each','she also wants 2 tables at 50'),/10 × \$20 = \$200[^]*2 × \$50 = \$100[^]*Total: \$300/);
 // The reading «how many units» covers nothing here: it left the $25 out.
 assert.equal(cuantasUnidades({clase:'cantidad',necesita:[20],cubre:1,precio:9,unidad:'shirts'},['14 custom t shirts at 9 dollars each','plus 25 for the design','client wants 20 shirts now'],'en'),null);
 assert.match(cuantasUnidades({clase:'cantidad',necesita:[12],cubre:1.5,precio:0,unidad:'cajas'},['la caja cubre 1,5 metros y ocupo 12 metros'],'es'),/8/);
});
// The model that reads the message used to answer before the notice, with the list again.
test('looking for pest control with a baby: the notice comes before any reading of the model',async()=>{
 const antes=ruta.llamadas.length;await charla(ruta,['fumigación en Heredia'],'es');const una=ruta.llamadas.length-antes,desde=ruta.llamadas.length;
 assert.match(await fin('es','fumigación en Heredia','estoy embarazada'),/la persona embarazada no esté en las partes tratadas/);assert.equal(ruta.llamadas.length-desde,una);
});
test('«son», the verb, is not a son',async()=>{
 assert.match(await fin('es','cotizacion de fumigar una bodega','son 90 mil'),/90/);assert.doesNotMatch(await fin('es','fumigación en Heredia','son tres cuartos'),/los niños/);
 assert.equal(noTodavia('my son is 2',['the exterminator just left'],'en')?.caso,'fumigado');
});
test('the baby shower they plan is not a service they offer',async()=>{
 const {seOfrece}=await import('../../src/lib/asistente/correccion.ts');
 for(const x of ['we are planning a baby shower in Escazu','we are painting our house'])assert.ok(!seOfrece(x,'en'),x);
});
