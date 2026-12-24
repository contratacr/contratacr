// node --test scripts/asistente/ronda_14.test.mjs — the three causes behind most of the points lost in rounds 12 and 13.
import test from 'node:test';
import assert from 'node:assert/strict';
process.env.NEXT_PUBLIC_DIR_ENABLED='true';process.env.DIR_ENABLED='true';
const {conServidor,ctxDe,pro}=await import('./_crear-helpers.mjs');void conServidor;
import {conversar} from './_flujos.mjs';
const src='../../src/lib/asistente/',doc=src+'flujos/documentos/';
const motor=await import(src+'flujos/motor.ts'),{validar,esNegocioPropio,cotizaASuCliente,sobreContratacr}=await import(src+'interpretar.ts'),{cortesia,respuestaFija,riesgoDe,sinPreambulo,soloCortesia,temaDeContratacr}=await import(src+'limites.ts');
const cv=(await import(doc+'cv.ts')).default,carta=(await import(doc+'carta.ts')).default,cotizacion=(await import(doc+'cotizacion.ts')).default;
const {servidorDeDocumentos}=await import(doc+'servidor.ts');
Object.assign(servidorDeDocumentos,{cuenta:async()=>({nombre:'Karla Jiménez',correo:'karla@example.com',telefono:'88887777',ubicacion:'',enlace:''}),ultimoCv:async()=>null});
let pedidos=[];
const con=(respuestas,o={})=>{let i=0;pedidos=[];return {...ctxDe(pro),...o,ia:async(p,_n,vale)=>{pedidos.push(p.user);return vale(respuestas[Math.min(i++,respuestas.length-1)]);}};};
const campo=(c,l)=>c.ultima.card?.fields.find(f=>f.label===l)?.value??'';
const V=(o={})=>({accion:'seguir',puesto:'Guarda',da_igual_el_puesto:false,trabajos:[],estudios:[],habilidades:[],idiomas:[],nombre:'',ubicacion:'',telefono:'',correo:'',resumen:'',...o});
const Q=(o={})=>({accion:'seguir',lineas:[],cliente:'',quien_cotiza:'',negocio:'',telefono_propio:'',iva:'',dias:0,notas:[],descuento:{porcentaje:0,monto:0,solo_en:'',solo_nota:false},pregunta:'',...o});
const L=(o={})=>({accion:'seguir',tipo:'otra',asunto:'Reclamo',firma:'',para:'',puesto:'',empresa:'',hay_contenido:true,parrafos:[],...o});

