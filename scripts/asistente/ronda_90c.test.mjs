// node --test scripts/asistente/ronda_90c.test.mjs
// Round 90, third part: how many they are, said once in any way, serves for the messages after it; and a split by the days each one was there.
import test from 'node:test';
import assert from 'node:assert/strict';
Object.assign(process.env,{NEXT_PUBLIC_DIR_ENABLED:'true',DIR_ENABLED:'true',PRO_ENABLED:'true',ASISTENTE_COTIZACIONES:'on',ASISTENTE_FLUJOS:''});
const {rutaLocal}=await import('./_ruta-local.mjs');
const ruta=await rutaLocal({guiada:true,ia:async()=>{throw Error('sin modelo');}});
const log=console.log;console.log=(...a)=>/^\[(?:asistente|ai-assistant)\]/.test(String(a[0]))?undefined:log(...a);
const {charla}=await import('./_varios-turnos.mjs');
const {repartoDesigual}=await import('../../src/lib/asistente/reparto-desigual.ts');
const fin=async(l,...t)=>(await charla(ruta,t,l)).at(-1).texto;

test('how many they are, said in any way, is not asked again',async()=>{
 const uno='one of us used it two extra days and that was 60 dollars more on top';
 for(const x of ['four of us rented a car for 212 dollars, how much each','we rented a car for 212 dollars, there were four of us','me, my brother, my cousin and my friend split a car rental, 212 dollars'])assert.match(await fin('en',x,uno),/\$53 each[^]*\$113/,x);
 const suyo='uno lo usó dos días extra y eso fueron 20 mil más aparte';
 for(const x of ['cuatro de nosotros alquilamos un carro en 100 mil, cuánto cada uno','somos cuatro y alquilamos un carro en 100 mil','alquilamos un carro en 100 mil entre los cuatro'])assert.match(await fin('es',x,suyo),/₡25\.000 cada uno[^]*₡45\.000/,x);
 for(const [l,x,y,re] of [['es','mi hermano y yo pagamos 60 mil de cabina','él pidió una cama extra de 10 mil más aparte',/₡30\.000[^]*₡40\.000/],['en','my brother and i split a 60 dollar cabin','he ordered dinner for 10 dollars more on top',/\$30[^]*\$40/]])assert.match(await fin(l,x,y),re,x);
});
test('half of the days: by days, said so, and the equal split too',async()=>{
 const es=await fin('es','alquilamos una casa en la playa por 180 mil entre 3','mi prima solo se quedó la mitad de los días, cuánto paga cada uno');
 assert.match(es,/Si reparten por días, son 2,5 partes/);assert.match(es,/Quien estuvo menos días pone ₡36\.000\. Cada uno de los otros 2 pone ₡72\.000/);assert.match(es,/por igual[^]*₡60\.000/);
 const en=await fin('en','we rented a beach house for 180 dollars, three of us','my cousin only stayed half the days, how much does each pay');
 assert.match(en,/If you split it by days, it is 2\.5 shares/);assert.match(en,/pays \$36\. Each of the other 2 pays \$72/);assert.match(en,/equally[^]*\$60/);
 assert.match(await fin('es','entre los tres pagamos 90 mil de cabina','yo me quedé la mitad de los días, cuánto pago'),/Usted pone ₡18\.000/);
 // Some of the nights: with no rounding on the way.
 assert.match(await fin('en','me, my sister and my cousin split a 300 dollar cabin','my cousin stayed 2 of the 4 nights'),/4 \+ 4 \+ 2 = 10[^]*pays \$60\. Each of the other 2 pays \$120/);
 assert.match(await fin('es','mi hermano, mi prima y yo alquilamos una cabina en 70 mil','mi prima se quedó 1 de las 3 noches'),/3 \+ 3 \+ 1 = 7[^]*pone ₡10\.000\. Cada uno de los otros 2 pone ₡30\.000/);
});
test('what somebody already gave is not another total',()=>{
 const t=repartoDesigual(['entre 3 alquilamos un carro en 84 mil','uno lo usó la mitad de los días así que paga la mitad','él ya me dio 5 mil, cuánto debe'],'es');
 assert.match(t.texto,/₡16\.800[^]*₡33\.600[^]*Falta restar los ₡5\.000/);
 assert.match(repartoDesigual(['4 of us are splitting a 96000 cleaning bill','ana only stayed half the time','ana already gave me 10000, what does she still owe'],'en').texto,/3\.5 shares[^]*The 10,000 already given is not taken off yet/);
});
test('what is not a split between them stays out',()=>{
 for(const [l,...t] of [['es','el pintor vino la mitad de los días, le pago los 80 mil?'],['en','three of them came to paint, 200 dollars','one stayed half the day'],['es','vino 2 de los 5 días que quedamos, eran 100 mil']])assert.equal(repartoDesigual(t,l),null,t.join(' / '));
 // Only two of them are named, and nobody said how many there are.
 assert.match(repartoDesigual(['we rented a cabin for 300 dollars','two of us stayed an extra night for 80 more'],'en')?.texto??'How many',/How many/);
});
