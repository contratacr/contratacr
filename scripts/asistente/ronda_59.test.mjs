// node --test scripts/asistente/ronda_59.test.mjs
// Round 59: a discount is not taken from what was added after it, choking when it is already out, amounts said in other ways, and messages for one person.
import test from 'node:test';
import assert from 'node:assert/strict';
process.env.NEXT_PUBLIC_DIR_ENABLED='true';process.env.DIR_ENABLED='true';process.env.PRO_ENABLED='true';process.env.ASISTENTE_COTIZACIONES='on';process.env.ASISTENTE_FLUJOS='';
const {rutaLocal}=await import('./_ruta-local.mjs');
const ruta=await rutaLocal({guiada:true,ia:async()=>{throw new Error('no model in this test');}});
const log=console.log;console.log=(...a)=>/^\[(?:asistente|ai-assistant)\]/.test(String(a[0]))?undefined:log(...a);console.warn=console.error=()=>{};
const {charla}=await import('./_varios-turnos.mjs');
const van=async casos=>{for(const [l,t,re,no] of casos){const x=(await charla(ruta,t,l)).at(-1).texto;assert.match(x,re,t.join(' | '));if(no)assert.doesNotMatch(x,no,t.join(' | '));}};
const COT='ayudeme con una cotizacion';

test('a percent off is not taken from what was added after it, and it is said',()=>van([
 ['es',['le cobré 48 mil con 10 % menos, más 1000 del express, cuánto es'],/₡44\.200\. Lo que agregó después \(₡1\.000\) va sin rebaja; si la rebaja es sobre todo, son ₡44\.100/],
 ['es',['le cobro 48 mil y 1000 del express, con 10 % de descuento cuanto es'],/₡44\.100/,/agregó después/],
 ['es',[COT,'3 puertas a 45 mil cada una','con 10 % de descuento','la instalacion 20 mil','cuanto es'],/₡141\.500.*si la rebaja es sobre todo, son ₡139\.500/s],
 ['es',[COT,'3 puertas a 45 mil cada una','con 10 % de descuento','la instalacion 20 mil','el descuento es sobre todo'],/\(₡15\.500\): ₡139\.500/,/agregó después/],
 // Told before any line, it is of all of them.
 ['es',[COT,'con 10 % de descuento','3 puertas a 45 mil cada una','la instalacion 20 mil','cuanto es'],/₡139\.500/,/agregó después/],
 ['en',['help me price a job','3 windows at 85 dollars each','10% off','plus 40 dollars for delivery'],/\$269\.50\. What you added later \(\$40\) is not discounted.*\$265\.50/],
]));
test('choking and it is out: no more blows, what to watch and when to call',()=>van([
 ['es',['mi suegra se atraganto con un pedazo de carne','ya lo boto, y ahora'],/Ya no le dé golpes.*9-1-1 si le cuesta respirar.*médico.*tos que no se quita/s,/5 golpes/],
 ['es',['mi hijo se atragantó con una uva pero ya la escupió'],/Ya no le dé golpes/,/5 golpes/],
 ['es',['mi suegra se atraganto','ya lo boto','le doy agua'],/^No le dé agua ni comida por ahora/,/5 golpes|plomer/i],
 ['es',['mi suegra se atraganto','ya lo boto','la llevo al hospital?'],/^Sí, que la revise un médico/],
 ['en',['my dad is choking on a piece of steak','he coughed it up, now what'],/Stop the back blows.*9-1-1.*doctor/s,/5 firm/],
 // Not out, only a part, or choking again: the blows stay.
 ['es',['mi suegra se atraganto','no lo ha botado'],/5 golpes/],
 ['es',['mi suegra se atraganto','boto un poquito'],/5 golpes/],
 ['es',['mi suegra se atraganto','y si lo bota que hago'],/5 golpes/],
 ['es',['mi suegra se atraganto','ya lo boto','se volvio a atragantar'],/5 golpes/],
 ['en',['my dad is choking on a piece of steak','it came out','he cant breathe again'],/5 firm/],
 ['es',['mi suegra se atraganto','ya lo boto','busco un plomero en heredia'],/Fontanería en Heredia/],
]));
test('amounts said in other ways',()=>van([
 ['en',['four of us rented a van for 312 dollars'],/\$312 ÷ 4 = \$78/],
 ['en',['four of us rented a van for 312 dollars','how much each','gas was another 48','so now how much each'],/\$360 ÷ 4 = \$90/],
 ['es',['somos 5 y alquilamos una casa en 150 mil','la comida fueron otros 40 mil'],/₡190\.000 ÷ 5 = ₡38\.000/],
 ['es',['corte zacate en tres lotes, uno a 15 mil y los otros dos a 20','y la bota de basura 10 mil'],/₡15\.000 \+ 2 × ₡20\.000 \+ ₡10\.000 = ₡65\.000/],
 // Three plots and four prices: it is not added up.
 ['es',['corte zacate en tres lotes, uno a 15 mil y los otros tres a 20','cuanto es'],/./,/= ₡/],
 ['en',['help me price a job','3 windows at 85 dollars each and 2 doors at 140','whats the total','they want it cheaper, ill take off 35','and they pay a third up front'],/\$535 − \$35 = \$500.*A third of \$500 is \$166\.67, and then \$333\.33/s],
]));
test('to one person who already works for them: a message, never a job letter nor a list',()=>van([
 ['en',['write a note to my cleaner, dont come thursday','we have guests','say she can come saturday instead'],/ask you not to come thursday\. We have guests\. You can come saturday instead/,/letter tool|paragraphs/i],
 ['es',['necesito avisarle al señor del jardin que cambie el dia','que traiga la escalera'],/pedirle que cambie el dia\. Traiga la escalera/,/jardinería/i],
 ['es',['quiero escribirle al inquilino que ya se vence el contrato','es el 31 de enero','que me diga si sigue'],/contarle que ya se vence el contrato\. Es el 31 de enero\. Le pido que me diga si sigue/,/carta de presentación\. |párrafos/i],
 ['es',['necesito escribame algo para cobrarle a un cliente','que diga que ya le avise dos veces'],/Ya le avisé dos veces/],
 ['es',['necesito un jardinero que corte el zacate'],/Jardinería/,/Yo no envío/],
 ['en',['write a message to a cleaner, i need someone thursday'],/./,/ask you not/],
]));
// Since round 84 it has ads of the central valley too, so it has a typical price; «all from one area» is still tried in price-guides.test.mjs.
test('babysitting has a guide, with its typical price since its ads are of more than one area',()=>van([
 ['es',['cuanto cobra una niñera'],/Niñera por hora: de ₡2\.500 a ₡3\.900 por hora; el típico es ₡3\.000 \(20 fuentes\)/,/Todos son de/],
 ['es',['cuanto cobran por cortar el zacate'],/^No tengo un precio publicado solo de cortar el zacate.*₡20\.000/s],
 ['es',['cuanto cuesta el mantenimiento de un jardin'],/₡20\.000/,/No tengo/],
 ['es',['cuanto cuesta un corte de pelo'],/Corte de cabello de hombre: .*el típico es.*Corte de cabello de mujer: .*el típico es/s],
 ['en',['how much is a babysitter'],/Babysitter by the hour: ₡2,500 to ₡3,900 per hour; the typical price is ₡3,000 \(20 sources\)/,/all from/],
]));
