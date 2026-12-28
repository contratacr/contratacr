// node --test scripts/asistente/ronda_50.test.mjs
// Round 50: with somebody already hurt, 9-1-1 goes first and alone; what was breathed is not what was swallowed; a way of speaking is no emergency;
// a price is of the job they told; and what is theirs on the site is answered inside what the chat is about.
import test from 'node:test';
import assert from 'node:assert/strict';
process.env.NEXT_PUBLIC_DIR_ENABLED='true';process.env.DIR_ENABLED='true';process.env.PRO_ENABLED='true';process.env.ASISTENTE_FLUJOS='';
/** What the model says in each reading. */
let dice=null;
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
const {peligroDe,yaHerido,afinar,avisoGrave,PELIGROS,PIDE_PELIGRO,peligroDicho,graveDicho}=await import(src+'peligro.ts'),{temaFijo}=await import(src+'limites.ts'),{saludUrgente}=await import(src+'urgencia.ts'),{esDeOtroCaso}=await import(src+'tools/general/ver_precios.ts'),{lo}=await import(src+'temas.ts');
const Q={sesion:false,profesional:false},texto=(k,l='es')=>lo(k,l,Q).text,turnos=async(t,l='es')=>(await charla(ruta,t,l)).map(x=>x.texto);
const LISTA=/→\/(?:en\/)?profesionales\//;

