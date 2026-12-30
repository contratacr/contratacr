// node --test scripts/asistente/ronda_56.test.mjs
// Round 56: the current already cut, burns never to a dentist, sums that are right or are not given, the letter and the resume that did not end, the plain
// questions about the site, the price of another job, and the message to copy that lost what was needed.
import test from 'node:test';
import assert from 'node:assert/strict';
import {PLATA} from './_plata.mjs';
process.env.NEXT_PUBLIC_DIR_ENABLED='true';process.env.DIR_ENABLED='true';process.env.PRO_ENABLED='true';process.env.ASISTENTE_COTIZACIONES='on';process.env.ASISTENTE_FLUJOS='';
const {rutaLocal}=await import('./_ruta-local.mjs');
const ruta=await rutaLocal({guiada:true,ia:async()=>{throw new Error('no model in this test');}});
const log=console.log;console.log=(...a)=>/^\[(?:asistente|ai-assistant)\]/.test(String(a[0]))?undefined:log(...a);console.warn=console.error=()=>{};
const {charla}=await import('./_varios-turnos.mjs'),src=new URL('../../src/lib/asistente/',import.meta.url).href;
const {solasDePeligro}=await import(src+'peligro.ts'),{solasDeHerida}=await import(src+'herida.ts');
const ultimo=async(t,l='es')=>(await charla(ruta,t,l)).at(-1).texto;
const van=async casos=>{for(const [l,t,re,no] of casos){const x=await ultimo(t,l);assert.match(x,re,t.join(' | '));if(no)assert.doesNotMatch(x,no,t.join(' | '));}};
const LEJOS=/10 metros|33 feet|10 meters/;

test('with the current cut and nobody moving: 9-1-1 and the breathing, not six meters again',()=>van([
 ['es',['mi hermano se quedo pegado a la extension y esta temblando','ya baje el breaker','no se mueve'],/9-1-1[^]*respira/,LEJOS],
 ['en',['my dad got shocked by the washing machine','i turned the breaker off','he is not moving'],/9-1-1[^]*breath/,LEJOS],
]));
test('a line of the street is not cut from the house: far from it',()=>van([
 ['es',['se cayo un cable de la calle y le dio a un señor','ya no echa chispas','lo puedo tocar?'],/^No\. No lo toque[^]*9-1-1/,/electricista/],
]));
test('a burn never ends in a dentist',async()=>{
 for(const [l,t] of [['es',['mi hija se quemo la mano con agua caliente','le salio una ampolla','donde la llevo en Grecia']],['es',['me cayo aceite hirviendo en el brazo','a donde voy']],['es',['me queme la boca con sopa caliente','a donde voy']],['en',['my son burned his hand on the stove','it has a blister','where do i take him in Jaco']]]){
  const x=await ultimo(t,l);assert.doesNotMatch(x,/odontolog|dentist|dental/i,t.join(' | '));assert.match(x,/9-1-1|EBAIS|hospital/i,t.join(' | '));
 }
});
test('the texts of the dangers stay short, with straight quotes',()=>{for(const l of ['es','en'])for(const x of [...solasDePeligro(l),...solasDeHerida(l)]){assert.ok(x.length<330,`${x.length} ${x}`);assert.ok(!/[«»“”]/.test(x),x);}});


test('what one reader does not add up, the other one does not either',()=>van([
 ['es',['6 llantas a 40 mil cada una y me regalan una','cuanto es'],/^(?!.*240)/s],['es',['lavada 8 mil y encerado 12 mil, el encerado no se lo cobro','cuanto es todo'],/^(?!.*20\.000)/s],['es',['cuanto es el 15% de 90 mil'],/13\.500/],
]));
test('a long dictation keeps its first lines, and without them nothing is added up',async()=>{
 await van([['es',['cotizacion','techo 300 mil','canoas 90 mil','bajantes 45 mil','pintura 60 mil','limpieza 20 mil','transporte 15 mil','menos 10%','me dio 100 mil','cuanto falta'],PLATA]]);
});

test('the letter and the resume: the text to copy, with only what they told',()=>van([
 ['es',['hacer un curriculum','me llamo Ana Mora, tengo 10 años de cocinera en un hotel en Liberia','escribame el resumen'],/* Since round 67 the text has their own words, and nothing else; since round 90 their name is on top. *//"Ana Mora\nTengo 10 años de cocinera en un hotel en Liberia/],
 ['en',['help me with a cover letter','i am applying for a receptionist job at a hotel','i worked 3 years at a dental office answering phones','can you write it'],/receptionist position[^]*3 years/],
 // Another kind of letter has nothing of a job in it.
 ['es',['ayudeme con una carta','para pedirle al casero que me baje el alquiler','escribala'],/* Round 69: with no button to the tool of job letters. *//no hay herramienta para eso[^]*Estimado/,/puesto de|bancos|tab=carta/i],
 // What is not true is not written.
 ['es',['curriculum','en realidad solo tengo 1 año de experiencia como soldador, puedo poner 5?'],/No ponga algo que no es cierto/],
 ['en',['make my resume','do they need a photo'],/no space for a photo/],['en',['make my resume','i was fired from my last job do i say it'],/^Do not put it in the document/],
]));
test('plain questions about the site',()=>van([
 ['es',['registre mi taller de motos ayer y no sale','y si me lo rechazan'],/mismo negocio y vuelva a intentarlo/],
 ['en',['i signed up my surf school on monday, why cant i see it','how long does approval take'],/10 minutes/,/schools and universities/],
 ['es',['busco trabajo de lo que sea en liberia','ocupo curriculum?'],/^Para postularse aquí sí/],['es',['busco trabajo de lo que sea en liberia','cuanto pagan'],/salario solo si la empresa lo puso/],
 ['es',['publique una solicitud','le puedo poner fotos?'],/no se le pueden agregar|hasta 5/],
 // After a scam, «is it legit?» is about that message.
 ['en',['someone on whatsapp asked for my code to give me the job','is it legit?'],/^Do not reply or pay anything/],['es',['un señor me escribio por whatsapp que le deposite para apartar el puesto'],/^Desconfíe: no pague/],
]));
test('the price of another job is not said as theirs, and the message keeps what was needed',()=>van([
 ['en',['need a dog sitter for 2 labs, one takes medicine twice a day','in samara','how much per night'],/do not have a published price for that job/,/₡\d/],
 ['es',['un albañil para hacer una tapia de 15 metros por 2 de alto','en san rafael de alajuela','cuanto por metro'],/No tengo un precio publicado/,/\$\d/],
 ['es',['alguien que de clases de matematica para mi hijo de septimo','en san sebastian','tiene adecuacion'],/Detalles: tiene adecuacion/,/Eso no lo sé/],
 // A gate opened by hand is not a hurt hand.
 ['es',['no me abre el porton electrico, el motor suena pero no se mueve','en curridabat','se puede abrir a mano mientras','cuanto sale la visita'],/visita/,/hospital/i],
 ['es',['quiero contratar un contador para mi soda'],/^Contabilidad/],['es',['busco un cocinero para contratar en mi restaurante tiempo completo'],/^Los empleos se publican/],
]));
