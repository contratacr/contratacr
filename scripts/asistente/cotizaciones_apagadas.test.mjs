import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
process.env.ASISTENTE_COTIZACIONES='';
const ruta=await (await import('./_ruta-local.mjs')).rutaLocal();
const base={locale:'es',platform:'web',context:{surface:'asistente',contexto:'publico',path:'/asistente'},history:[]};
const dice=async x=>(await ruta.pedir({action:'propose',...base,...x})).json();
const es=JSON.parse(readFileSync(new URL('../../messages/es.json',import.meta.url),'utf8')).asistenteApi.cotizacionesEnHerramienta;

test('without the switch, a quote is sent to its tool from every entry',async()=>{
 for(const text of ['Hacer una cotización','hágame una proforma para doña Ana, pintar 40 mil']){const r=(await dice({text})).replies;assert.equal(r.length,1);assert.equal(r[0].text,es);assert.equal(r[0].href,'/cotizar');assert.ok(!r[0].flujo);}
 const en=(await dice({text:'Make a quote',locale:'en'})).replies[0];assert.equal(en.href,'/en/cotizar');
 const abierta=await dice({text:'son 4',flujo:{id:'hacer_cotizacion',datos:{},campo:'lineas',omitidos:[]}});
 assert.equal(abierta.replies[0].text,es);assert.equal(abierta.finDeFlujo,true);
 const cv=(await dice({text:'Hacer mi currículum'})).replies[0];assert.equal(cv.flujo.estado.id,'hacer_cv');
});
test('a customer asking for quotes still posts a request',async()=>{
 const r=(await dice({text:'quiero cotizaciones para pintar mi casa en Heredia'})).replies[0];assert.notEqual(r.text,es);
});
