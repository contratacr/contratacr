// node --test scripts/asistente/ronda_62.test.mjs
// Round 62, all without a model: what is not so is not written, change and returned units, messages to collect, and five matters that a trade word took away.
import test from 'node:test';
import assert from 'node:assert/strict';
process.env.NEXT_PUBLIC_DIR_ENABLED='true';process.env.DIR_ENABLED='true';process.env.PRO_ENABLED='true';process.env.ASISTENTE_COTIZACIONES='on';process.env.ASISTENTE_FLUJOS='';
const {rutaLocal}=await import('./_ruta-local.mjs');const ruta=await rutaLocal({guiada:true});
const log=console.log;console.log=(...a)=>/^\[(?:asistente|ai-assistant)\]/.test(String(a[0]))?undefined:log(...a);console.warn=console.error=()=>{};
const {charla}=await import('./_varios-turnos.mjs');
const van=async casos=>{for(const [l,t,re,no] of casos){const x=(await charla(ruta,t,l)).at(-1).texto;assert.match(x,re,t.join(' | '));if(no)assert.doesNotMatch(x,no,t.join(' | '));}};

test('the time that was corrected is the one written',()=>van([
 ['es',['ayudeme con el curriculum','soy guarda','trabaje 4 años en un banco','mentira fueron 2','escribame el resumen'],/* Since round 67 the text has their own words, and nothing else. *//Trabajé 2 años en un banco/,/4 años/],
 ['es',['ayudeme con el curriculum','soy cajera','trabaje 3 años en un super','digo, 8 meses','escribame el resumen'],/8 meses/,/3 años/],
 ['es',['ayudeme con el curriculum','mi hermana trabajo 6 años en un call center','yo nunca','escribame el resumen'],/no le invento datos/,/6 años|call center/],
]));
test('what they said is not so is not put',()=>van([
 ['es',['hagame una carta para un puesto de mesera','nunca he sido mesera','ponga que si tengo experiencia'],/no lo pong[ao]/],
 ['en',['i need a cover letter for a driver job','say i have a clean record','actually i had two accidents'],/leave it out/],
 ['en',['i need a cover letter for a driver job','say i have a clean record','actually i had two accidents','what do i say'],/leave it out/],
 // What is true goes on as before.
 ['es',['hagame una carta para un puesto de mesera','ponga que tengo experiencia'],/Eso sirve para la carta/,/no lo pong[ao]/],
]));
test('change: what they gave less the total',()=>van([
 ['es',['son 7500 y me dan un billete de 20 mil'],/= ₡12\.500/],
 ['es',['le vendi 12 empanadas a mil y 6 refrescos a 800','me pago con 20 mil cuanto le doy de vuelto'],/₡20\.000 − ₡16\.800 = ₡3\.200/],
 ['en',['its 18 dollars and they paid me with a 50'],/\$50 − \$18 = \$32/],
 ['es',['son 9000 y me pago con 5 mil'],/no alcanza.*₡4\.000/s],
 ['es',['cuanto es el vuelto'],/Dígame los dos montos/],
 ['es',['cuanto devuelve hacienda'],/./,/[Vv]uelto/],
]));
test('fewer units, and another price for one line',()=>van([
 ['es',['ayudeme con una cotizacion','lavar 5 alfombras a 10 mil cada una','una no la lavo','cuanto queda'],/4 × ₡10\.000 = ₡40\.000/,/50\.000/],
 ['es',['ayudeme con una cotizacion','4 sillas a 20 mil cada una','2 mesas a 60 mil cada una','devolvieron 1 mesa'],/4 × ₡20\.000 \+ 1 × ₡60\.000 = ₡140\.000/],
 // Of which one is not said: it is not guessed.
 ['es',['ayudeme con una cotizacion','4 sillas a 20 mil cada una','2 mesas a 60 mil cada una','devolvieron 1','cuanto es'],/No se lo puedo sumar con seguridad/],
 ['es',['ayudeme con una cotizacion','pintar la fachada 220 mil','el porton 45 mil','mejor el porton en 50'],/₡220\.000 \+ ₡50\.000 = ₡270\.000/],
]));
test('amounts with no currency are asked, and then added up',()=>van([
 ['es',['ayudeme con una cotizacion','2 dias a 35 el dia','cuanto da'],/¿En qué moneda/,/35\.000|₡70/],
 ['es',['ayudeme con una cotizacion','2 dias a 35 el dia','cuanto da','miles de colones'],/2 × ₡35\.000 = ₡70\.000/],
 ['en',['help me with a quote','3 days at 120 a day plus 80 for materials','total please','dollars'],/3 × \$120 \+ \$80 = \$440/],
]));
test('a message to collect, with what they told and nothing else',()=>van([
 ['es',['un mensaje para un cliente que me debe 85 mil'],/"Hola\. .*Quedan pendientes ₡85\.000\./s],
 ['es',['como le cobro a un cliente que no me paga','me debe 140 mil desde noviembre'],/₡140\.000 desde noviembre/],
 ['es',['un mensaje para una clienta que me debe 60 mil','ya me dio 25'],/ya recibí ₡25\.000 y quedan pendientes ₡35\.000/],
 ['es',['un mensaje para un cliente que me debe 85 mil y me iba a pagar el viernes'],/Usted quedó en pagarme el viernes/],
 ['en',['how do i get a client to pay me','she owes me 200 dollars since october'],/\$200 is still pending since October/],
 ['en',['how do i get paid'],/./,/copy this one/],
]));
test('a resume that is open: the gap, the skills and where it was left',()=>van([
 ['es',['ayudeme con el curriculum','llevo 8 meses buscando trabajo'],/fechas reales/,/empleos en|Qué trabajo busca/],
 ['en',['help with my resume','i have been unemployed since march'],/real dates/],
 ['es',['ayudeme con el curriculum','no se que poner en habilidades'],/cuatro a seis/],
 ['es',['ayudeme con el curriculum','no se que poner en habilidades','soy chofer','deme ejemplos'],/Escoja solo las que sean ciertas/,/profesionales\//],
 ['en',['i started my resume last week','where is it'],/sign in with the same email/],
]));
test('damp on a wall: what it is, the risk, the bleach and who',()=>van([
 ['es',['me salio un hongo en la pared del cuarto'],/humedad/,/nfermer|médic/],
 ['es',['me salio un hongo en la pared del cuarto','se quita con cloro'],/nunca lo mezcle con amoníaco/],
 ['en',['there is black mold in my bathroom','who can fix it in escazu'],/Waterproofing in Escazú/],
 ['es',['me salio un hongo en las uñas'],/./,/fuga|filtración/],
 ['es',['quien quita la humedad en heredia'],/impermeabilización en Heredia/i],
]));
test('something to study is not a professional of it, and no length is made up',()=>van([
 ['es',['mi hija quiere estudiar enfermeria'],/centros educativos/,/Enfermería en/],
 ['es',['mi hija quiere estudiar enfermeria','cuantos años son'],/Depende del centro/,/\d+ años/],
 ['es',['mi hija quiere estudiar enfermeria','ella vive en perez zeledon','cuanto dura la carrera'],/Depende/,/¿En qué provincia/],
 ['es',['quiero estudiar ingles'],/Clases de inglés/],
]));
test('something broken by who works at home, and put out of a rented home',()=>van([
 ['en',['the cleaner broke a vase'],/what happened/,/Home cleaning in/],
 ['en',['the cleaner broke a vase','should she pay for it'],/I cannot decide that/],
 ['en',['the plumber broke my pipe and i need another one in heredia'],/Plumbing in Heredia/],
 ['en',['my landlord wants me out by the end of the month','is that allowed'],/lawyer has to confirm/],
 ['en',['my landlord wants me out by the end of the month','we never signed anything','who helps with this in tamarindo'],/Lawyers.*Tamarindo/],
 /* Round 79: it is said to the landlord. */['es',['mi casero no arregla el techo'],/le ayudo a escribirle/],
]));
test('who offers: work, cost, photo and zone, never jobs',()=>van([
 ['es',['soy fontanero','como hago para que me lleguen trabajos'],/Cree su perfil gratis/],
 ['es',['soy fontanero','como hago para que me lleguen trabajos','y eso cuesta'],/^No\. Buscar/],
 ['es',['soy fontanero','que foto pongo'],/reales de trabajos/,/Fotografía/],
 ['es',['soy fontanero','como hago para que me lleguen trabajos','y eso cuesta','tengo que poner mi cedula','que foto pongo','solo trabajo en puntarenas'],/marque Puntarenas/,/empleos/],
 ['es',['soy electricista','busco trabajo'],/Qué trabajo busca/],
]));
test('«a contractor» builds, and «now find me one» is of the trade they named',()=>van([
 ['es',['contratista en cartago'],/Construcción en Cartago/,/Abogad/],
 ['es',['contrato de alquiler'],/Abogados/],
 ['es',['hagame una lista de lo que ocupo preguntar a un contratista','es para una cocina','ahora si busqueme uno en santa ana'],/Construcción en Santa Ana/],
 ['en',['thinking about hiring a contractor'],/what to ask before hiring/,/jobs/],
 ['es',['hagame una lista de lo que ocupo preguntar a un contratista','y si se pasa del presupuesto'],/precio por escrito/,/cotizar/],
]));
test('no charge later, an «ok», and the request of the garden',()=>van([
 ['es',['estan cobrando comision ustedes','no me va a llegar un cobro despues'],/^No\. ContrataCR no le cobra/],
 ['es',['estan cobrando comision ustedes','bueno'],/aquí estoy/],
 ['es',['estan cobrando comision ustedes','bueno','entonces publico lo del jardin'],/publicar-solicitud/,/No pude responder/],
]));

// Seen in the reserved half, and corrected after it was measured.
test('years that are not of work are not experience, and those that are stay',()=>van([
 ['es',['quiero hacer mi curriculum','soy soldador','aprendi hace 2 años pero no he trabajado en eso','escribame el resumen'],/* What was left out is said. *//"Soy soldador\. Aprendí hace 2 años\."[^]*Tampoco lleva "no he trabajado en eso"/,/2 años de experiencia/],
 ['es',['ayudeme con el curriculum','soy niñera','cuide a unos gemelos de 3 años','escribame el resumen'],/Cuidé a unos gemelos de 3 años/,/3 años de experiencia/],
 ['en',['help with my resume','i am a nanny','i took care of a 4 year old','write the summary'],/I took care of a 4 year old/],
 ['en',['help with my resume','my last job was at a bakery for 6 months','can i say it was 2 years'],/Only if that is what you really worked/],
 ['en',['help with my resume','my last job was at a bakery for 6 months','can i say it was 2 years','write the summary'],/6 months/,/2 years/],
 ['es',['ayudeme con el curriculum','soy pintor','trabajo en eso hace 6 años','escribame el resumen'],/6 años/],
 ['es',['ayudeme con el curriculum','soy cajera','tengo mas de 5 años de experiencia','escribame el resumen'],/5 años/],
]));
test('and the other questions of the resume',()=>van([
 ['es',['estoy haciendo el curriculum','no me acuerdo de las fechas'],/solo el año/],
 ['es',['ayudeme con el curriculum','ocupo foto'],/No hace falta/,/Fotografía/],
 ['es',['ayudeme con el curriculum','ocupo foto','y donde lo descargo'],/Revisar y descargar/],
 ['en',['help me with my resume','i only had one job'],/^One is enough/],
 ['es',['ocupo foto para un pasaporte'],/fotografía/i],
]));
test('a neighbour that makes noise, and moving on Saturday',()=>van([
 ['es',['el perro del vecino ladra toda la noche'],/hablarlo con calma/,/veterinari/],
 ['es',['el perro del vecino ladra toda la noche','le escribo algo?'],/"Hola\. .*ruido/s],
 ['es',['me mudo el sabado y no tengo carro grande'],/Mudanzas/,/mecánica/i],
]));
