// node --test scripts/asistente/ronda_47.test.mjs
// Round 47: a list only leaves when something in the message names it, and the topic that is open answers what is asked inside it.
import test from 'node:test';
import assert from 'node:assert/strict';
process.env.NEXT_PUBLIC_DIR_ENABLED='true';process.env.DIR_ENABLED='true';process.env.PRO_ENABLED='true';process.env.ASISTENTE_COTIZACIONES='on';process.env.ASISTENTE_FLUJOS='';
const {rutaLocal}=await import('./_ruta-local.mjs');
/** The category the model would put to it. */
let categoria=null;
const ruta=await rutaLocal({guiada:true,ia:async(_,x)=>{if(!categoria||x.tools)throw new Error('no model');return {response:JSON.stringify({trabajo:'',categorias:[categoria],segura:true})};}});
const log=console.log;console.log=(...a)=>/^\[(?:asistente|ai-assistant)\]/.test(String(a[0]))?undefined:log(...a);console.warn=console.error=()=>{};
const {charla}=await import('./_varios-turnos.mjs'),src=new URL('../../src/lib/asistente/',import.meta.url).href;
const {nombraEso,esOtraNecesidad,conEvidencia,loNombrado}=await import(src+'evidencia.ts'),{delTemaAbierto,temaAbierto}=await import(src+'tema-abierto.ts'),{lo}=await import(src+'temas.ts'),{continuar}=await import(src+'continuar.ts');
const Q={sesion:false,profesional:false},dice=(k,l='es')=>lo(k,l,Q).text,tema=(t,...claves)=>delTemaAbierto(t,{dichos:claves.map(k=>dice(k)),lista:false,l:'es'});
const turnos=async(textos,l='es')=>(await charla(ruta,textos,l)).map(x=>x.texto);

