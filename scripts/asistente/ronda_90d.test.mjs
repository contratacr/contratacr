// node --test scripts/asistente/ronda_90d.test.mjs
// Round 90, fourth part: a plain question gets its answer, and it is read with what they were talking about.
import test from 'node:test';
import assert from 'node:assert/strict';
Object.assign(process.env,{NEXT_PUBLIC_DIR_ENABLED:'true',DIR_ENABLED:'true',PRO_ENABLED:'true',ASISTENTE_COTIZACIONES:'on',ASISTENTE_FLUJOS:''});
const {rutaLocal}=await import('./_ruta-local.mjs');
const ruta=await rutaLocal({guiada:true,ia:async()=>{throw Error('sin modelo');}});
const log=console.log;console.log=(...a)=>/^\[(?:asistente|ai-assistant)\]/.test(String(a[0]))?undefined:log(...a);
const {charla}=await import('./_varios-turnos.mjs');
const {preguntaConHilo}=await import('../../src/lib/asistente/pregunta-con-hilo.ts');
const ve=async(l,...pares)=>{const r=await charla(ruta,pares.map(x=>x[0]),l);pares.forEach(([x,re],i)=>re&&assert.match(r[i].texto,re,x));return r.map(x=>x.texto);};

test('the question is answered, and not only a list',async()=>{
 await ve('es',['me mudo a Orotina en febrero'],['que tengo que ver antes de contratar el camion',/tamaño del camión[^]*por escrito/]);
 await ve('en',['moving to Atenas next month'],['what should i ask before hiring movers',/size of the truck/]);
 await ve('es',['mis papas cumplen 50 de casados'],['queremos algo pequeño en Sarchi, unas 25 personas'],['que me falta pensar',/fecha y la hora[^]*comida/]);
 await ve('en',['how often do i change the filter on my under sink water filter',/the maker gives the time/],['ive never changed it',/change it now/]);
 await ve('es',['el pintor me pregunta si quiero mate o satinado',/disimula mejor/],['es para el cuarto de los niños',/conviene el satinado/]);
 await ve('en',["what's the difference between a handyman and a contractor",/small jobs[^]*whole job/],['i need a door moved 2 feet over',/more than a small repair[^]*Construction/]);
 const agua=await ve('en',['is tap water ok in monteverde',/not verified[^]*ASADA/]);assert.doesNotMatch(agua[0],/is safe/);
});
test('what they were talking about goes on in the second and the third message',async()=>{
 await ve('es',['la pila de lavar ropa se rajó',/Depende de la rajadura/],['se puede arreglar o hay que cambiarla',/precio de las dos cosas/],['quien hace eso en Turrialba',/^Construcción en Turrialba/]);
 await ve('es',['me dijeron que la pagina es solo para san jose',/todo Costa Rica/],['yo vivo en Upala',/también puede buscar ahí[^]*Upala/]);
 await ve('es',['el muchacho del cable dejo un hueco en la pared'],['quien lo tapa',/¿En qué lugar es\?/],['en Paraiso',/^Pintura en Paraíso/]);
 await ve('es',['busco donde den clases de ceramica en Heredia',/clases[^]*Arte y manualidades/],['para dos personas',/cantidad de personas/],['hay algo el sabado?',/por día/]);
 await ve('en',['i have to turn down a job offer politely',/decided not to accept it\. I wish/],['they were nice but the pay is too low',/decided not to accept/],['should i mention the money?',/optional/]);
 await ve('es',['como rechazo una oferta de empleo',/decidí no aceptarla/],['queda muy lejos de mi casa',/no aceptarla, porque el lugar me queda lejos/]);
 await ve('en',['im allergic to cats and the place i rented had one'],['how do i get rid of it, the fur i mean',/Vacuum/]);
 await ve('es',['voy a pedir brete en un vivero'],['se de podas y de injertos, aprendi con mi papa en la finca',/cuenta como experiencia/],['nunca he trabajado con patrono, eso lo pongo?',/No hace falta[^]*podas/]);
});
test('two that say another time, and another day: with a message to send',async()=>{
 await ve('en',['one roofer said 2 weeks and the other said 3 days',/may not include the same/],['for the same roof, who do i believe',/cannot tell you who to believe[^]*"Hello\./]);
 await ve('en',['i booked a guy for tuesday and he wants to come sunday instead'],['can i say no',/Sunday does not work for me\. Can we keep Tuesday/]);
 await ve('es',['el albañil quedó de venir el jueves y ahora dice que el sábado'],['puedo decirle que no?',/El sábado no me sirve\. ¿Podemos mantener el jueves/]);
});
test('in a quote, what the client asks is not a line, and the description is what they told',async()=>{
 const es=await ve('es',['cotizacion para don Rolando, limpiar canoas de una casa de dos pisos'],['65 mil todo'],['me pregunta que si le doy garantia, yo no doy'],['como le pongo la descripcion',/Puede poner: "Limpiar canoas de una casa de dos pisos\."/],['escribalo',/Limpiar canoas[^]*65 mil todo/]);
 for(const x of es.slice(3))assert.doesNotMatch(x,/no doy|me pregunta/i);
 // What they said yes to is so.
 assert.match((await ve('en',['i need to send a quote to a lady for moving her stuff, one trip'],['80 thousand colones'],['she asked if i take the stairs, 3rd floor, i said yes no extra']))[2],/take the stairs/);
});
test('without that thread it is not read here',()=>{
 for(const [l,x,antes] of [['en','can i say no',[]],['es','que me falta pensar',['busco un plomero']],['es','que le pregunto antes de contratarlo',['ocupo un electricista en Heredia']],['en','what should i check before hiring one?',['we need a babysitter']],['es','nunca he trabajado formal, que pongo en experiencia',[]],['es','busco pisos de ceramica en Heredia',[]],['en','how often should i change the oil filter',['my car']]])assert.equal(preguntaConHilo(x,antes,'',l),null,x);
});
