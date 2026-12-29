// node --test scripts/asistente/ronda_51.test.mjs
// Round 51: while a danger is open, a short message is about that danger (never a list, a profile or «noted»); with somebody hurt nothing is said
// with an «if»; the meter and the line are the company's; the gas goes to its own trade; and what the reserve of round 50 still got wrong of the site.
import test from 'node:test';
import assert from 'node:assert/strict';
process.env.NEXT_PUBLIC_DIR_ENABLED='true';process.env.DIR_ENABLED='true';process.env.PRO_ENABLED='true';process.env.ASISTENTE_FLUJOS='';
/** What the model says in each reading. */
let dice=null;
const ia=async(_m,inputs)=>{
 if(!dice)throw new Error('no model');
 const herramienta=inputs.tools?.[0]?.function;
 if(herramienta)return {choices:[{message:{tool_calls:[{function:{name:herramienta.name,arguments:JSON.stringify({accion:'buscar',servicio:'',zona:'',peligro:'no',...dice.interpretar})}}]}}]};
 return {choices:[{message:{content:JSON.stringify({trabajo:'x',categorias:[],segura:true,peligro:'no',...dice.categoria})}}]};
};
const {rutaLocal}=await import('./_ruta-local.mjs'),ruta=await rutaLocal({ia});
const log=console.log;console.log=(...a)=>/^\[(?:asistente|ai-assistant)\]/.test(String(a[0]))?undefined:log(...a);console.warn=console.error=()=>{};
const {charla}=await import('./_varios-turnos.mjs'),src=new URL('../../src/lib/asistente/',import.meta.url).href;
const {peligroDe,yaHerido,enPeligro,solasDePeligro,PELIGROS,TODOS,peligroDicho,graveDicho}=await import(src+'peligro.ts'),{lo,esDeLoSuyo}=await import(src+'temas.ts'),{pidePrecio}=await import(src+'limites.ts'),{conEvidencia}=await import(src+'evidencia.ts'),{validar}=await import(src+'interpretar.ts'),{objetivoDe}=await import(src+'objetivo.ts');
const Q={sesion:false,profesional:false},texto=(k,l='es')=>lo(k,l,Q).text,turnos=async(t,l='es')=>(await charla(ruta,t,l)).map(x=>x.texto);
const LISTA=/→\/(?:en\/)?(?:profesionales|negocios)\//,RELLENO=/Anotado|Noted|Los perfiles no lo dicen|The profiles do not say|No le entendí|I did not quite|not published on this page|no lo publica|Con mucho gusto|You are welcome/;
const delPeligro=(r,donde)=>{assert.ok(!LISTA.test(r),`${donde}: ${r}`);assert.ok(!RELLENO.test(r),`${donde}: ${r}`);};

