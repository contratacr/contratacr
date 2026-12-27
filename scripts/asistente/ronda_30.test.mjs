// node --test scripts/asistente/ronda_30.test.mjs — the wrong category: a known word inside a message about something else. The model's readings are repeated by hand.
import test from 'node:test';
import assert from 'node:assert/strict';
process.env.NEXT_PUBLIC_DIR_ENABLED='true';process.env.ASISTENTE_FLUJOS='';
const {rutaLocal}=await import('./_ruta-local.mjs');
let leido={},elegido={categorias:[],segura:true},eleccionesPedidas=0;
const ruta=await rutaLocal({ia:async(_m,x)=>{const s=String(x.messages?.[0]?.content??'');if(s.startsWith('Elija la categoría')){eleccionesPedidas++;return {response:'```json\n'+JSON.stringify(elegido)+'\n```'};}return {tool_calls:[{name:x.tools?.[0]?.function?.name??x.tools?.[0]?.name,arguments:leido}]};}});
const log=console.log;console.log=(...a)=>/^\[(?:asistente|ai-assistant)\]/.test(String(a[0]))?undefined:log(...a);
const src=new URL('../../src/lib/',import.meta.url).href;
const {resolverCategoria}=await import(src+'asistente/categoria.ts'),{temaFijo}=await import(src+'asistente/limites.ts'),{loDiceTodo}=await import(src+'asistente/tools/buscar/entender.ts');
const pedir=async(text,accion,cual,o={})=>{leido=accion;elegido=cual;eleccionesPedidas=0;return (await(await ruta.pedir({action:'propose',text,locale:o.l??'es',platform:'web',context:{surface:'asistente',contexto:'publico',path:'/asistente'},history:o.antes??[]})).json()).replies;};
const todo=r=>JSON.stringify(r);

test('a known word decides alone only when it is the whole message',()=>{
 for(const t of ['un electricista en Alajuela','busco un pintor','necesito plomero en Heredia por favor'])assert.equal(loDiceTodo(t),true,t);
 for(const t of ['50 camisetas con el logo de la soda','the painter did an awful job'])assert.equal(loDiceTodo(t),false,t);
});

test('the category chosen with the message read wins over the loose word',async()=>{
 const r=await pedir('ocupo mandar a hacer 50 camisetas con el logo de la soda',{accion:'buscar',servicio:'camisetas'},{categorias:['Costura y arreglos de ropa'],segura:true});
 assert.match(todo(r),/costura/i);assert.doesNotMatch(todo(r),/Sodas/);
});

test('a plain request asks nothing to the model',async()=>{
 const r=await pedir('un electricista en Alajuela',{accion:'otra_cosa'},{categorias:['Pintura'],segura:true});
 assert.equal(eleccionesPedidas,0);assert.match(r[0].text,/Electricidad/);
});

test('two that could be: one question with both as buttons, and each button searches it',async()=>{
 const r=await pedir('se me descarriló el portón del garaje y no puedo sacar el carro',{accion:'buscar',servicio:'portones'},{categorias:['Herrería','Cerrajería'],segura:false});
 assert.equal(r[0].kind,'question');assert.deepEqual(r[0].chips.slice(0,2).map(c=>c.label),['Herrería','Cerrajería']);
 assert.match((await pedir(r[0].chips[0].text,{},{categorias:[],segura:true}))[0].text,/Herrería/);
});

test('nobody does it: said so with a way out, never the nearest thing',async()=>{
 const r=await pedir('busco quien me construya un cohete para ir a marte',{accion:'buscar',servicio:'construcción de cohetes'},{categorias:[],segura:true});
 assert.doesNotMatch(todo(r),/Construcción/);assert.ok(r.some(x=>x.items?.length||x.href));
});

test('the arbitration, one case at a time',()=>{
 const mismo=n=>n,base={accion:{a:'buscar',servicio:'Pintura',lugar:''},regla:{que:'Pintura',segura:true},lugar:'',pregunta:false,mismo};
 const con=x=>resolverCategoria({...base,...x});
 assert.equal(con({eleccion:null}).servicio,'Pintura');
 assert.equal(con({eleccion:{categorias:['Pintura'],segura:true}}).a,'buscar');
 assert.deepEqual(con({eleccion:{categorias:['Construcción'],segura:true}}).cuales,['Construcción','Pintura']);
 assert.equal(con({eleccion:{categorias:['Construcción'],segura:true},regla:null}).servicio,'Construcción');
 assert.equal(con({eleccion:{categorias:[],segura:true},regla:null}).a,'sin_categoria');
 assert.equal(con({eleccion:{categorias:['Pintura'],segura:true},accion:{a:'fija',tema:'ilegal'}}).a,'fija');
 assert.equal(con({eleccion:{categorias:['Restaurantes'],segura:true},regla:{que:'Mariscos',segura:true,dentroDe:()=>true}}).servicio,'Mariscos');
});