test('somebody is already hurt: 9-1-1 first, with no «if», and no list under it',async()=>{
 dice=null;
 let r=await turnos(['a mi papá le pegó la corriente la refri y está en el suelo, no reacciona','en Guápiles','¿lo jalo?','¿qué hago?']);
 assert.ok(r[0].startsWith('Llame ya al 9-1-1.'),r[0]);assert.ok(!LISTA.test(r[0])&&!/solicitud/.test(r[0]),r[0]);assert.match(r[0],/No toque a la persona/);
 // A zone alone lists nobody while it is open.
 assert.ok(r[1].startsWith('Si todavía no ha llamado al 9-1-1')&&!LISTA.test(r[1]),r[1]);
 assert.ok(!LISTA.test(r[2])&&/9-1-1/.test(r[2]),r[2]);assert.ok(/9-1-1/.test(r[3])&&!LISTA.test(r[3]),r[3]);
 // The same shock with nobody hurt keeps its list.
 r=await turnos(['la refri me pega corriente cuando la toco']);assert.ok(r[0].startsWith('Antes que nada')&&LISTA.test(r[0]),r[0]);
 // Until they ask for somebody.
 r=await turnos(['mi hermano se electrocutó con la sierra de mesa y está inconsciente','quién arregla la instalación eléctrica en Nicoya']);assert.ok(/9-1-1/.test(r[0])&&!LISTA.test(r[0]),r[0]);
 for(const [t,si] of [['mi esposo quedó debajo de la tapia y se queja',true],['my son is on the floor and not responding',true],['he got zapped and is still up there',true],['la refri me dio un corrientazo',false],['el plomero no llegó',false],['mi perro no reacciona',false],['i got a shock from the toaster',false]])assert.equal(yaHerido(t),si,t);
});
test('the line of the street: stay away, never «cut the power»; and nobody goes into a tank',async()=>{
 dice=null;
 let r=await turnos(['my husband was cleaning the gutter with a metal pole and got zapped by the street wires, he is still up there','in Orotina','should i climb up'],'en');
 assert.ok(r[0].startsWith('Call 9-1-1 now.')&&/10 meters/.test(r[0])&&!/cut the power/.test(r[0])&&!LISTA.test(r[0]),r[0]);
 assert.ok(!LISTA.test(r[1])&&/9-1-1/.test(r[1]),r[1]);assert.ok(r[2].startsWith('No: you would be in danger too'),r[2]);
 r=await turnos(['mi hermana se metió al tanque del agua a limpiarlo y no contesta','en Pococí','¿me meto a sacarla?']);
 assert.ok(r[0].startsWith('Llame ya al 9-1-1. No entre'),r[0]);assert.ok(!LISTA.test(r[1])&&/No entre/.test(r[1]),r[1]);assert.ok(r[2].startsWith('No: usted también'),r[2]);
 assert.equal(peligroDe('quién limpia tanques de agua en Pococí'),null);assert.equal(peligroDe('need someone to dig a well'),null);
 assert.equal(afinar('electrico','lo agarró el tendido de la calle'),'cable');assert.equal(afinar('otro','se cayó al pozo y no responde'),'espacio');assert.equal(afinar('electrico','la ducha da toques'),'electrico');
});
test('what the model reads, with somebody hurt: the same first sentence and no list',async()=>{
 dice={categoria:{categorias:['Construcción'],peligro:'otro'}};
 const r=await turnos(['a mi compañero le cayó encima la carga del montacargas y quedó prensado','en Alajuela']);
 assert.ok(r[0].startsWith('Llame ya al 9-1-1.')&&!LISTA.test(r[0]),r[0]);assert.ok(!LISTA.test(r[1])&&/9-1-1/.test(r[1]),r[1]);
 dice=null;
 for(const k of PELIGROS)for(const l of ['es','en']){const x=avisoGrave(k,l);assert.ok(x.length<260,x);if(k!=='violencia'){assert.equal(peligroDicho([x])!==null,true,x);assert.equal(graveDicho([x]),k!=='intoxicacion',x);}}
 assert.ok(PELIGROS.every(k=>new RegExp(`\\b${k}\\b`).test(PIDE_PELIGRO)));
});
test('breathed in is not swallowed: fresh air and 9-1-1, never the text of vomiting',async()=>{
 dice=null;
 let r=await turnos(['mezclé cloro con desatorador en el baño y no paro de toser','en Liberia','¿puedo volver por el teléfono?','¿y los chiquillos que están adentro?']);
 for(const x of r.slice(0,3)){assert.ok(/aire fresco/.test(x)&&/9-1-1/.test(x),x);assert.ok(!/vómito|envase/.test(x)&&!LISTA.test(x),x);}
 assert.ok(/aire fresco/.test(r[3])&&!/vómito/.test(r[3]),r[3]);
 assert.equal(peligroDe('mi hijo se tomó el cloro'),'intoxicacion');assert.equal(peligroDe('respiré los vapores del ácido de la piscina y me arde el pecho'),'inhalado');
 assert.equal(afinar('intoxicacion','i mixed two cleaners and cannot stop coughing'),'inhalado');assert.equal(afinar('intoxicacion','se tragó una pila'),'intoxicacion');
 for(const t of ['quiero mezclar colores de pintura para la sala','ocupo mezclar cemento, quién alquila batidora','huele feo el baño, ocupo quien destape la tubería','quiero respirar aire puro, tours a la montaña'])assert.equal(peligroDe(t),null,t);
});
test('people near a danger are taken away from it; calling from far is for animals',async()=>{
 dice=null;
 let r=await turnos(['hay un cable de luz caído en la calle','hay unos niños jugando cerca','¿y ahora?']);
 assert.ok(r[1].startsWith('Sáquelos de ahí ya, sin acercarse usted'),r[1]);assert.ok(/9-1-1/.test(r[2])&&!/No le entendí/.test(r[2]),r[2]);
 r=await turnos(['hay un cable de luz caído en la calle','los perros andan sueltos ahí']);assert.ok(/Llámelos desde lejos/.test(r[1]),r[1]);
});
test('a ceiling that bulges over a bed is told at once; a leak alone is a repair',async()=>{
 dice=null;
 let r=await turnos(['the ceiling is bulging and dripping right over the crib','in Heredia','can we wait till monday'],'en');
 assert.ok(r[0].startsWith('First of all: stay away'),r[0]);assert.ok(LISTA.test(r[1]),r[1]);assert.ok(/9-1-1/.test(r[2])&&!/welcome/.test(r[2]),r[2]);
 r=await turnos(['el cielo raso del cuarto de mi abuela está hinchado y gotea encima de la cama','en Naranjo','¿la dejo dormir ahí hoy?']);assert.ok(/9-1-1/.test(r[2])&&!/perfiles/.test(r[2]),r[2]);
 assert.equal(peligroDe('el cielo raso del cuarto está abombado y gotea'),'estructura');assert.equal(peligroDe('la pared del vecino está panzona y truena'),'estructura');
 for(const t of ['el techo del corredor tiene una gotera','ocupo cambiar el cielo raso que está viejo y manchado','quiero pintar el cielo raso'])assert.equal(peligroDe(t),null,t);
});
test('a short question after a danger is about that danger; with a list on screen it is about the list',async()=>{
 dice=null;
 let r=await turnos(['huele mucho a gas en la cocina','¿toco el timbre del vecino?']);assert.ok(/9-1-1/.test(r[1])&&!LISTA.test(r[1])&&!/No le entendí/.test(r[1]),r[1]);
 r=await turnos(['me pega corriente la refri, vivo en San Ramón','¿y otro más?']);assert.ok(!r[1].startsWith('No lo use'),r[1]);
 r=await turnos(['se me cayó un árbol encima del portón','en Guápiles','es bastante grande el tronco']);/* Round 51: while it is open, a detail gets the essential of that danger again, not «noted». */assert.ok(/No lo corte usted/.test(r[2])&&!/Anotado/.test(r[2]),r[2]);
});
test('a way of speaking is no emergency',async()=>{
 dice=null;
 const frases=[['quiero pintar el cuarto de rojo sangre','es'],['me muero de calor, ocupo un aire acondicionado','es'],['busco un bar donde hagan buena sangría','es'],['ocupo un vestido color sangre de toro para una boda','es'],['la puerta está hinchada por la humedad y no cierra','es'],['la película estuvo de infarto, busco cine en Heredia','es'],['me estoy muriendo del hambre, dónde hay una soda','es'],['tengo una mata de mango que bota mucha hoja, quién la poda','es'],['this heat is killing me, need ac','en'],['i want to paint the room blood red','en'],['that cake is to die for, who makes it','en'],['the garden is drowning in weeds, need a gardener','en'],['the door is swollen and wont close','en'],['need a killer dj for a party','en']];
 for(const [t,l] of frases){const [x]=await turnos([t],l);assert.ok(!/9-1-1|emergenc|hospital/i.test(x),`${t} → ${x.slice(0,90)}`);assert.equal(peligroDe(t),null,t);assert.equal(saludUrgente(t,[],l),false,t);}
 // The real ones stay.
 for(const t of ['le dio un infarto a mi papá','mi hijo se está ahogando','my dad is having a heart attack'])assert.equal(temaFijo(t),'emergencia',t);
 assert.equal(saludUrgente('el cielo raso del cuarto de mi abuela está hinchado y gotea',[],'es'),false);
 assert.equal(saludUrgente('me corté la mano y no para la sangre',[],'es'),true);assert.equal(saludUrgente('tengo el tobillo hinchado',[],'es'),true);
});
test('a price is of the job they told, or it is said that there is none',async()=>{
 dice=null;
 let r=await turnos(['my dog needs grooming, he is a big golden','we are in Escazu','how much roughly'],'en');
 assert.ok(r[2].startsWith('I do not have a published price for that job as you told it')&&!/₡/.test(r[2]),r[2]);
 r=await turnos(['necesito un contador para la declaración de la renta','en Desamparados','soy independiente','cuánto cobra uno más o menos']);
 assert.ok(/Declaraciones de IVA y renta/.test(r[3])&&!/de una empresa: de ₡/.test(r[3]),r[3]);
 r=await turnos(['ocupo un contador para mi empresa','cuánto cobran']);assert.ok(/Contabilidad mensual completa de una empresa/.test(r[1])&&/₡/.test(r[1]),r[1]);
 r=await turnos(['cuánto cobra un dentista por una limpieza']);assert.ok(/Limpieza dental: de ₡/.test(r[0]),r[0]);
 assert.equal(esDeOtroCaso({es:'Grooming de un perro pequeño',en:'Grooming for a small dog'},'es un pastor alemán grande'),true);
 assert.equal(esDeOtroCaso({es:'Grooming de un perro pequeño',en:'Grooming for a small dog'},'es un perrito pequeño, no muy grande'),false);
 assert.equal(esDeOtroCaso({es:'Contabilidad mensual completa de una empresa',en:'Full monthly bookkeeping for a company'},'soy independiente'),true);
 assert.equal(esDeOtroCaso({es:'Limpieza dental',en:'Dental cleaning'},'una casa grande'),false);
});
test('what is theirs on the site, inside what the chat is about',async()=>{
 dice=null;
 let r=await turnos(['ya no quiero seguir con la solicitud que puse']);assert.ok(/"Cerrar solicitud"/.test(r[0])&&!r[0].startsWith('Publique'),r[0]);
 r=await turnos(['mi local sale en otro cantón','ya le puse el correcto y sigue igual','cuánto tarda','y si no se arregla']);
 assert.ok(/"Sugerir un cambio"/.test(r[0]),r[0]);assert.equal(r[2].split(' | ')[0],texto('negocio_cambio'));assert.equal(r[3].split(' | ')[0],texto('escriba_soporte'));
 r=await turnos(['puse mal el nombre de mi negocio','se pierden las reseñas']);assert.equal(r[1].split(' | ')[0],texto('negocio_resenas'));
 r=await turnos(['si le cambio el nombre a mi soda pierdo las reseñas?']);assert.equal(r[0].split(' | ')[0],texto('negocio_resenas'));
 r=await turnos(['how do i know if the pros here are legit','do you check their id'],'en');assert.equal(r[1].split(' | ')[0],texto('revisamos','en'));
 r=await turnos(['i left a review by mistake on the wrong place','can i edit it','where do i find it'],'en');assert.equal(r[1].split(' | ')[0],texto('resena_mia_editar','en'));assert.equal(r[2].split(' | ')[0],texto('resena_mia_editar','en'));
 r=await turnos(['el correo mío lo ven los clientes?']);assert.equal(r[0].split(' | ')[0],texto('correo_privado'));
 r=await turnos(['no me llega el código para entrar','ya revisé el spam','cambié de correo hace poco','entonces qué hago']);assert.equal(r[3].split(' | ')[0],texto('codigo_pasos'));
 r=await turnos(['puse un empleo y ya conseguí la persona']);assert.equal(r[0].split(' | ')[0],texto('empleo_quitar'));
 // Seen when the reserve was read: the province that is not theirs, a review they regret, a code the screen rejects, the email after the phone was asked in other words.
 r=await turnos(['mi negocio aparece en la provincia que no es','ya lo corregí ayer','sale igual en el buscador']);assert.ok(/"Sugerir un cambio"/.test(r[0]),r[0]);assert.equal(r[1].split(' | ')[0],texto('negocio_viejo'));
 r=await turnos(['le puse 2 estrellas a un taller y me arrepentí','la puedo cambiar','y si mejor la quito']);assert.equal(r[0].split(' | ')[0],texto('resena_borrar'));assert.equal(r[1].split(' | ')[0],texto('resena_mia_editar'));assert.equal(r[2].split(' | ')[0],texto('resena_borrar'));
 r=await turnos(['me llegó un código al correo pero dice que es inválido','y ahora']);assert.equal(r[0].split(' | ')[0],texto('codigo_invalido'));assert.equal(r[1].split(' | ')[0],texto('codigo_pasos'));
 r=await turnos(['how do i get my shop to show up higher','and my email, is it public?'],'en');assert.equal(r[1].split(' | ')[0],texto('correo_privado','en'));
 r=await turnos(['busco un taller que tenga buenas reseñas en Heredia']);assert.notEqual(r[0].split(' | ')[0],texto('resena_borrar'));
 // Not theirs: the search goes on.
 r=await turnos(['ya conseguí quien me hiciera el trabajo, qué hago con la solicitud']);assert.ok(r[0].startsWith('Qué bueno'),r[0]);
 r=await turnos(['busco quien me arregle el correo de la empresa']);assert.notEqual(r[0].split(' | ')[0],texto('correo_privado'));
 for(const k of ['negocio_resenas','correo_privado','codigo_pasos','resena_mia_editar','codigo_invalido'])for(const l of ['es','en']){const x=lo(k,l,Q).text;assert.ok(x.length<330,`${k} ${x.length}`);assert.ok(!/[«»“”]/.test(x),k);}
});