test('with a danger open, a short question is about that danger',async()=>{
 dice=null;
 let r=await turnos(['huele a gas durísimo en el apartamento de abajo y nadie abre','¿toco el timbre?','¿prendo la luz?','¿llamo desde aquí adentro?','¿abro las ventanas?']);
 for(const [i,x] of r.entries())delPeligro(x.split('\n\n')[0],`gas ${i}`);
 assert.ok(r[1].startsWith('No. Con olor a gas no toque timbres'),r[1]);assert.ok(r[2].startsWith('No. Con olor a gas'),r[2]);assert.ok(r[3].startsWith('No. Salga primero'),r[3]);assert.ok(r[4].startsWith('Primero salgan todos'),r[4]);
 r=await turnos(['there is a strong gas smell near the stove','in escazu','should i open the windows first','can i turn on the fan','who checks the gas line'],'en');
 assert.ok(r[2].startsWith('Everyone gets out first'),r[2]);assert.ok(r[3].startsWith('No. With a smell of gas'),r[3]);
 // Closing the valve keeps its own answer, and telling what was already done too.
 r=await turnos(['huele a gas en la cocina','¿cierro la llave primero?','ya apagué la cocina']);assert.ok(r[1].startsWith('Primero salgan todos, y más si'),r[1]);assert.ok(!r[2].startsWith('No. Con olor'),r[2]);
 r=await turnos(['se prendió fuego el toma del cuarto, sale llama','¿le echo agua?','la refri sigue conectada']);
 /* Round 52: it is burning, told: 9-1-1 first and with no «if». */assert.match(r[0],/^Llame ya al 9-1-1: hay fuego\. Aléjense y no le echen agua/);assert.ok(!LISTA.test(r[0])&&!/si hay fuego/.test(r.join(' ')),r[0]);assert.ok(r[1].startsWith('No. No le eche agua'),r[1]);delPeligro(r[2],'sigue conectada');assert.match(r[2],/breakers/);
 r=await turnos(['hay un cable de la luz colgando en la acera frente a la escuela y chispea','los chiquillos pasan por ahí','¿lo quito con un palo?','¿y con guantes?']);
 assert.ok(r[1].startsWith('Sáquelos de ahí ya'),r[1]);assert.ok(r[2].startsWith('No. No lo toque, lo mueva ni lo corte'),r[2]);delPeligro(r[3],'guantes');
 r=await turnos(['we ran the generator in the garage and now everyone has a headache','can we just open the door'],'en');assert.ok(r[1].startsWith('Opening is not enough'),r[1]);
 // A thing that is only named is not a trade asked for; a trade asked for still gets its list, and so do the questions about the list.
 r=await turnos(['la lavadora me da toques cuando la toco','en Heredia','es una LG','¿la sigo usando?','un electricista en Heredia','¿el primero tiene teléfono?']);
 assert.match(r[1],LISTA);delPeligro(r[2],'es una LG');assert.match(r[2],/No lo use ni lo toque/);assert.match(r[4],LISTA);assert.ok(!/9-1-1/.test(r[5]),r[5]);
 // «May I?» that the list does not have: the careful no. Leaving or calling never gets a «no».
 r=await turnos(['la pared de atrás se está cayendo','¿le pongo un balde?','¿la apuntalo con unas tablas?','¿salgo de la casa?']);
 assert.ok(r[1].startsWith('No. Aléjese y espere a quien lo atienda.'),r[1]);assert.ok(r[2].startsWith('No. No lo mueva ni lo apuntale'),r[2]);assert.ok(!r[3].startsWith('No.'),r[3]);
 // Another subject closes it.
 r=await turnos(['la refri me da corriente','cómo elimino mi cuenta']);assert.match(r[1],/Eliminar cuenta/);
});

