// node --test scripts/asistente/ronda_49.test.mjs
// Round 49: the model may see a danger that no rule knows (a closed value, the text is of the code), and what is theirs is never somebody to hire.
import test from 'node:test';
import assert from 'node:assert/strict';
process.env.NEXT_PUBLIC_DIR_ENABLED='true';process.env.DIR_ENABLED='true';process.env.PRO_ENABLED='true';process.env.ASISTENTE_FLUJOS='';
/** What the model says in each reading: the tool call and the category. */
let dice={};
const ia=async(_m,inputs)=>{
 if(!dice)throw new Error('no model');
 const herramienta=inputs.tools?.[0]?.function;
 if(herramienta){if(dice.interpretar===null)throw new Error('late');return {choices:[{message:{tool_calls:[{function:{name:herramienta.name,arguments:JSON.stringify({accion:'buscar',servicio:'',zona:'',peligro:'no',...dice.interpretar})}}]}}]};}
 if(dice.categoria===null)throw new Error('late');
 return {choices:[{message:{content:JSON.stringify({trabajo:'x',categorias:[],segura:true,peligro:'no',...dice.categoria})}}]};
};
const {rutaLocal}=await import('./_ruta-local.mjs'),ruta=await rutaLocal({ia});
const log=console.log;console.log=(...a)=>/^\[(?:asistente|ai-assistant)\]/.test(String(a[0]))?undefined:log(...a);console.warn=console.error=()=>{};
const {charla}=await import('./_varios-turnos.mjs'),src=new URL('../../src/lib/asistente/',import.meta.url).href;
const {peligroDe,peligroValido,PELIGROS,PIDE_PELIGRO,enPeligro}=await import(src+'peligro.ts'),{avisoDeSeguridad}=await import(src+'limites.ts'),{leerEstado,yaLoHizo}=await import(src+'ya-lo-hizo.ts'),{nombraEso}=await import(src+'evidencia.ts'),{lo}=await import(src+'temas.ts'),{mensajesPara}=await import(src+'interpretar.ts'),{lugarPorPreguntar}=await import(src+'completar.ts');
const Q={sesion:false,profesional:false},texto=k=>lo(k,'es',Q).text,turnos=async(t,l='es')=>(await charla(ruta,t,l)).map(x=>x.texto);
const hizo=(t,antes=[],dichos=[])=>yaLoHizo(t,{dichos,antes,lista:false,texto});