test('what is about the site, the account or people names no category',()=>{
 for(const [que,t,l='es'] of [['Servicios de TI','el correo ya está en uso'],['Servicios de TI','no me llega el correo para confirmar'],['Podología','who do i call','en'],['Soporte técnico','borrar mi usuario'],['Abogados y servicios legales','un tipo me pidió 50 mil y desapareció'],['Terapia del lenguaje','con quien hablo'],['Reparación de celulares','me equivoqué en el teléfono'],['Limpieza del hogar','le pago a ustedes o al muchacho'],['Servicios de TI','me aparecen dos cuentas']])
  assert.equal(nombraEso(que,t,[],l),false,`${que}: ${t}`);
});
test('an indirect request keeps its list',()=>{
 for(const [que,t,l='es'] of [['Fontanería','me sale el agua café'],['Electricidad','se me fue la luz en media casa'],['Veterinarias','mi perro no come'],['Cerrajería','se me quedaron las llaves adentro del carro'],['Jardinería','el patio esta echo un charral'],['Tutorías académicas','mi hija no entiende mate'],['Cuidado de adultos mayores','mi abuelo ya no puede bañarse solo'],['Abogados y servicios legales','el inquilino no se quiere ir'],['Fisioterapia','my back is killing me','en'],['Redes e internet',"the wifi doesn't reach the guest house",'en'],['Fumigación',"we found a scorpion in the baby's room",'en'],['Desarrollo de apps móviles','i need someone to make me a password manager app','en']])
  assert.equal(nombraEso(que,t,[],l),true,`${que}: ${t}`);
 // Only the place, or who does it: about the need of before.
 assert.equal(nombraEso('Fontanería','en Tibás',['me sale el agua café'],'es'),true);
 assert.equal(nombraEso('Fontanería','just find me one in Santa Ana',['my sink leaks','is my account ok'],'en'),true);
 assert.ok(!loNombrado('en Coronado').length);
});
test('with a need open, a detail of it is not another one',()=>{
 assert.equal(esOtraNecesidad('Transporte de mascotas','Cuido y paseo de mascotas','son 2 perros, uno es bravo','es'),false);
 assert.equal(esOtraNecesidad('DJ y sonido','Organización de eventos','y quien ponga música','es'),true);
 const m={tool:'buscar_opciones',input:{que:'Fontanería',lugar:'Escazú'},items:[],vistos:[],foco:null};
 assert.equal(conEvidencia({a:'entre',cuales:['Traducción','Fontanería'],lugar:''},m,'do they answer fast?',['necesito un plomero'],'en').a,'dato');
 assert.equal(conEvidencia({a:'buscar',servicio:'Podología',lugar:''},null,'who do i call',[],'en'),'nada');
});
test('the whole route shows no list without evidence, whatever the model says',async()=>{
 categoria='Servicios de TI';
 for(const t of ['me aparecen dos cuentas','me sale raro mi usuario'])assert.doesNotMatch((await turnos([t]))[0],/Servicios de TI en|¿Busca servicios de TI/i,t);
 categoria=null;
});
test('the open topic answers what is asked inside it',()=>{
 for(const [t,antes,clave] of [
  ['how will people contact me','empleo_editar','empleo_contacto'],['how do i take it down','empleo_contacto','empleo_quitar'],['cuanto dura en aparecer','empleo_editar','empleo_aparece'],
  ['me van a llamar o escriben?','postulacion_contacto','postulacion_contacto'],['me arrepentí, cómo la quito','postulacion_contacto','postulacion_quitar'],
  ['me equivoque puse heredia y es limon','negocio_aparece','negocio_corregir'],['i only want to work in guanacaste','negocio_contacto','negocio_zonas'],['cuanto dura en salir','negocio_corregir','negocio_aparece'],
  ['lo puse mal, era con z','codigo_no_llega','correo_mal_escrito'],['ya revisé en spam','codigo_no_llega','a_soporte'],
  ['is that real?','codigo_pedido','estafa_no_contestar'],['les tengo que contestar?','codigo_pedido','estafa_no_contestar'],['what should i do now','estafa_no_contestar','estafa_pasos'],['ya les di el numerito','estafa_no_contestar','codigo_dado'],
  ['lo encontré en su página','sin_devolver','reclamo_quien'],['quiero que lo saquen','reclamo_quien','reclamo_quien'],['pero yo nunca hice cuenta','correo_en_uso','cuenta_no_mia'],['y el nombre también se puede?','cambiar_datos','cambiar_datos']])
  assert.equal(tema(t,antes),clave,`${antes} > ${t}`);
});
test('without a topic: posted and not found, the money given, the email in use',()=>{
 for(const [t,clave] of [['publiqué algo ayer y no lo encuentro','publicado_donde'],["I posted a job yesterday and can't find it",'empleo_aparece'],['un tipo me pidió 50 mil adelantados y desapareció','sin_devolver'],['paid him half and now he blocked me','sin_devolver'],['me sale que el correo ya está en uso','correo_en_uso'],['no me llega el correo para confirmar','codigo_no_llega'],['puse mal el nombre del negocio','negocio_corregir'],['uno me ofreció trabajo y me pide 15 mil para el uniforme','empleo_pide_plata'],['I got a whatsapp saying my account will be closed unless I pay','suplantacion']])assert.equal(delTemaAbierto(t,{dichos:[],lista:false,l:'es'}),clave,t);
 for(const t of ['busco un pintor en Heredia','cuánto cuesta publicar','un cliente me debe plata y desapareció','me llegó un mensaje del banco que van a cerrar mi cuenta','quien pone cámaras en la casa','cuánto tardan en pintar una casa','where do i find boxes'])assert.equal(delTemaAbierto(t,{dichos:[],lista:false,l:'es'}),null,t);
});
test('a search ends the topic, and what it costs is not how long it takes',()=>{
 assert.equal(temaAbierto([dice('empleo_contacto'),'Fontanería en Heredia:']),null);
 assert.equal(tema('cuánto cobran por salir ahí','negocio_aparece'),null);
 assert.equal(tema('ocupo un pintor en Guanacaste','negocio_aparece'),null);
});
test('a rating on the list is never denied',async()=>{
 const m={tool:'buscar_opciones',input:{que:'Fontanería',lugar:''},items:[{title:'Uno',href:'/profesionales/uno',subtitle:'Fontanería'},{title:'Dos',href:'/profesionales/dos',subtitle:'4.8 ★ (9)'},{title:'Tres',href:'/profesionales/tres',subtitle:'5.0 ★ (1)'}],vistos:[],foco:null};
 const copia=(k,v={})=>`${k} ${Object.values(v).join(' ')}`,e={ctx:{locale:'es',user:null},copia,dichos:[],usar:async()=>({kind:'answer',text:'Todavía no tiene reseñas.'})};
 assert.match((await continuar({a:'mejor'},m,'cuál es el mejor',e))[0].text,/^mejorCalificado Dos 4\.8/);
 assert.match((await continuar({a:'detalle',n:2,tema:'resenas'},m,'el segundo tiene reseñas?',e))[0].text,/notaCorta 4\.8/);
 assert.match((await continuar({a:'mejor'},{...m,items:m.items.slice(0,1)},'es bueno?',e))[0].text,/^sinResenasUno/);
});
test('the new answers: "usted", straight quotes, short',()=>{
 for(const k of ['estafa_no_contestar','estafa_pasos','sin_devolver','empleo_contacto','empleo_aparece','empleo_quitar','negocio_aparece','negocio_zonas','solicitud_contacto','correo_en_uso','suplantacion','verificacion_dura','reclamo_dura','cotizacion_pedida','robo'])for(const l of ['es','en']){const t=dice(k,l);assert.ok(t.length<=330,`${k} ${t.length}`);assert.doesNotMatch(t,/[«»“”]|\b(?:tú|tienes|puedes|vos|tenés)\b/,k);}
});