test('somebody already hurt: every answer of that danger goes without an «if»',async()=>{
 dice=null;
 let r=await turnos(['mi papá estaba soldando el portón y le dio un corrientazo, está en el suelo y no reacciona','¿lo muevo?','la máquina sigue prendida','ya la desconecté','¿le echo agua?','ok']);
 for(const [i,x] of r.entries()){delPeligro(x,`descarga ${i}`);assert.ok(!/^Antes que nada|si hay fuego o alguien/.test(x),x);}
 assert.match(r[0],/Si ya no está en contacto, vea si respira y siga lo que le diga el 9-1-1/);assert.ok(r[1].startsWith('No la toque mientras siga en contacto'),r[1]);assert.ok(r[2].startsWith('Corte la corriente en los breakers'),r[2]);assert.match(r[3],/Con la corriente cortada.*vea si responde y si respira/)/* Round 56: the power is off, so what matters is their breath. */;assert.ok(r[4].startsWith('No. No le eche agua'),r[4]);
 r=await turnos(['se cayó el muro de atrás y mi vecino quedó debajo de los blocks, se queja','¿le quito los blocks yo?','¿le doy agua?','¿lo muevo?','ya llamé','después quién levanta el muro']);
 assert.ok(r[1].startsWith('No mueva usted lo que cayó'),r[1]);assert.ok(r[2].startsWith('No le dé nada de comer ni de beber'),r[2]);assert.ok(r[3].startsWith('No la mueva, salvo que'),r[3]);assert.ok(r[4].startsWith('Bien. Siga lo que le digan.'),r[4]);assert.match(r[5],LISTA);
 r=await turnos(['my roommate was fixing the water heater and got shocked, hes on the floor breathing weird','should i pull him away','ok'],'en');
 assert.ok(r[1].startsWith('Do not touch them while they are still in contact'),r[1]);assert.ok(!/equipment/.test(r[1]),r[1]);assert.match(r[2],/9-1-1/);
 // Told in a later message: from then on it is grave.
 r=await turnos(['huele a gas','mi abuela está mareada','¿la saco?','¿abro todo?']);
 assert.ok(r[1].startsWith('Llame ya al 9-1-1.'),r[1]);assert.ok(r[2].startsWith('Sí: llévela al aire fresco'),r[2]);assert.ok(!LISTA.test(r[3]),r[3]);
 // Breathed in: never the text of what is swallowed; dizzy is already hurt.
 r=await turnos(['mi mamá mezcló cloro con desatorador y quedó toda mareada en el baño','¿le doy leche?','¿abro la ventana y ya?']);
 assert.ok(r[0].startsWith('Llame ya al 9-1-1. Salgan al aire fresco'),r[0]);for(const x of r)assert.ok(!/vómito|envase/.test(x),x);assert.match(r[1],/aire fresco/);assert.ok(r[2].startsWith('Abrir ayuda, pero no basta'),r[2]);
 assert.equal(peligroDe('mi vecina limpió con cloro y amoniaco y está tosiendo mucho'),'inhalado');assert.equal(peligroDe('ocupo quien limpie con cloro la piscina, huele feo'),null);
 assert.ok(yaHerido('quedó toda mareada en el baño','inhalado'));assert.ok(!yaHerido('quedó toda mareada en el baño'));
 // A child in a tank is a closed space, with a rope or without.
 r=await turnos(['my son fell into the septic tank hole in the yard and isnt answering','should i go down with a rope'],'en');assert.ok(r[0].startsWith('Call 9-1-1 now. Do not go in'),r[0]);assert.ok(r[1].startsWith('Do not go down or in'),r[1]);
 // Read after the reserve: far from the name, «no se mueve» still counts; a heater in a closed room is the air, not «something else».
 assert.ok(yaHerido('mi hermano tocó un cable pelado de la lavadora y cayó al piso, no se mueve'));
 r=await turnos(['the heater was on all night with the windows closed, my daughter wont wake up properly and i feel sick','should we just open the windows'],'en');assert.ok(r[0].startsWith('Call 9-1-1 now. Go out to fresh air'),r[0]);assert.ok(r[1].startsWith('Opening is not enough'),r[1]);
 assert.equal(peligroDe('my water heater wont turn on, who can fix it'),null);
 // What was swallowed keeps its own.
 r=await turnos(['mi hijo se tomó un trago de cloro','¿le doy leche?']);assert.ok(r[1].startsWith('No le dé nada ni le provoque el vómito'),r[1]);
});

test('the meter and the line are the company\'s; the gas has its own trade',async()=>{
 dice=null;
 assert.equal(peligroDe('sale humo negro del medidor de la casa y huele a quemado'),'medidor');assert.equal(peligroDe('el medidor de agua bota agua'),null);assert.equal(peligroDe('ocupo cambiar el medidor de lugar'),null);
 assert.equal(peligroDe('a big tree is leaning on the power line after the storm and its sparking'),'cable');assert.equal(peligroDe('se cayó un árbol encima de los cables de la luz'),'cable');assert.equal(peligroDe('hay un árbol a punto de caerse sobre mi casa'),'arbol');
 // The model is not asked for the meter: what it is told does not change.
 assert.ok(!PELIGROS.includes('medidor')&&TODOS.includes('medidor'));
 let r=await turnos(['sale humo negro del medidor de la casa y huele a quemado','en Liberia','¿le echo agua?','¿llamo a un electricista?','¿quién lo arregla?']);
 assert.ok(r[0].startsWith('Aléjense del medidor'),r[0]);assert.match(r[0],/compañía eléctrica/);for(const [i,x] of r.entries())assert.ok(!LISTA.test(x),`medidor ${i}: ${x}`);
 assert.ok(r[2].startsWith('No. No le eche agua'),r[2]);assert.match(r[3],/no un electricista particular/);assert.ok(r[4].startsWith('El medidor lo repara o lo cambia la compañía eléctrica'),r[4]);
 r=await turnos(['a big tree is leaning on the power line after the storm and its sparking','in grecia','can i cut the branch myself','who removes it after'],'en');
 assert.match(r[0],/electricity company/);for(const [i,x] of r.slice(0,3).entries())assert.ok(!LISTA.test(x),`tree ${i}: ${x}`);assert.ok(r[2].startsWith('No. Do not touch it, move it or cut it'),r[2]);assert.ok(r[3].startsWith('The electricity company first'),r[3]);
 // A tree that only leans keeps its trade.
 r=await turnos(['hay un árbol a punto de caerse sobre mi casa','en Cartago']);assert.match(r[1],/poda/i);
 // Gas: the category of the catalogue that works on it, if it is there; the plumber only if not.
 r=await turnos(['huele a gas en la cocina','en Heredia']);
 const glp=objetivoDe('instalación de redes de glp','es')?.servicio==='instalacion_y_certificacion_de_red_de_gl';assert.match(r[1],glp?/redes de GLP/i:/Fontanería/);
 // A sagging ceiling: roofs, and no hospitals.
 r=await turnos(['el cielo raso del cuarto de mi abuela está hinchado y gotea encima de la cama','en Naranjo','¿la dejo dormir ahí hoy?']);
 assert.match(r[1],/techos/i);for(const x of r)assert.ok(!/Hospital|Farmacia/.test(x),x);delPeligro(r[2],'dormir');
});

