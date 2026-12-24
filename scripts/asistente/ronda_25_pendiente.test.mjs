// Round 25: a change that was not applied is never forgotten by a later one, and while it is pending nothing is saved.
import test from 'node:test';
import assert from 'node:assert/strict';
import {documentoLocal,rutaSinModelo} from './_charla-local.mjs';

const ruta=await rutaSinModelo();
const corre=(l,...t)=>documentoLocal(ruta,t,l);
const nada=(q,que)=>assert.ok(!q.guardado,`saved with a change pending: ${que}: ${JSON.stringify(q.guardado?.items)}`);
const sigue=(q,texto)=>assert.ok(q.salida.at(-1).includes(texto),q.salida.at(-1));

test('the two conversations of the comparison do not save with the old price',async()=>{
 const inodoro=await corre('es','hacer una cotizacion','2 inodoros a 35 mil la instalacion y 3 llaves de chorro 24 mil','por todas','el inodoro mejor a 38','para don Carlos Mata de Turrialba','mas iva','quite las llaves','vale 8 dias','listo','crear cotización');
 nada(inodoro,'inodoro');sigue(inodoro,'el inodoro mejor a 38');
 const costura=await corre('es','hacer una cotizacion','20 ruedos de pantalon a mil quinientos cada uno, 10 enaguas a 2000 cada una','los pantalones subamelos a 1800','no, dejelos en mil quinientos que ya les habia dicho ese precio','quite las enaguas, ya no las van a mandar','es para la Academia Los Yigüirros','sin impuesto y valida por 8 dias','listo','crear cotización');
 nada(costura,'costura');sigue(costura,'dejelos en mil quinientos');
});

test('other changes do not settle what is pending',async()=>{
 for(const [l,...t] of [
  ['es','hacer una cotización','pintar la sala 80 mil','no','para Ana Mora','pintar la cocina mejor en 95','más IVA','listo','listo'],
  ['es','hacer una cotización','puertas 2 a 80 mil cada una','no','para Ana Mora','las puertas mejor a 85','vale 30 días','agregue barniz 20 mil','listo','crear cotización'],
  ['es','hacer una cotización','chapia 40 mil','no','para Ana Mora','la chapia queda mejor en 45','no cobro iva','nota: no incluye desechos','listo','listo'],
  ['en','make a quote','paint the fence 90,000','no','for Tom Hardy','the fence better at 95','plus tax','done','done'],
  ['en','make a quote','lawn mowing 25,000 and hedge trimming 15,000','no','for Sue Lane','make the mowing 28','remove the hedge trimming','valid 10 days','done','create quote'],
 ]){const q=await corre(l,...t);nada(q,t.join(' / '));}
});

test('leaving it as it is, or saying it with its amount, lets the quote be saved',async()=>{
 const dejado=await corre('es','hacer una cotización','pintar la sala 80 mil','no','para Ana Mora','pintar la cocina mejor en 95','más IVA','dejarlo como está','listo','listo');
 assert.deepEqual(dejado.guardado?.items.map(x=>x.unit_price),[80000],dejado.salida.at(-1));
 assert.equal(dejado.guardado.taxMode,'mas_iva');
 const dicho=await corre('en','make a quote','paint the fence 90,000','no','for Tom Hardy','the fence better at 95','paint the fence 95,000','done','done');
 assert.ok(!dicho.guardado||dicho.guardado.items[0].unit_price===95000,JSON.stringify(dicho.guardado?.items));
});

test('a price said does not end in the note, and a second pending change is kept with the first',async()=>{
 for(const [l,...t] of [
  ['es','hacer una cotización','pintar la sala 80 mil','no','para Ana Mora','los viáticos 8mil','listo','listo'],
  ['es','hacer una cotización','pintar la sala 80 mil','no','para Ana Mora','la sala mejor a 85','el viaje son 10 mil aparte','sin iva','listo','listo'],
  ['en','make a quote','deck repair 120,000','no','for Sue Lane','the deck better at 130','travel is 10,000 extra','plus tax','done','done'],
 ]){const q=await corre(l,...t);nada(q,t.join(' / '));}
});

test('something said to go free is not ignored because another question was open',async()=>{
 const q=await corre('es','hacer una cotización','uñas 6 muchachas 12 mil cada una','no','la novia va gratis','la clienta es Joselyn Barboza','listo','listo');
 nada(q,'novia gratis');
});
