// node --test scripts/asistente/ronda_48.test.mjs
// Round 48: a danger is answered before the list, what somebody already did is not explained from the start, and a part of the need is not noted down as filler.
import test from 'node:test';
import assert from 'node:assert/strict';
process.env.NEXT_PUBLIC_DIR_ENABLED='true';process.env.DIR_ENABLED='true';process.env.PRO_ENABLED='true';process.env.ASISTENTE_FLUJOS='';
const {rutaLocal}=await import('./_ruta-local.mjs'),ruta=await rutaLocal({ia:async()=>{throw new Error('no model');}});
const log=console.log;console.log=(...a)=>/^\[(?:asistente|ai-assistant)\]/.test(String(a[0]))?undefined:log(...a);console.warn=console.error=()=>{};
const {charla}=await import('./_varios-turnos.mjs'),src=new URL('../../src/lib/asistente/',import.meta.url).href;
const {riesgoDe,avisoDeSeguridad}=await import(src+'limites.ts'),{peligroDe,solasDePeligro}=await import(src+'peligro.ts'),{leerEstado,yaLoHizo}=await import(src+'ya-lo-hizo.ts'),{parteDelPedido,pideTraslado}=await import(src+'del-pedido.ts'),{lo}=await import(src+'temas.ts');
const Q={sesion:false,profesional:false},dice=k=>lo(k,'es',Q).text,turnos=async(t,l='es')=>(await charla(ruta,t,l)).map(x=>x.texto);
const RELLENO=/^(?:Anotado|Noted)|Los perfiles no lo dicen|The profiles do not say it/;