test('the texts of the dangers: short, with «usted», straight quotes, and they stay alone',()=>{
 for(const l of ['es','en'])for(const x of solasDePeligro(l)){assert.ok(x.length<330,`${x.length} ${x}`);assert.ok(!/[«»“”]/.test(x),x);if(l==='es')assert.ok(!/\b(?:vos|tú|tu casa|llamá|salí|andá)\b/.test(x),x);}
 // What was said about it keeps the danger open, and the grave one grave.
 assert.equal(peligroDicho(['No lo toque ni le eche nada, y que nadie se acerque. Si sale humo, chispas o fuego, llame al 9-1-1. Repórtelo a la compañía eléctrica de su zona: el medidor lo atiende ella, no un electricista particular.']),'medidor');
 assert.ok(graveDicho(['No la mueva, salvo que ahí corra más peligro. Háblele, no la deje sola y siga lo que le diga el 9-1-1.']));
 // Nothing opens without a danger before.
 assert.equal(enPeligro('¿le echo agua?',{antes:['ocupo un electricista','en Heredia'],dichos:[],lista:{que:'Electricidad',lugar:'Heredia'},certera:()=>false,l:'es'}),null);
});

test('of the site: what the reserve of round 50 still got wrong',async()=>{
 dice=null;
 let r=await turnos(['publiqué una solicitud y me equivoqué de categoría','y las propuestas q ya me llegaron']);assert.equal(r[1].split(' | ')[0],texto('solicitud_propuestas'));
 r=await turnos(['como hago pa q mi soda salga mas arriba cuando buscan','tengo q pagar algo','las reseñas ayudan?','y las fotos?']);
 assert.equal(r[0].split(' | ')[0],texto('salir_primero'));assert.equal(r[1].split(' | ')[0],texto('plan_pago'));assert.equal(r[2].split(' | ')[0],texto('que_ayuda'));assert.equal(r[3].split(' | ')[0],texto('que_ayuda'));
 r=await turnos(['how do i get my shop to show up higher','is there a paid plan','does adding photos help','and my email, is it public?'],'en');
 assert.equal(r[1].split(' | ')[0],texto('plan_pago','en'));assert.equal(r[2].split(' | ')[0],texto('que_ayuda','en'));assert.equal(r[3].split(' | ')[0],texto('correo_privado','en'));
 r=await turnos(['hay algún plan de pago?']);assert.equal(r[0].split(' | ')[0],texto('plan_pago'));
 r=await turnos(['no quiero q mi telefono salga en el perfil','y el correo tambien se ve?','y mi direccion']);
 assert.equal(r[0].split(' | ')[0],texto('quitar_telefono'));assert.equal(r[1].split(' | ')[0],texto('correo_privado'));assert.equal(r[2].split(' | ')[0],texto('direccion_publica'));
 r=await turnos(['apliqué a un empleo y me arrepentí','y la empresa se da cuenta','puedo volver a aplicar']);assert.equal(r[1].split(' | ')[0],texto('postulacion_retirada'));assert.equal(r[2].split(' | ')[0],texto('postulacion_otra'));
 r=await turnos(['mi negocio aparece en la provincia q no es']);assert.match(r[0],/"Sugerir un cambio"/);
 r=await turnos(['can i delete my review'],'en');assert.equal(r[0].split(' | ')[0],texto('resena_borrar','en'));
 r=await turnos(['me llegó un código al correo pero dice q es inválido']);assert.equal(r[0].split(' | ')[0],texto('codigo_invalido'));
 r=await turnos(['do you check licenses'],'en');assert.equal(r[0].split(' | ')[0],texto('revisamos','en'));
 r=await turnos(['no quiero q se vea mi correo en el perfil','y la direccion de mi casa?','y el telefono como lo quito']);assert.equal(r[1].split(' | ')[0],texto('direccion_publica'));assert.equal(r[2].split(' | ')[0],texto('quitar_telefono'));
 r=await turnos(['retiré mi postulación a un trabajo','la empresa se entera?','puedo aplicar otra ves']);assert.equal(r[1].split(' | ')[0],texto('postulacion_retirada'));assert.equal(r[2].split(' | ')[0],texto('postulacion_otra'));
 r=await turnos(['si borro mi cuenta q pasa con las reseñas q yo puse']);assert.equal(r[0].split(' | ')[0],texto('resenas_al_borrar'));
 r=await turnos(['si cierro mi cuenta las opiniones q me dejaron se borran?']);assert.equal(r[0].split(' | ')[0],texto('resenas_mias'));
 // The phone of the first one of a list is still of the list.
 r=await turnos(['ocupo un electricista en Heredia','¿y el teléfono del primero?']);assert.ok(r[1].split(' | ')[0]!==texto('quitar_telefono'),r[1]);
 for(const k of ['plan_pago','que_ayuda','solicitud_propuestas','postulacion_retirada','direccion_publica'])for(const l of ['es','en']){const x=lo(k,l,Q).text;assert.ok(x.length<330,`${k} ${x.length}`);assert.ok(!/[«»“”]/.test(x),k);}
});

