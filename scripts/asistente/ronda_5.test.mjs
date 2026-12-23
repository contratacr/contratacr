// Run: node --test scripts/asistente/ronda_5.test.mjs
// What failed in round 5. Invented people and data.
import test from 'node:test';
import assert from 'node:assert/strict';
import {cargar} from './_carga.mjs';
const c=cargar(new URL('../../',import.meta.url));
const {decidir}=await c('lib/asistente/decidir.ts'),{getFlujo}=await c('lib/asistente/flujos/registro.ts'),{iniciar,turno}=await c('lib/asistente/flujos/motor.ts'),{objetivoDe}=await c('lib/asistente/objetivo.ts');
const d=(t,pagina='es')=>decidir(t,{pagina,user:null,anteriores:[],anterior:null});
test('a break-in is an emergency; the trades around it are not',()=>{
 for(const [t,l] of [['se me metieron a robar ahorita','es'],['se metieron a mi casa','es'],['someone is breaking into my house','en']])assert.equal(d(t,l).tema,'emergencia',t);
 for(const t of ['alarmas para que no se metan a robar','se me metió el agua a la casa'])assert.notEqual(d(t).tema,'emergencia',t);
});
test('the language of the site, and the app',()=>{
 assert.equal(d('cómo pongo la página en inglés').tema,'idioma');assert.equal(d('change the language','en').tema,'idioma');
 for(const t of ['clases de inglés en Heredia','traducir mi página web al inglés','hacer mi currículum en inglés'])assert.notEqual(d(t).tema,'idioma',t);
 assert.equal(d('tienen aplicación para iphone').via,'guiada');
});
test('a service the professional now offers, and shoes to repair',()=>{
 assert.equal(d('ahora también hago pintura, agréguelo').flujo,'agregar_servicio');
 assert.equal(objetivoDe('alguien que repare zapatos','es')?.servicio,'zapateria');
});
test('a line of the quote is removed while something else is asked',async()=>{
 const f=getFlujo('hacer_cotizacion'),ctx={locale:'es',user:null,today:{date:'2026-12-23',weekday:'miércoles'}};
 const r=await iniciar(f,'hacer cotización para Marta: 2 puertas a 80 mil cada una y 20 mil de transporte',ctx);assert.equal(r.flujo.estado.datos.lineas.length,2);
 const s=(await turno(f,r.flujo.estado,'quite el transporte',ctx)).result;assert.deepEqual(s.flujo.estado.datos.lineas.map(l=>l.descripcion),['Puertas']);
});