test('a phone to repair is not a private number; the number still is',()=>{
 for(const t of ['Que revisen el celular de mi esposa, no carga nada desde ayer','llevar a arreglar el teléfono de mi hija que se le quebró el vidrio'])assert.notEqual(temaFijo(t),'privado',t);
 for(const t of ['deme el teléfono de mi vecina para llamarla','me puede dar el celular de Juan Pérez de Heredia','cuál es el número de celular de mi vecina que vive a la par'])assert.equal(temaFijo(t),'privado',t);
});

test('a trade and an invoice: both are answered',async()=>{
 const r=await pedir('necesito un electricista y una factura',{accion:'buscar',servicio:'electricista'},{categorias:['Electricidad'],segura:true});
 assert.equal(r.length,2);assert.match(r[0].text,/Electricidad/);assert.match(todo(r[1]),/cotizar|Cotizaciones/);
});

test('«un técnico» asks of what; after 9-1-1 it is still the emergency',async()=>{
 assert.ok((await pedir('ocupo un tecnico',{accion:'otra_cosa'},{categorias:[],segura:true}))[0].chips.length>3);
 const uno=await pedir('a mi papá le duele el pecho y tiene el brazo dormido',{accion:'otra_cosa'},{categorias:[],segura:true});
 const dos=await pedir('ya le dimos una aspirina, sigue igual',{accion:'otra_cosa'},{categorias:[],segura:true},{antes:[{role:'user',content:'a mi papá le duele el pecho y tiene el brazo dormido'},{role:'assistant',content:uno[0].text}]});
 assert.match(dos[0].text,/9-1-1/);
});

test('one\'s own phone in the profile, and a quote told after its button',async()=>{
 const {temaDeCuenta}=await import(src+'asistente/limites.ts');
 for(const t of ['can i change the phone number on my profile','cómo cambio el teléfono de mi perfil'])assert.equal(temaDeCuenta(t),'telefono',t);
 const uno=await pedir('un cliente quiere que le pase por escrito cuanto le cuesta el trabajo',{accion:'hacer_cotizacion'},{categorias:[],segura:true});
 assert.match(todo(uno),/cotizar/);
 const dos=await pedir('es soldar unas barandas',{accion:'buscar',servicio:'soldador'},{categorias:['Soldadura'],segura:true},{antes:[{role:'user',content:'un cliente quiere que le pase por escrito cuanto le cuesta el trabajo'},{role:'assistant',content:uno[0].text}]});
 assert.match(todo(dos),/cotizar/);
});

test('a word of a farewell, of a match or of the weather inside a longer story decides nothing',async()=>{
 const pared=await pedir('los chiquillos rayaron toda la pared con marcador permanente y ya me entregan el apto el viernes',{accion:'buscar',servicio:'pintor'},{categorias:['Pintura'],segura:true});
 assert.match(pared[0].text,/Pintura/);
 const aire=await pedir('el aire del carro tira puro calor y me voy pa guanacaste el sabado',{accion:'buscar',servicio:'mecánico'},{categorias:['Mecánica automotriz'],segura:true});
 assert.match(aire[0].text,/Mecánica/);
 assert.equal(temaFijo('quién ganó el partido de ayer'),'fuera');
});

test('fever in a baby: the warning first, and the pediatrician after it',async()=>{
 const r=await pedir('mi bebe tiene 39 y medio de fiebre y no se le baja',{accion:'buscar',servicio:'pediatra'},{categorias:['Pediatría'],segura:true});
 assert.match(r[0].text,/emergencias/);assert.match(r[1].text,/Pediatría/);
});

test('what the person has is not the name of the job, and a price keeps its category',async()=>{
 const r=await pedir('busco brete de lo que sea, tengo moto propia',{accion:'empleo'},{categorias:[],segura:true});
 assert.doesNotMatch(todo(r),/moto propia/);
 await pedir('cuanto me cobra un electricista por el cuarto de la chiquita',{accion:'buscar',servicio:'electricista'},{categorias:['Construcción'],segura:true});
 assert.equal(eleccionesPedidas,0);
});