test('after an answer about the site, a word of a category is not a search',()=>{
 assert.ok(esDeLoSuyo(texto('salir_primero'))&&esDeLoSuyo(texto('postulacion_quitar','en'))&&!esDeLoSuyo('Electricidad en Heredia:'));
 // The model puts a category to it: without «I need» or «I am looking for», it does not go out.
 assert.equal(conEvidencia({a:'buscar',servicio:'Marketing digital'},null,'is there a paid plan',['how do i get my shop to show up higher'],'en',true),'nada');
 assert.equal(conEvidencia({a:'duda',que:'Limpieza de oficinas'},null,'y la empresa se da cuenta',['apliqué a un empleo y me arrepentí'],'es',true),'nada');
 // Asked for by its word, it does.
 const a={a:'buscar',servicio:'Limpieza de oficinas'};assert.equal(conEvidencia(a,null,'ocupo limpieza de oficinas',['cómo elimino mi cuenta'],'es',true),a);
});

test('extra questions and prices',async()=>{
 dice=null;
 // A day care, said of a dog, is not a kindergarten; a wedding goes to who photographs events.
 let r=await turnos(['nesecito guarderia pa mi perro en semana santa']);assert.match(r[0],/mascotas/i);assert.ok(!/kínder/i.test(r[0]),r[0]);
 r=await turnos(['busco guardería para mi hijo de 3 años']);assert.match(r[0],/kínder|guarder/i);assert.ok(!/mascotas/i.test(r[0]),r[0]);
 r=await turnos(['we need a photographer for a small beach wedding'],'en');assert.match(r[0],/Event photography/);
 r=await turnos(['ocupo un fotógrafo para unas fotos de producto']);assert.ok(!/eventos/i.test(r[0].split(' | ')[0]),r[0]);
 // «I already bought it» is no goodbye, whatever the model reads.
 const p={text:'ya lo compre',turnos:[],memoria:null};assert.equal(validar({accion:'despedida'},p)?.a,'otra_cosa');assert.equal(validar({accion:'despedida'},{...p,text:'ok gracias'})?.tema,'gracias');
 // Only to look at it: the visit, not another job of the guide.
 r=await turnos(['need someone to fix my laptop screen, its cracked','in san jose','how much just to look at it'],'en');assert.ok(!/reinstall/i.test(r[2]),r[2]);
 for(const x of ['cuanto por instalarlo','cuanto x ponerlo','cuanto sale solo revisarla'])assert.ok(pidePrecio(x),x);assert.ok(!pidePrecio('cuanto dura'));
});
