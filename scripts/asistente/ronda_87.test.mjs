/**
 * ROUND 87 (27-Dec-2026), by the real route and with no model. A question that waits for the answer («¿Qué le quiere decir?») has no general menu under it: it
 * took them out of the letter they were writing. With a resume, a letter or a quote under way, what goes under an answer is that document.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {rutaLocal} from './_ruta-local.mjs';
import {charla} from './_varios-turnos.mjs';
Object.assign(process.env,{NEXT_PUBLIC_DIR_ENABLED:'true',DIR_ENABLED:'true',PRO_ENABLED:'true',ASISTENTE_COTIZACIONES:'on',ASISTENTE_FLUJOS:''});
const ruta=await rutaLocal({guiada:true,ia:async()=>{throw new Error('no model');}});
const {esperaRespuesta}=await import('../../src/lib/asistente/salida.ts');
const turnos=async(l,...t)=>(await charla(ruta,t,l)).map(x=>x.texto);
const MENU=/→(?:\/en)?\/soporte/;

test('what waits for an answer has no other way out under it',async()=>{
 for(const [l,t] of [['es','una carta para la vecina'],['es','hágame una carta para el dueño del apartamento'],['en','write a letter to my neighbor'],['en','a letter to the owner of the house i rent']]){
  const [x]=await turnos(l,t);assert.match(x,/^(?:Claro\. ¿Qué le quiere decir\?|Sure\. What do you want to tell them\?)/,t);assert.doesNotMatch(x,/→|\(|\[/,t);
 }
 for(const x of ['¿Qué le quiere decir? Cuéntemelo en una frase.','Entendido. ¿En qué provincia o cantón?','Shall I write a message?'])assert.equal(esperaRespuesta(x),true,x);
 // The menu is the answer to these, and a question inside a text to copy is not for them.
 for(const x of ['No le entendí bien. ¿Es alguna de estas? Si no, dígamelo de otra forma.','Which of these is closest to what you need?','Le ayudo a encontrar servicios. ¿Qué necesita?','Puede copiar este: "Hola. ¿Puede venir mañana?"'])assert.equal(esperaRespuesta(x),false,x);
});
test('an answer that ends keeps its way out',async()=>{
 assert.match((await turnos('es','una carta para la vecina','el perro ladra toda la noche')).at(-1),MENU);
 assert.match((await turnos('es','quién ganó el partido de anoche?')).at(-1),MENU);
});
test('with a document under way, never the general menu',async()=>{
 for(const [l,ir,...t] of [
  ['es','/cotizar','Hacer una cotización','Necesito cambiar tres somas, la cédula es 1-0000-0000, el nombre es Carlos Mora, WhatsApp es 88888888, correo cliente arroba ejemplo.com'],
  ['es','tab=cv','quiero hacer mi currículum','me llamo Ana Mora','trabajé 3 años en una soda'],['es','/cotizar','cotización para pintar una casa','para don Luis','200 mil'],
  ['en','tab=cv','help me with my resume','I worked 3 years as a cashier','do i have to put where i worked?'],
 ]){const xs=await turnos(l,...t);for(const x of xs){assert.doesNotMatch(x,MENU,t.join(' | '));assert.ok(x.includes(ir),x);}}
 assert.match((await turnos('es','quiero hacer mi currículum','trabajé 3 años en una soda','busco un plomero en Heredia')).at(-1),/^Fontanería en Heredia/);
});
test('a name alone is not what the letter says, and what is already said to them is not told again',async()=>{
 const xs=await turnos('es','una carta para el dueño del apartamento','se llama don Gerardo Chinchilla','Le aviso que dejo el apartamento el 31 de enero');
 assert.match(xs[1],/¿Y qué le quiere decir\?/);assert.doesNotMatch(xs[1],MENU);assert.match(xs[2],/"Hola\. Le aviso que dejo el apartamento el 31 de enero\. Gracias\."/);
});
test('the only price of a guide is not given for a job of another size',async()=>{
 const x=(await turnos('en','my dog needs grooming, he is a big golden','we are in Escazu','how much roughly')).at(-1);assert.match(x,/^I do not have a published price for that job as you told it/);assert.doesNotMatch(x,/₡/);
});
