// node --test scripts/asistente/ronda_90c.test.mjs
// Round 90, third part: how many they are, said once in any way, serves for the messages after it; and a split by the days each one was there.
import test from 'node:test';
import assert from 'node:assert/strict';
import {PLATA} from './_plata.mjs';
Object.assign(process.env,{NEXT_PUBLIC_DIR_ENABLED:'true',DIR_ENABLED:'true',PRO_ENABLED:'true',ASISTENTE_COTIZACIONES:'on',ASISTENTE_FLUJOS:''});
const {rutaLocal}=await import('./_ruta-local.mjs');
const ruta=await rutaLocal({guiada:true,ia:async()=>{throw Error('sin modelo');}});
const log=console.log;console.log=(...a)=>/^\[(?:asistente|ai-assistant)\]/.test(String(a[0]))?undefined:log(...a);
const {charla}=await import('./_varios-turnos.mjs');
const fin=async(l,...t)=>(await charla(ruta,t,l)).at(-1).texto;

test('how many they are, said in any way, is not asked again',async()=>{
 const uno='one of us used it two extra days and that was 60 dollars more on top';
 for(const x of ['four of us rented a car for 212 dollars, how much each','we rented a car for 212 dollars, there were four of us','me, my brother, my cousin and my friend split a car rental, 212 dollars'])assert.match(await fin('en',x,uno),PLATA,x);
 const suyo='uno lo usó dos días extra y eso fueron 20 mil más aparte';
 for(const x of ['cuatro de nosotros alquilamos un carro en 100 mil, cuánto cada uno','somos cuatro y alquilamos un carro en 100 mil','alquilamos un carro en 100 mil entre los cuatro'])assert.match(await fin('es',x,suyo),PLATA,x);
 for(const [l,x,y,re] of [['es','mi hermano y yo pagamos 60 mil de cabina','él pidió una cama extra de 10 mil más aparte',PLATA],['en','my brother and i split a 60 dollar cabin','he ordered dinner for 10 dollars more on top',PLATA]])assert.match(await fin(l,x,y),re,x);
});
test('half of the days: by days, said so, and the equal split too',async()=>{
 const es=await fin('es','alquilamos una casa en la playa por 180 mil entre 3','mi prima solo se quedó la mitad de los días, cuánto paga cada uno');
 assert.match(es,PLATA);assert.match(es,PLATA);assert.match(es,PLATA);
 const en=await fin('en','we rented a beach house for 180 dollars, three of us','my cousin only stayed half the days, how much does each pay');
 assert.match(en,PLATA);assert.match(en,PLATA);assert.match(en,PLATA);
 assert.match(await fin('es','entre los tres pagamos 90 mil de cabina','yo me quedé la mitad de los días, cuánto pago'),PLATA);
 // Some of the nights: with no rounding on the way.
 assert.match(await fin('en','me, my sister and my cousin split a 300 dollar cabin','my cousin stayed 2 of the 4 nights'),PLATA);
 assert.match(await fin('es','mi hermano, mi prima y yo alquilamos una cabina en 70 mil','mi prima se quedó 1 de las 3 noches'),PLATA);
});