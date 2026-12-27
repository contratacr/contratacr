// Run: node --test scripts/asistente/respuesta.test.mjs
// Ayudas puras de /api/asistente (src/lib/asistente/respuesta.ts): presupuesto de texto, historial, contexto de apertura,
// chips y la respuesta guiada de /api/ai-assistant en la forma única. Sin red ni modelo.
import test from 'node:test';
import assert from 'node:assert/strict';

import {cargar} from './_carga.mjs';
const c=cargar(new URL('../../',import.meta.url));
const {limpiarHistorial,presupuestoDeTexto,contextoDeApertura,chipsParaPregunta,respuestaGuiadaAReplies}=await c('lib/asistente/respuesta.ts');

test('historial: solo user/assistant con texto, últimos 8, 400 caracteres cada uno',()=>{
 const raw=[...Array(12)].map((_,i)=>({role:i%2?'assistant':'user',content:'x'.repeat(500)+i}));
 raw.push({role:'system',content:'no'},{role:'user',content:'   '},{role:'user',content:42});
 const out=limpiarHistorial(raw);
 assert.ok(out.length<=8);
 assert.ok(out.every(t=>t.content.length<=400&&(t.role==='user'||t.role==='assistant')));
 assert.deepEqual(limpiarHistorial('nada'),[]);
});

test('presupuesto: 1200 caracteres de mensaje y 2400 de historial, quitando los más viejos',()=>{
 const {text,history}=presupuestoDeTexto('  hola   '+'a'.repeat(2000),Array.from({length:8},(_,i)=>({role:'user',content:String(i).repeat(400)})));
 assert.equal(text.length,1200);
 assert.ok(text.startsWith('hola a'));
 assert.equal(history.reduce((n,t)=>n+t.content.length,0)<=2400,true);
 assert.equal(history.at(-1).content[0],'7');
});

test('contexto: superficie conocida y solo rutas relativas',()=>{
 // The address decides: what the browser says about an open profile is not used.
 assert.deepEqual(contextoDeApertura({surface:'otro',path:'/profesionales/ana-mora-k3d9f2a1'}),{surface:'perfil',path:'/profesionales/ana-mora-k3d9f2a1',slug:'ana-mora-k3d9f2a1'});
 assert.deepEqual(contextoDeApertura({surface:'perfil',path:'/profesionales/electricidad',slug:'ana-mora-k3d9f2a1'}),{surface:'resultados',path:'/profesionales/electricidad',slug:null});
 assert.equal(contextoDeApertura({surface:'inicio',slug:'ana'}).slug,null);
 assert.equal(contextoDeApertura({surface:'perfil',slug:'../x'}).slug,null);
 assert.deepEqual(contextoDeApertura({surface:'hack',path:'https://malo.com'}),{surface:'otro',path:'/',slug:null});
 assert.equal(contextoDeApertura({path:'//malo.com'}).path,'/');
});

test('chips: provincias cuando pregunta la zona, servicios cuando pregunta el servicio',()=>{
 assert.equal(chipsParaPregunta('¿En qué zona de Costa Rica busca Electricidad?').length,7);
 assert.ok(chipsParaPregunta('¿Qué tipo de servicio necesita?').includes('Fontanería'));
 assert.deepEqual(chipsParaPregunta('¿Algo más?'),[]);
});

test('respuesta guiada: resultados quedan como answer con enlace; una pregunta sola trae chips',()=>{
 const [a]=respuestaGuiadaAReplies({answer:'Encontré 3 profesionales.',searchHref:'/buscar?q=x',ctaLabel:'Ver 3 profesionales',professionals:[{id:'1',name:'Ana'}],action:'search_professionals',serviceId:'electricidad'});
 assert.equal(a.kind,'answer');assert.equal(a.href,'/buscar?q=x');assert.equal(a.professionals.length,1);assert.equal(a.serviceId,'electricidad');
 const [q]=respuestaGuiadaAReplies({answer:'¿En qué zona de Costa Rica busca Electricidad?',searchHref:null,ctaLabel:null,professionals:[]});
 assert.equal(q.kind,'question');assert.equal(q.chips.length,7);
 const [sinCta]=respuestaGuiadaAReplies({answer:'Hola.',searchHref:'/x',ctaLabel:null});
 assert.equal(sinCta.href,null);
});
