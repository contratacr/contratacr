/**
 * ROUND 88 (27-Dec-2026), by the real route and with no model. With a document under way, what the person says of their own hours, transport, license,
 * languages or availability is a fact of it. A price that no guide has is said in one short sentence, never with an amount, and not twice in the same words.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {rutaLocal} from './_ruta-local.mjs';
import {charla} from './_varios-turnos.mjs';
import {PLATA} from './_plata.mjs';
Object.assign(process.env,{NEXT_PUBLIC_DIR_ENABLED:'true',DIR_ENABLED:'true',PRO_ENABLED:'true',ASISTENTE_COTIZACIONES:'on',ASISTENTE_FLUJOS:''});
const ruta=await rutaLocal({guiada:true,ia:async()=>{throw new Error('no model');}});
const {condicionPropia}=await import('../../src/lib/asistente/condicion-propia.ts');
const turnos=async(l,...t)=>(await charla(ruta,t,l)).map(x=>x.texto),ultima=async(l,...t)=>(await turnos(l,...t)).at(-1);
const CV={es:['quiero hacer mi currículum','trabajé 3 años en una soda'],en:['help me with my resume','I worked 3 years as a cashier']};
const CARTA={es:['quiero una carta de presentación','me llamo Luis Mora'],en:['I need a cover letter','my name is Ana Mora']};

test('their hours, transport, license and languages are a fact of the resume',async()=>{
 for(const [l,t,donde] of [
  ['es','puedo turnos de noche también','el resumen'],['es','tengo moto propia','el resumen'],['es','me puedo trasladar a donde sea','el resumen'],['es','solo puedo de lunes a viernes','el resumen'],
  ['es','tengo licencia B1','"Estudios y certificados"'],['es','hablo un poco de inglés','"Habilidades e idiomas"'],['es','puedo trabajar de noche y los fines de semana','el resumen'],
  ['en','I can work nights too','the summary'],['en','I have my own car','the summary'],['en','weekends are fine for me','the summary'],['en',"I have a driver's license",'"Education and certificates"'],['en','I speak a little spanish','"Skills and languages"'],
 ]){const x=await ultima(l,...CV[l],t);assert.ok(x.startsWith(l==='es'?`Va en ${donde}: "`:`It goes in ${donde}: "`),`${t}: ${x}`);}
 assert.match(await ultima('es',...CV.es,'solo puedo de lunes a viernes'),/"Solo puedo de lunes a viernes"/);
 // What they do have is put, not what they lack.
 assert.match(await ultima('es',...CV.es,'no tengo carro pero me muevo en bus'),/^Va en el resumen: "Me muevo en bus"/);
});
test('and of the letter and the quote',async()=>{
 for(const [l,t] of [['es','y puedo entrar ya mismo'],['es','los fines de semana también puedo'],['en','I can do night shifts too']])assert.match(await ultima(l,...CARTA[l],t),/^(?:Eso sirve para la carta: "|That helps in the letter: ")/,t);
 assert.match(await ultima('es','cotización para pintar una casa','para don Luis','puedo empezar el lunes'),PLATA);
 assert.match(await ultima('en','a quote for painting a house for my client','for Mr. Smith','I can start on Monday'),PLATA);
});
test('a question, a search, a job and an errand are not that',async()=>{
 for(const t of ['puedo mandarlo por whatsapp','puedo turnos de noche?','ocupo un taxi de noche','trabajo de noche en una bodega','I drive a truck for a bakery','tengo una cita el lunes','I have an interview on Monday','tengo el carro varado','no puedo trabajar de noche','trabajé 3 años de noche','ando en el bus'])assert.equal(condicionPropia(t),null,t);
 assert.match(await ultima('es',...CV.es,'ocupo un taxi de noche'),/^Transporte privado/);
 assert.match(await ultima('en',...CV.en,'I drive a truck for a bakery'),/^It goes in "Experience"/);
 // It listed cafés, for «soda» of two messages before.
 assert.doesNotMatch(await ultima('es',...CV.es,'tengo una cita el lunes'),/Sodas/);
});
test('asked whether it can be put, never a vacancy to post',async()=>{
 assert.match(await ultima('es',...CV.es,'puedo poner que trabajo de noche?'),/^Sí, si es cierto\./);
 assert.match(await ultima('en',...CV.en,'can I say that I speak french?'),/^Yes, if it is true\./);
 assert.doesNotMatch(await ultima('es',...CV.es,'puedo decir que hablo ingles aunque no'),/^Sí, si es cierto/);
});
test('the tool that does not open is a problem of the site, not a fact nor a hardware store',async()=>{
 for(const [l,...t] of [['es','no puedo abrir la herramienta'],['es',...CV.es,'no me abre la herramienta'],['en',...CV.en,"I can't open the tool"]])assert.match(await ultima(l,...t),/^(?:Recargue la página|Reload the page).*\/soporte/,t.at(-1));
});
const SIN=/(?:No tengo un precio publicado de|no hay precio publicado|Sin precio publicado de|I do not have a published price for|there is no published price|No published price for)/;
test('a price without a guide: said short, no amount, and one tap to ask for a quote or to see who does it',async()=>{
 for(const [l,t] of [['es','cuánto cobra un pintor'],['es','precio de instalar cámaras de seguridad'],['es','cuánto cuestan las clases de inglés'],['es','cuánto cuesta una tutoría de matemáticas'],['es','cuánto cobra un carpintero en Cartago'],['en','how much does a painter charge'],['en','cost of installing security cameras'],['en','how much are english lessons'],['en','how much does a welder charge']]){
  const x=await ultima(l,t);assert.match(x,SIN,t);assert.doesNotMatch(x,/₡|\$\s?\d/,t);assert.match(x,/\((?:Publicar solicitud|Post a request)\)/,t);assert.match(x,/\/profesionales\//,t);assert.ok(x.split(/(?<=\.) /).slice(0,2).join(' ').length<130,x);
 }
 // Vets take no requests: they are called.
 for(const [l,t] of [['es','cuánto vale una consulta veterinaria'],['es','cuánto cuesta desparasitar un perro'],['en','how much is a vet visit']]){const x=await ultima(l,t);assert.match(x,SIN,t);assert.match(x,/\/veterinarias\?/,t);assert.equal((x.match(/llame|call(?= )/gi)??[]).length,1,x);}
});
// Round 133: mechanics has a guide, with the oil change only. Brakes still have no amount, and the request is one tap away.
test('brakes, with a guide that does not have them: no amount, and one tap to ask for a quote',async()=>{
 for(const t of ['how much does it cost to fix the brakes','brakes repair cost']){const x=await ultima('en',t);assert.match(x,/I do not have a published price/,t);assert.doesNotMatch(x,/₡|\$\s?\d/,t);assert.match(x,/\(Post a request\)/,t);}
});
test('asked again in the same chat, it is not the same sentence, and the next trade is about its price too',async()=>{
 for(const [l,...t] of [['es','cuánto cobra un pintor','cuánto cobra un carpintero','cuánto cobra un soldador'],['es','cuánto cobra un carpintero en Cartago','y un herrero'],['en','how much does a welder charge','and a carpenter']]){
  const xs=await turnos(l,...t);for(const x of xs)assert.match(x,SIN,t.join(' | '));assert.equal(new Set(xs.map(x=>x.slice(0,12))).size,xs.length,xs.join('\n'));
 }
 assert.match((await turnos('es','cuánto cobra un carpintero en Cartago','y un herrero'))[1],/Herrería en Cartago/);
});