const trabajo={puesto:'Operador',lugar:'Constructora Las Brisas',fechas:'2019 a 2022',funciones:'Hacía caminos'};
test('résumé: the reading gets it as it stood, and only what the message names goes away',async()=>{
 const todo=V({puesto:'Operador',trabajos:[trabajo],estudios:['Noveno año'],habilidades:['Manejo de vagoneta','Manejo de excavadora'],idiomas:['Español']});
 const c=conversar(motor,cv,con([todo,V({puesto:'Operador',habilidades:['Manejo de excavadora']})]));
 await c.abre('currículum de operador, trabajé en Constructora Las Brisas de 2019 a 2022 de operador, hacía caminos, noveno año, manejo de vagoneta y manejo de excavadora, español');
 await c.dice('quite la vagoneta mejor');
 assert.ok(pedidos.some(p=>/ASÍ QUEDÓ EL CURRÍCULUM.*Constructora Las Brisas/s.test(p)));assert.doesNotMatch(pedidos[0],/ASÍ QUEDÓ/);
 assert.doesNotMatch(campo(c,'Habilidades'),/vagoneta/);assert.match(campo(c,'Habilidades'),/excavadora/);
 assert.match(campo(c,'Experiencia'),/Las Brisas \(2019 – 2022\)/);assert.match(campo(c,'Idiomas'),/Español/);
});
test('letter: a corrected date does not come back',async()=>{
 const c=conversar(motor,carta,con([L({parrafos:['Pido permiso para faltar del 5 al 20 de enero.','Mi hijo tiene una operación y después tiene que descansar en la casa.']}),L({parrafos:['Pido permiso para faltar del 5 al 31 de enero.','Mi hijo tiene una operación y después tiene que descansar en la casa.']})]));
 await c.abre('carta para la escuela, pido permiso para faltar del 5 al 20 de enero, mi hijo tiene una operación y después tiene que descansar en la casa');await c.dice('es hasta el 31');
 assert.match(pedidos.at(-1),/ASÍ QUEDÓ LA CARTA/);assert.match(campo(c,'Carta'),/31 de enero/);assert.doesNotMatch(campo(c,'Carta'),/20/);
});
test('closing words, in any order, end the document; an answer or «no» does not',async()=>{
 for(const t of ['tuanis, así déjelo','ya con eso, Dios le pague','brilliant, cheers for that','ok that works, thank you','great send it over','listo, gracias','va, así está, pura vida','that reads well, thank you','sorted, thanks mate'])assert.equal(soloCortesia(t,true),true,t);
 for(const t of ['no','ya','sí','gracias, agregue el IVA','en total','no gracias','listo?','son 5'])assert.equal(soloCortesia(t,true),false,t);
 const c=conversar(motor,cv,con([V({trabajos:[{...trabajo,fechas:''}]})]));await c.abre('currículum de operador, trabajé en Constructora Las Brisas de operador, hacía caminos');
 assert.equal(c.ultima.kind,'question');await c.dice('tuanis, así déjelo');assert.equal(c.ultima.kind,'confirm',c.ultima.text);
});
test('what is said about the document is never written in it',async()=>{
 const c=conversar(motor,cv,con([V({trabajos:[{...trabajo,funciones:''}]})]));await c.abre('currículum de operador, trabajé en Constructora Las Brisas de operador de 2019 a 2022');
 await c.dice('por favor cambie eso como le dije');assert.doesNotMatch(JSON.stringify(c.estado.datos.trabajos),/cambie/i);
});
test('quote: with one price never given, «gracias» leaves it ready and says which one is missing',async()=>{
 const c=conversar(motor,cotizacion,con([Q({lineas:[{trabajo:'Pintar la sala',cantidad:1,precio:90000},{trabajo:'Pintar el portón',cantidad:1,precio:null}],cliente:'Rosa Alfaro'})]));
 await c.abre('cotización para Rosa Alfaro: pintar la sala 90 mil y pintar el portón');assert.equal(c.ultima.kind,'question');
 await c.dice('listo, gracias');assert.equal(c.ultima.kind,'confirm',c.ultima.text);
 assert.match(campo(c,'Total'),/90.000/);assert.match(campo(c,'Nota'),/Precio por confirmar: Pintar el portón/);assert.doesNotMatch(campo(c,'Trabajos'),/portón/);
});
test('who does the work and asks for «una cotización» makes it',()=>{
 for(const t of ['buenas ocupo una cotizacion, hago rotulos','i need a quote, i do tree work'])assert.equal(cotizaASuCliente(t),true,t);
 for(const t of ['ocupo una cotización para pintar mi casa','quiero una cotización, hago una fiesta el sábado'])assert.equal(cotizaASuCliente(t),false,t);
});
test('questions about ContrataCR have their answer, with a list open or not',()=>{
 for(const [t,tema] of [['do you take a cut if i hire someone through here','ccr_costo'],['es gratis usar contratacr?','ccr_costo'],['and can customers leave bad reviews that i cant delete?','ccr_resenas'],['y yo le escribo directo al señor o ustedes le avisan?','ccr_contacto'],['can everybody see my phone number?','ccr_datos'],['y si queda mal el trabajo, ustedes responden?','ccr_garantia'],['i posted my profile and typed my phone wrong','telefono']]){
  assert.equal(temaDeContratacr(t),tema,t);assert.deepEqual(sobreContratacr(t),{a:'fija',tema});for(const l of ['es','en'])assert.ok(respuestaFija(tema,l).text.length>20);}
 for(const t of ['cuanto cobra un plomero','busco un plomero con buenas reseñas','does the plumber charge per hour','quiero quitar un arbol malo','cuanto cobra de comision un corredor de bienes raices','my phone screen is broken'])assert.equal(temaDeContratacr(t),null,t);
 for(const t of ['i run a small laundry too, how would i get it listed','hago tapias y aceras, como me anoto'])assert.equal(esNegocioPropio(t),true,t);
});
test('the model can name them too, and a goodbye is believed only when nothing is asked',()=>{
 const p={text:'¿y ustedes ganan algo con esto?',turnos:[],memoria:null,flujo:null},v=(accion,o={},x=p)=>validar({accion,servicio:'',zona:'',...o},x);
 assert.deepEqual(v('pregunta_contratacr',{sobre:'costo'}),{a:'fija',tema:'ccr_costo'});assert.deepEqual(v('pregunta_contratacr',{sobre:'algo'}),{a:'fija',tema:'guiada'});
 assert.deepEqual(v('tramite_o_consejo'),{a:'fija',tema:'tramite'});assert.deepEqual(v('despedida'),{a:'otra_cosa'});assert.deepEqual(v('despedida',{},{...p,text:'ya voy saliendo'}),{a:'fija',tema:'gracias'});
});
test('goodbyes, openings and the smell of something burning',()=>{
 for(const t of ["ok gotta go, dog's out again lol",'bueno muchas gracias, voy a llamar mañana','ya, pura vida','bueno voy a probar'])assert.equal(cortesia(t),'gracias',t);
 for(const t of ['gracias, ahora ocupo un pintor','thanks but do you have more?'])assert.equal(cortesia(t),null,t);
 assert.equal(sinPreambulo('diay una consulta, tengo una gotera'),'tengo una gotera');assert.equal(sinPreambulo('una consulta médica en Heredia'),'una consulta médica en Heredia');
 assert.equal(riesgoDe('tengo un olor como a quemado cuando prendo la ducha'),'electrico');assert.equal(riesgoDe('se me quemó el arroz'),null);
});
