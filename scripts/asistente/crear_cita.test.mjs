// Run: node --test scripts/asistente/crear_cita.test.mjs
// Fechas y horas en español de Costa Rica (crear_cita, crear_tarea). Hoy = miércoles 2026-12-16.
import './_json.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

// '@/…' → src/…; imports relativos sin extensión (los de src/lib/pro) → .ts. Puro: sin red ni base de datos.
const src=new URL('../../src/',import.meta.url).href;
registerHooks({resolve(spec,ctx,next){
 let url=null;
 if(spec.startsWith('@/'))url=src+spec.slice(2);
 else if(spec.startsWith('.')&&ctx.parentURL?.startsWith(src))url=new URL(spec,ctx.parentURL).href;
 if(!url)return next(spec,ctx);
 if(!/\.[a-z]+$/i.test(url))for(const ext of ['.ts','.tsx'])if(existsSync(fileURLToPath(url+ext)))return next(url+ext,ctx);
 return next(url,ctx);
}});
const c=await import(src+'lib/asistente/tools/negocio/_comun.ts');
const today='2026-12-16';

test('fechas: hoy, mañana, pasado mañana y días de la semana (el próximo, nunca hoy)',()=>{
 const cases={'hoy':'2026-12-16','mañana':'2026-12-17','manana':'2026-12-17','mañana a las 3':'2026-12-17','pasado mañana':'2026-12-18','el lunes':'2026-12-21','lunes':'2026-12-21',
  'el miércoles':'2026-12-23','el jueves':'2026-12-17','el sábado en la tarde':'2026-12-19','el otro lunes':'2026-12-28','el lunes de la otra semana':'2026-12-28',
  'mañana en la mañana':'2026-12-17','viernes a las 8 de la mañana':'2026-12-18'};
 for(const [text,date] of Object.entries(cases))assert.equal(c.parseFecha(text,today),date,text);
});
test('fechas: días del mes, plazos y AAAA-MM-DD del calendario',()=>{
 const cases={'el 5 de enero':'2027-01-05','5 de enero de 2027':'2027-01-05','el 20 de diciembre':'2026-12-20','5/1':'2027-01-05','el 20':'2026-12-20','el 10':'2027-01-10',
  'en 3 días':'2026-12-19','dentro de ocho días':'2026-12-23','en una semana':'2026-12-23','2026-12-20':'2026-12-20'};
 for(const [text,date] of Object.entries(cases))assert.equal(c.parseFecha(text,today),date,text);
 for(const text of ['','a las 3','2030-01-01','2026-02-30','cuando pueda'])assert.equal(c.parseFecha(text,today),null,text);
});
test('horas: «a las 3» es de la tarde; mañana/tarde/noche, «y media», mediodía y 24 h',()=>{
 const cases={'a las 3':'15:00','mañana a las 3':'15:00','a la una':'13:00','a las 8':'08:00','a las 8 de la mañana':'08:00','8 de la mañana':'08:00','7 de la noche':'19:00',
  '3 y media':'15:30','4 y cuarto':'16:15','a las 10 y media':'10:30','mediodía':'12:00','a las 12':'12:00','3 pm':'15:00','9am':'09:00','15:30':'15:30','14:00':'14:00','las dos de la tarde':'14:00'};
 for(const [text,hm] of Object.entries(cases))assert.equal(c.parseHora(text),hm,text);
 for(const text of ['','el lunes','pronto'])assert.equal(c.parseHora(text),null,text);
});
test('la cita se guarda en hora de Costa Rica (-06:00) y dura una hora; textos para la tarjeta',()=>{
 assert.deepEqual(c.rangoCita('2026-12-17','15:00'),{start:'2026-12-17T15:00:00-06:00',end:'2026-12-17T16:00:00-06:00'});
 assert.deepEqual(c.rangoCita('2026-12-17','23:30'),{start:'2026-12-17T23:30:00-06:00',end:'2026-12-18T00:30:00-06:00'});
 assert.equal(c.fechaLarga('2026-12-23'),'miércoles 23 de diciembre de 2026');
 assert.equal(c.horaLarga('15:00'),'3:00 p. m.');assert.equal(c.horaLarga('08:30'),'8:30 a. m.');assert.equal(c.horaLarga('12:00'),'12:00 p. m.');
});