test('a danger for the person is recognised in both languages',()=>{
 for(const [que,...t] of [
  ['electrico','la ducha me da corrientazos','I get shocked when I touch the washer','la refri me patea cuando la abro','el tomacorriente echa humito'],
  ['agua_luz','me esta cayendo agua por el bombillo','water is dripping through my ceiling light','se esta metiendo agua a la caja de los breaker'],
  ['cable','hay un cable de luz tirado en la acera','a power line came down in front of our house'],['gas','huele a gas','my kitchen smells like gas'],
  ['monoxido','my carbon monoxide alarm keeps going off','tengo la planta electrica prendida en el garaje cerrado y me duele la cabeza'],
  ['estructura','el muro de atras se esta cayendo','the balcony feels like its going to collapse','la tapia se viene encima de mi patio'],
  ['arbol','se me cayo un arbol encima del carro','a tree fell on my roof','una rama quedo guindando sobre el techo'],
  ['intoxicacion','mi hija se trago una pastilla','my son swallowed bleach'],['electrico','me dio un corrientaso el calentador','la refri huele a quemado','me paso la corriente por el brazo'],['cable','los cables del poste estan echando chispas'],['estructura','se rajo la viga de la cochera'],['cable','a big branch is resting on the power lines'],['intoxicacion','my toddler drank some cleaning liquid'],['violencia','mi vecino me amenazo con un machete','mi esposo me pega y tengo miedo','my husband threatened me last night']])
  for(const x of t)assert.equal(riesgoDe(x),que,x);
});
test('"dangerous" and "corriente" in another sense are not a danger',()=>{
 for(const t of ['me da corriente la moto cuando la toco','mi perro es muy peligroso, ocupo entrenador','es peligroso ese barrio?','la cocina de gas no prende','me cae mal el gas del refresco','se cae la pintura de la pared','quiero instalar una lampara en el baño','no me da corriente el enchufe','tomo pastillas para la presion','cuanto cuesta construir un muro','se le caen las hojas al arbol','alguien que le pase corriente a los numeros de mi pulperia','se rajo la pared y ocupo repello'])assert.equal(peligroDe(t),null,t);
});
test('the danger goes first, once, and the list, the service and the place stay',async()=>{
 let r=await turnos(['la ducha me da corrientazos','vivo en Heredia','sera peligroso seguir usandola?','quien lo arregla']);
 assert.match(r[0],/^Antes que nada: no lo toque.*9-1-1[\s\S]*Electricidad/);assert.match(r[1],/^Electricidad en Heredia/);assert.match(r[2],/^No lo use ni lo toque/);assert.match(r[3],/^Electricidad en Heredia/);
 r=await turnos(['water is dripping through my ceiling light','we are in Heredia','should i turn the power off'],'en');
 assert.match(r[0],/^First of all: do not touch/);assert.match(r[2],/^Yes, cut the power at the breakers if you can get there without stepping in water/);
 r=await turnos(['huele a gas en mi cocina','ya cerré el cilindro']);assert.match(r[0],/^Antes que nada: salgan todos del lugar, sin encender ni apagar/);assert.match(r[1],/^Bien\. Quédense afuera/);
 r=await turnos(['mi chiquito se tomo cloro','esta bien, no llora','lo hago vomitar?']);for(const x of r)assert.match(x,/9-1-1/);
 assert.match((await turnos(['se golpeo la cabeza y esta vomitando']))[0],/9-1-1/);
 // Round 52: with what to do meanwhile (herida.ts), and the hospitals one tap away for the burn.
 assert.match((await turnos(['me corte la mano y no para la sangre']))[0],/^Llame ya al 9-1-1\. Presione firme/);
 r=await turnos(['me queme con aceite','hospitales']);assert.match(r[0],/^Ponga la quemadura bajo agua fresca[\s\S]*9-1-1[\s\S]*Ver hospitales/);assert.match(r[1],/Hospital/);
});
test('safety texts: only 9-1-1, short, with "usted"',()=>{
 for(const l of ['es','en'])for(const x of solasDePeligro(l)){assert.ok(x.length<330,x);assert.doesNotMatch(x,/[«»“”]|\b(?:tú|debes|puedes|llama al)\b/,x);assert.doesNotMatch(x.replace(/9-1-1/g,''),/\d{3}/,x);}
 assert.match(avisoDeSeguridad('gas','es'),/salgan todos del lugar/);
});
test('what was done, wanted or failed is read in one place',()=>{
 for(const [t,cosa,estado] of [['ya mande mi curriculum a un empleo','postulacion','hecho'],['puse mi negocio la semana pasada','negocio','hecho'],['subi un empleo para mi soda','empleo','hecho'],["can't sign in with google",'acceso','fallo'],['no me deja subir las fotos de mi perfil','foto','fallo'],['mande propuesta a un cliente','propuesta','hecho']])
  assert.deepEqual({cosa:leerEstado(t)?.cosa,estado:leerEstado(t)?.estado},{cosa,estado},t);
 for(const t of ['mejor publique la solicitud para que me escriban','yo no lo puse','busco quien me haga la publicidad de mi negocio','ocupo un pintor en Heredia'])assert.notEqual(leerEstado(t)?.estado,'hecho',t);
});
test('the answer goes by that state',()=>{
 const que=(t,antes=[],dichos=[],lista=false)=>yaLoHizo(t,{antes,dichos:dichos.map(dice),lista,texto:dice});
 for(const [t,antes,clave] of [
  ['puse mi negocio la semana pasada y nadie me ha escrito',[],'negocio_sin_contactos'],['me equivoque de categoria cuando registre mi negocio',[],'categoria_cambiar'],['se borra todo si la cambio',['me equivoque de categoria cuando registre mi negocio'],'categoria_no_borra'],
  ['ya mande mi curriculum a un empleo',[],'postulacion_enviada'],['como se si lo vieron',['ya mande mi curriculum a un empleo'],'postulacion_vista'],['puse una solicitud y me escribieron 3 personas',[],'solicitud_elegir'],
  ['will i lose my favorites',["can't sign in with google"],'favoritos_siguen'],['ya tengo cuenta, como agrego otra zona',[],'negocio_zonas'],['la puedo cambiar',['mande propuesta a un cliente'],'propuesta_cambiar'],['mi cuenta ya existe y hay trabajo de cocinero?',[],null],['mi negocio ya sale pero sin fotos',[],'negocio_fotos'],['i finished my profile yesterday but nobody can find me',[],'perfil_no_sale'],['my listing says pending',[],'negocio_aparece'],['me salio mal el nombre en el perfil',[],'negocio_corregir'],['mande el curriculum equivocado a un trabajo',[],'postulacion_fija'],['y los que me escribieron',['ya contrate al pintor, que hago con la solicitud'],'solicitud_otros'],['how many people will see it',['i already posted a request for a gardener'],'solicitud_quien'],['i signed up as a client but i also do carpentry',[],'pasar_profesional'],['se borra todo si la cambio',['me equivoque de categoria cuando registre mi negocio','es una barberia y puse salon'],'categoria_no_borra'],['quiero registrar mi soda',[],null]])
  assert.equal(que(t,antes),clave,t);
 assert.equal(que('como se si lo vieron',['ya mande mi curriculum a un empleo'],[],true),null,'a list on screen ends it');
});
test('a question about the need is answered, not noted down',async()=>{
 const r=await turnos(['ocupo un jardinero en Escazu','quien puede venir hoy','ellos traen la maquina?','y si llueve','para cuando estaria listo','y si queda mal']);
 for(const x of r)assert.doesNotMatch(x,RELLENO,x);
 assert.match(r[1],/^No puedo ver la agenda/);
 const m={tool:'buscar_opciones',input:{que:'Jardinería',lugar:'Escazú'},items:[],vistos:[],foco:null};
 for(const [t,p] of [['cuanto dura en llegar','disponible'],['can he come twice a week','plazo'],['los envuelven ellos?','incluye'],['mañana se podra?','disponible']])assert.equal(parteDelPedido(t,{...m,items:[{title:'A',href:'/profesionales/a'}]})?.p,p,t);
 for(const t of ['puedo empezar de una vez','can i ask several of them at once','ya incluye materiales y mano de obra','50% to start and 50% when its finished','si algo sale mal quien responde'])assert.equal(parteDelPedido(t,{...m,items:[{title:'A',href:'/profesionales/a'}]}),null,t);
});
test('the tow, the others on the list and where the trip ends are kept',async()=>{
 let r=await turnos(['no me prende el carro y quede botado en San Pedro','si no lo pueden arreglar ahi que lo lleven']);assert.match(r[1],/servicio de grúa/i);
 r=await turnos(['ocupo un plomero en Heredia','mejor otro']);assert.match(r[1],/^Sin .+, le queda/);
 r=await turnos(['nesesito que me recojan en el aeropuerto a las 5 am','voy para tamarindo']);assert.match(r[1],/el viaje es hasta Tamarindo\. ¿Desde dónde sale\?/);
 r=await turnos(['need a ride from the Liberia airport to Samara'],'en');assert.match(r[0],/the trip is to Sámara[\s\S]*Private transportation in Liberia/);
 assert.ok(pideTraslado('nesesito que me recojan en el aeropuerto'));
});
test('reading them is quick, also in a long message',()=>{
 const largo='ocupo que me pinten la casa y ya mande todo pero no se si el agua o el gas '.repeat(25),i=performance.now();
 peligroDe(largo);leerEstado(largo);parteDelPedido(largo,null);riesgoDe(largo);assert.ok(performance.now()-i<60);
});
