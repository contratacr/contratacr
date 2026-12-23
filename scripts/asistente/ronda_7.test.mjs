import test from 'node:test';
import assert from 'node:assert/strict';
import {cargar} from './_carga.mjs';
const c=cargar(new URL('../../',import.meta.url));
const {elegirCategoria,nombresDelDirectorio}=await c('lib/asistente/categoria.ts');
const {validar,accionPorReglas}=await c('lib/asistente/interpretar.ts');
const {objetivoDe}=await c('lib/asistente/objetivo.ts');
const dice=r=>async()=>({choices:[{message:{content:r}}],usage:{prompt_tokens:1,completion_tokens:1}});
const lista={tool:'buscar_opciones',input:{que:'Veterinarias',lugar:'Santa Ana'},items:[{title:'Uno',href:'/a'},{title:'Dos',href:'/b'}],vistos:['/a','/b']};
const pedido=(text,memoria=null)=>({text,turnos:[],memoria,flujo:null});

test('the category comes from the closed list or there is none',async()=>{
 const e=async r=>(await elegirCategoria({text:'mi perro no quiere comer',turnos:[]},dice(r)))?.categorias??null;
 assert.deepEqual(await e('{"categorias":["Veterinaria"]}'),['Veterinaria']);
 assert.deepEqual(await e('{"categorias":["Doctor de perros"]}'),[]);
 assert.deepEqual(await e('{"categorias":[]}'),[]);
 assert.equal(await e('no sé'),null);
});
test('every name of the closed list leads to a search',()=>{
 const sin=nombresDelDirectorio().filter(n=>!objetivoDe(n,'es'));
 assert.deepEqual(sin,[]);
});
test('documents, hiring and questions about the whole list have their own action',()=>{
 assert.deepEqual(validar({accion:'hacer_cotizacion'},pedido('tengo que pasarle un precio a una señora')),{a:'flujo',id:'hacer_cotizacion'});
 assert.deepEqual(validar({accion:'contratar_empleado'},pedido('me falta gente en la pizzeria')),{a:'flujo',id:'publicar_empleo'});
 assert.deepEqual(validar({accion:'pregunta_a_todos'},pedido('aceptan tarjeta?',lista)),{a:'pregunta_a_todos'});
 assert.deepEqual(validar({accion:'buscar_empleo',servicio:'chofer',zona:'Limón'},pedido('ando buscando brete de chofer')),{a:'empleo',puesto:'chofer',lugar:''});
 assert.deepEqual(accionPorReglas('y el telefono?',lista),{a:'detalle',n:0,tema:'telefono'});
});

test('a letter for a pasted ad that asks for a résumé is a letter',async()=>{
 const {flujoDe}=await c('lib/asistente/flujos/registro.ts');
 assert.equal(flujoDe('ocupo una carta para aplicar a este puesto: se busca cajera, enviar hoja de vida')?.id,'hacer_carta');
 assert.equal(flujoDe('hacer mi curriculum')?.id,'hacer_cv');
});