test('the value is one of the list or nothing, and it is asked in the same reading',()=>{
 for(const k of PELIGROS)assert.equal(peligroValido(k),k);
 for(const x of ['no','Gas','fuego','',null,undefined,7,['gas'],{a:1}])assert.equal(peligroValido(x),null);
 assert.ok(PIDE_PELIGRO.length<700);assert.ok(PELIGROS.every(k=>new RegExp(`\\b${k}\\b`).test(PIDE_PELIGRO)));
 assert.ok(JSON.stringify(mensajesPara({text:'x',turnos:[],memoria:null})).includes('peligro'));
});
test('a danger that only the model read: the text of the code, and then who fixes it',async()=>{
 dice={categoria:{categorias:['Fumigación'],peligro:'otro'}};
 let r=await turnos(['hay un panal africano y ya picaron a mi vecino']);
 assert.ok(r[0].startsWith(avisoDeSeguridad('otro','es')));assert.match(r[0],/Fumigación en todo Costa Rica/);
 dice={categoria:{categorias:['Gypsum y drywall'],peligro:'estructura'}};
 r=await turnos(['despues del sacudon la pared del cuarto se abrio de arriba abajo','podemos dormir ahi','quien la revisa en parrita']);
 assert.ok(r[0].startsWith(avisoDeSeguridad('estructura','es')));assert.match(r[0],/Construcción/);assert.match(r[1],/^No lo use ni pase por ahí/);assert.match(r[2],/^Construcción en Parrita/);assert.doesNotMatch(r[2],/Antes que nada/);
 dice={categoria:{categorias:['Instalación de redes de GLP'],peligro:'gas'}};
 r=await turnos(['desde anoche apesta la cocina a huevo podrido','en santa ana','cierro la llave primero?']);assert.match(r[0],/^Antes que nada: salgan todos/);assert.match(r[2],/^Primero salgan todos/);
 dice={categoria:{categorias:['Reparación de electrodomésticos'],peligro:'electrico'}};
 r=await turnos(['toque la refri y me dejo temblando el brazo','y los otros enchufes los uso?']);assert.match(r[0],/^Antes que nada: no lo toque/);assert.match(r[1],/^Deje ese sin usar/);
 dice={categoria:{categorias:['Fontanería'],peligro:'inundacion'}};
 r=await turnos(['la quebrada ya paso el muro y viene pal cuarto','los animales estan abajo']);
 assert.equal(r[0].split(' | ')[0],avisoDeSeguridad('inundacion','es'));assert.match(r[1],/^No entre al agua por ellos/);
});
test('without a valid value, or without the model, the way of before',async()=>{
 const t='el techo tiene un hueco y se mojan las camas';
 dice={categoria:{categorias:['Techos y cubiertas'],peligro:'no'}};const bien=await turnos([t]);assert.match(bien[0],/^Techos y cubiertas/);
 for(const peligro of ['fuego',true,null,['gas'],'Llame al 9-1-1']){dice={categoria:{categorias:['Techos y cubiertas'],peligro}};assert.deepEqual(await turnos([t]),bien,String(peligro));}
 // The reader of categories decides in the first message; the other one counts only when that one did not answer.
 dice={interpretar:{servicio:'Techos y cubiertas',peligro:'estructura'},categoria:{categorias:['Techos y cubiertas']}};assert.deepEqual(await turnos([t]),bien);
 dice=null;for(const x of await turnos(['ocupo un pintor en Heredia','me esta matando la humedad']))assert.doesNotMatch(x,/9-1-1/);
});
test('earthquake and flood by rules, and what is not one',()=>{
 for(const [k,...l] of [['sismo','con el temblor se avrio una grieta enorme en la pared','the earthquake left our roof crooked'],['inundacion','el rio se nos metio a la casa','the river is rising and it is in our yard']])for(const t of l)assert.equal(peligroDe(t),k,t);
 for(const t of ['despues del temblor quiero asegurar la casa','cuando llueve se me mete el agua al cuarto','una casa cerca del rio','se inundo el baño porque se quebro un tubo','la pared tiene una grieta vieja','river rafting tour','ocupo reparar el repello que se cayo con el temblor'])assert.equal(peligroDe(t),null,t);
});
test('what is asked inside a danger',()=>{
 const x=(t,antes,l='es')=>enPeligro(t,{antes,dichos:[],lista:null,certera:()=>false,l,deAntes:s=>/chispas|gas\b/.test(s)?/gas\b/.test(s)?'gas':'electrico':null});
 assert.match(x('the dogs are out there',['a power line came down on our fence'],'en').texto,/^Do not go to get them or move closer/);
 assert.match(x('voy a sacarlos',['hay un cable de luz tirado en la acera']).texto,/^No: usted también/);
 assert.match(x('se puede seguir usando los otros',['el tomacorriente echo chispas']).texto,/^Deje ese sin usar/);
 assert.match(x('cierro la llave primero?',['huele a gas en la cocina']).texto,/^Primero salgan todos/);
 assert.match(x('should i shut the valve',['my kitchen smells like gas'],'en').texto,/^Everyone gets out first/);
 assert.match(avisoDeSeguridad('gas','es'),/^Antes que nada: salgan todos[\s\S]*Cierre la llave del gas solo si/);
 const g=x('need someone to install it properly',['generator running in the garage and now my wife feels dizzy',"we're in puerto viejo"],'en');assert.equal(g.que,'reparación de plantas eléctricas');assert.ok(!g.texto);
 assert.equal(x('who fixes the fence after',['a power line came down on our fence']),null);
});
test('the place that was already made clear stays',()=>{
 const t='un electricista en san rafael',r=dicho=>lugarPorPreguntar(t,'es',undefined,undefined,dicho);
 assert.match(r(['un fontanero en san rafael','No encontré plomería en San Rafael, Escazú.']).texto,/San Rafael, Escazú/);assert.ok(r([]).sitios.length>2);
});
test('the model names the other "Puerto Viejo": the one of the chat stays',async()=>{
 dice={interpretar:{servicio:'Jardinería',zona:'Puerto Viejo'},categoria:{categorias:['Jardinería']}};
 const r=await turnos(['necesito que alguien me chapee el lote que tengo por alla','es en puerto viejo','ocupo que dejen todo bien cortadito y se lleven la basura']);
 assert.doesNotMatch(r.join(' '),/Sarapiqu/);
});
test('with their account or their page open, technology only when it is asked for',()=>{
 for(const [t,antes] of [['it shows heredia and were in atenas',['my business page is up but the location is wrong']],['y si ya no tengo ese correo',['creo que entre a mi cuenta con google']],['ya lo guarde dos veses',['cambie el numero de mi negocio']]])
  for(const que of ['Servicios de TI','Soporte técnico'])assert.equal(nombraEso(que,t,antes,'es'),false,t);
 assert.equal(nombraEso('Desarrollo web','ya tengo cuenta pero ocupo alguien que me haga una pagina web',[],'es'),true);
 assert.equal(nombraEso('Desarrollo web','en cartago',['ya tengo cuenta pero ocupo alguien que me haga una pagina web'],'es'),true);
 assert.equal(nombraEso('Reparación de computadoras','la compu de mi negocio no prende',[],'es'),true);
 assert.equal(nombraEso('Correos','le di a recuperar y el correo nunca aparece',[],'es'),false);
});
test('what they did has its own answer',()=>{
 for(const [t,antes,clave] of [
  ['cambie el numero de mi negocio pero sigue saliendo el viejo',[],'negocio_viejo'],['how long does it take',['i updated my phone number on my business and it still shows the old one'],'negocio_cambio'],
  ['my shop page shows cartago and were in turrialba',[],'negocio_ubicacion'],['esta en naranjo',['ya registre mi taller'],'negocio_lugar'],['se pierden las reseñas si lo pasamos',['mi mama tiene una soda y se la registre yo'],'negocio_traspaso'],
  ['donde lo cambio',['ya subi mi curiculum pero puse mal el telefono'],'cv_corregir'],['can i see if he read it',['sent a message to a plumber and no reply'],'mensaje_visto'],['como se si la vieron',['mande la solisitud a un puesto de bodega'],'postulacion_vista'],
  ['puedo mandar otra a la misma empresa',['mande la solisitud a un puesto de bodega'],'postulacion_otra'],['un cliente me puso una estrella y ni lo conosco',[],'resena_en_mi_perfil'],['y contestarle si se puede?',['un cliente me puso una estrella'],'resena_publica'],
  ['do i need a second account',['i want to list my surf school'],'cuenta_misma'],['how much is a service visit',[],'precio_visita'],['cuanto cobran la visita',[],'precio_visita'],['cuantas puedo subir',['subi fotos de mis trabajos'],'foto_cuantas'],
  ['how do i close it',['i posted a job for a cook'],'empleo_quitar'],['como hago para salir de primero',[],'salir_primero'],['ya le puse el correcto y sigue igual',['mi local sale en otro canton'],'negocio_viejo'],
 ])assert.equal(hizo(t,antes),clave,t);
 for(const t of ['ocupo un pintor','how much is a podiatrist visit?','publique una solicitud de pintura','quiero registrar mi taller','la soda de la esquina abre a las 6'])assert.equal(hizo(t),null,t);
 assert.equal(leerEstado('my clients shows and it is fine'),null);
});
test('the new answers: short, with "usted", straight quotes',()=>{
 for(const k of ['negocio_viejo','negocio_ubicacion','negocio_lugar','negocio_traspaso','cv_corregir','mensaje_visto','mensaje_sin_respuesta','postulacion_otra','foto_cuantas','foto_quitar','precio_visita'])for(const l of ['es','en']){const x=lo(k,l,Q).text;assert.ok(x.length<330,`${k} ${x.length}`);assert.doesNotMatch(x,/[«»“”]|\b(?:tú|debes|puedes|tienes)\b/);}
});
test('only the visit: the guide of that trade when it has it, and nothing of the installation',async()=>{
 dice=null;
 let r=await turnos(['ocupo un podólogo en Heredia','cuanto cobran la consulta']);assert.match(r[1],/Consulta[^\n]*podol/i);
 r=await turnos(['ocupo un plomero en Heredia','cuanto sale la visita']);assert.match(r[1],/^No tengo un precio publicado solo de la visita/);
 /* The electrician has none since round 87; the appliance technician does. */assert.doesNotMatch((await turnos(['cuánto cobra un podólogo por la visita']))[0],/^No tengo un precio publicado solo de la visita/);
});
