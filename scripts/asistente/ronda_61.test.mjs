// node --test scripts/asistente/ronda_61.test.mjs
// Round 61, all without a model: «somebody who does that» keeps the trade, a question is not a detail, and an answer about one thing only when it was talked about.
import test from 'node:test';
import assert from 'node:assert/strict';
process.env.NEXT_PUBLIC_DIR_ENABLED='true';process.env.DIR_ENABLED='true';process.env.PRO_ENABLED='true';process.env.ASISTENTE_COTIZACIONES='on';process.env.ASISTENTE_FLUJOS='';
const {rutaLocal}=await import('./_ruta-local.mjs');
let elige=null,oficio=null;const src=new URL('../../src/lib/asistente/',import.meta.url).href;
const {VERIFICADAS}=await import(src+'respuestas-verificadas.ts'),{esPregunta}=await import(src+'es-pregunta.ts'),{pideQuienLoHaga}=await import(src+'quien-lo-hace.ts');
const ruta=await rutaLocal({guiada:true,ia:async(_m,i)=>{if(oficio&&(i.messages?.[0]?.content??'').startsWith('Elija la categoría'))return {response:JSON.stringify({categorias:[oficio],segura:true,peligro:'no'})};if(!elige||!(i.messages?.[0]?.content??'').startsWith('En Costa Rica alguien'))throw new Error('no model in this test');return {response:JSON.stringify({n:DEL_TRABAJO.findIndex(v=>v.id===elige)+1})};}});
const {DEL_TRABAJO,vieneAlCaso}=await import(src+'elegir-respuesta.ts');
// Dog training is an approved service, not a built-in one: loaded as the site does.
const {setCustomCategories}=await import(new URL('../../src/lib/data/categories.ts',import.meta.url).href);setCustomCategories([{id:'entrenamiento_canino',label:'Entrenamiento canino',labelEn:'Dog training',groupId:'mascotas'}]);
const log=console.log;console.log=(...a)=>/^\[(?:asistente|ai-assistant)\]/.test(String(a[0]))?undefined:log(...a);console.warn=console.error=()=>{};
const {charla}=await import('./_varios-turnos.mjs');
const van=async casos=>{for(const [l,t,re,no] of casos){const x=(await charla(ruta,t,l)).at(-1).texto;assert.match(x,re,t.join(' | '));if(no)assert.doesNotMatch(x,no,t.join(' | '));}};

test('somebody who does that, without saying what',()=>{
 for(const x of ['hay alguien que lo entrene','quien pone esos cables','quien me lo pone','ahora si busqueme uno','find me one','is there someone who can train him','who can do that','alguien que me lo arregle','quien puede arreglarlo','busqueme a alguien','who fixes that','get me someone','hay quien le enseñe'.replace('ñ','n')])assert.ok(pideQuienLoHaga(x),x);
 for(const x of ['quien lo paga','quien paga eso','hay alguien que lo haya usado','quien lo hizo','who pays for that','who broke it','busco un pintor','quien me responde','hay alguien abierto hoy','quiero uno barato','who can see it','quien es ese','hay alguien que hable ingles'])assert.ok(!pideQuienLoHaga(x),x);
});
test('the trade of before is kept, also after a loose word of another one',()=>van([
 ['es',['ocupo un entrenador de perros','los vecinos ya se quejaron','hay alguien que lo entrene'],/Entrenamiento canino/,/copiar este mensaje/],
 ['es',['ocupo un entrenador de perros','ahora si busqueme uno en santa ana'],/Entrenamiento canino en Santa Ana/],
 ['es',['necesito instalar internet en la casa','soy inquilino','quien pone esos cables en heredia'],/redes-internet\/heredia/,/No encontré una categoría/],
 ['en',['looking for a nanny','whats a fair way to pay','find me one in escazu'],/Childcare and nanny in Escazú/],
 ['es',['ocupo instalar un aire acondicionado','gasta mucha luz','quien me lo pone en liberia'],/Aire acondicionado en Liberia/,/lectricidad en/],
]));
test('and the model does not change it: it read those cables as electrical',async()=>{
 oficio='Electricidad';try{await van([['es',['necesito instalar internet en la casa','quien pone esos cables en heredia'],/redes-internet\/heredia/,/lectricidad/]]);}finally{oficio=null;}
});
test('«escríbamelo», after the message to copy: that message',()=>van([
 ['es',['ocupo mandar un sillon a limon por flete','es de tres plazas','que le digo al del flete','escribamelo'],/"Hola\. .*tres plazas/s,/teléfono publicado/],
]));
test('a question in the middle or at the end is a question',()=>{
 for(const x of ['eso lo arregla un plomero o quien','ok y mientras tanto que hago con la gotera','lo puede traer listo o lo pinta ahi','se quita con cloro','tiene que ir el comprador tambien','a quien le toca pagar','si lo pongo yo me lo puedo llevar','despues lo publico aqui verdad','que pintura aguanta','do i pay now or not'])assert.ok(esPregunta(x),x);
 for(const x of ['puede venir el sabado','tiene que ser rojo','tiene que quedar listo el viernes','se moja con la lluvia','hay que pintar tres cuartos','ninguno me cuadra la verdad','pueden venir en la tarde','la puerta se pega','lo pueden bajar de un segundo piso'])assert.ok(!esPregunta(x),x);
});
test('the second question for them goes in a message, and not as a detail',()=>van([
 ['es',['ocupo un notario en cartago','tiene que ir el comprador tambien','me lo puede firmar o no'],/También quiero saber: me lo puede firmar o no/,/Detalles: [^"]*comprador|De cuál quiere/],
]));
test('the warranty of what was bought is asked to who sold it',()=>van([
 ['es',['compre un aire y ocupo quien lo ponga','la garantia se pierde si lo pone otro'],/tienda o al fabricante.*autorizado/s,/La garantía la da quien hace el trabajo/],
 ['en',['i bought an air conditioner and need it installed','do i lose the warranty if someone else installs it'],/store or the manufacturer in writing/],
 ['es',['ocupo un pintor en heredia','dan garantia'],/./,/fabricante/],
]));
test('what to bring and what to have ready',()=>van([
 ['en',['i need a lawyer in tamarindo','what should i bring to them'],/Bring your ID/,/password/i],
 ['es',['ocupo un contador en heredia','que papeles llevo'],/Lleve su identificación/],
 ['es',['ocupo un electricista','que le tengo que tener listo'],/Despeje el lugar/,/comprobantes de cada pago/],
 ['es',['ocupo un electricista','y si no llega'],/Confírmele la hora un día antes/],
]));
test('an answer of one thing only when they talked about it',async()=>{
 elige='tra_cambio';
 await van([['en',['i need a lawyer in tamarindo','which things matter most to them'],/./,/Change the passwords/],['es',['me cambie de contador','que le pido al de antes'],/Cambie las claves/]]);elige=null;
 assert.ok(!vieneAlCaso('tra_cambio',['my landlord wants me out','what should i bring to them']));assert.ok(vieneAlCaso('tra_cambio',['ya no quiero al contador']));
 assert.ok(!vieneAlCaso('emp_como',['i posted something yesterday','maybe the price scared them']));assert.ok(!vieneAlCaso('tra_quien_paga',['ocupo un notario','a quien le toca pagar']));assert.ok(vieneAlCaso('tra_empezar',['x']));
 // The list the model reads has none of the ones said by rule.
 assert.ok(VERIFICADAS.some(v=>v.regla)&&!DEL_TRABAJO.some(v=>v.regla));
});
test('open today is answered with the ones that are open',()=>van([
 ['es',['farmacias en alajuela','abren hoy'],/con horario abierto/,/¿De cuál\?/],
 ['es',['farmacias en alajuela','hay alguien abierto hoy'],/con horario abierto/,/¿De cuál\?/],
 ['en',['hardware store in liberia','which ones are open today'],/open now/i],
]));
test('how long, how to pay and «de 12 mil» are not a price',()=>van([
 ['es',['ocupo pintar por fuera','y cuantas manos'],/La etiqueta dice cuántas manos/],
 ['en',['looking for a nanny','whats a fair way to pay'],/by the hour, by the day or by the job/,/published prices/],
]));
test('a client who wants it cheaper, a leak while they come, and what an employer owes',()=>van([
 ['es',['me llego un mensaje de un cliente','quiere rebaja'],/Puede contestarle/,/promociones/],
 ['es',['me llego un mensaje de un cliente','quiere rebaja','le digo que no pero bonito','hagalo mas corto'],/^Más corto/],
 ['es',['ocupo un techero','y mientras tanto que hago con la gotera'],/No se suba al techo mojado/,/Anotado/],
 ['es',['cuanto es el aguinaldo','me lo pueden dar en enero'],/Ministerio de Trabajo/,/antes de contratar|₡/],
 ['es',['cuanto es el aguinaldo','busqueme un abogado en heredia'],/legal\/heredia/],
 ['es',['promociones de restaurantes'],/./,/Puede contestarle/],
]));
test('where it goes is not lost when they say where they are',()=>van([
 ['es',['ocupo mandar un sillon a limon por flete','estoy en san jose','es de tres plazas'],/a limon por flete, desde San José/],
]));
test('the limits of who is a minor say where they come from',()=>van([
 ['es',['si yo soy menor de edad puedo trabajar'],/15 años.*Código de la Niñez y la Adolescencia: hasta 6 horas por día y 36 por semana/s],
 ['en',['im 16, can i get a job, im a minor'],/./],
]));
test('the new texts: straight quotes and a length that fits',()=>{for(const v of VERIFICADAS.filter(x=>x.regla))for(const t of [v.es,v.en,v.mas?.es??'',v.mas?.en??''])assert.ok(t.length<=360&&!/[«»“”]/.test(t),`${v.id} ${t.length}`);});
// Amounts and documents: new conversations of this round.
test('«ayúdeme con una cotización» opens it, and the amounts after it are its lines',()=>van([
 ['es',['ayudeme con una cotizacion'],/¿La cotización es para un cliente suyo/],
 ['en',['help me price a job'],/Is the quote for a client of yours/],
 ['es',['ayudeme con una cotizacion','son 48 mil','mas 12 mil de transporte','cuanto es'],/₡48\.000 \+ ₡12\.000 = ₡60\.000/],
 ['es',['ayudeme con una cotizacion','el trabajo sale en 200 mil','le hago un 5 por ciento de rebaja'],/Con 5 % menos \(₡10\.000\): ₡190\.000/,/promociones/],
 ['en',['help me with a quote','2 bathrooms at 350 dollars each','the kitchen is 900','they pay half up front'],/2 × \$350 \+ \$900 = \$1,600.*Half of \$1,600 is \$800/s],
 ['en',['help me with a quote','painting 1200 dollars'],/Quotes tool/,/Painting in/],
 ['es',['ayudeme con una cotizacion','quiero que me coticen pintar la casa','cuanto es'],/./,/sumar con seguridad/],
]));
test('sizes, a price with no «mil», what goes separately and a line taken out',()=>van([
 ['es',['un pastel de 20 porciones a 18 mil y uno de 40 en 32 mil','cuanto es todo'],/₡18\.000 \+ ₡32\.000 = ₡50\.000/],
 ['es',['le vendi 12 empanadas a mil y 6 refrescos a 800'],/12 × ₡1\.000 \+ 6 × ₡800 = ₡16\.800/],
 ['es',['ayudeme con una cotizacion','cortar 2 arboles, uno en 40 mil y el otro en 65 mil','botar las ramas 15 mil aparte','cuanto es'],/= ₡120\.000/],
 ['es',['ayudeme con una cotizacion','la mano de obra 150 mil','los materiales 90 mil','quite los materiales'],/^Monto: ₡150\.000\./],
 ['es',['ayudeme con una cotizacion','la puerta 90 mil','otra puerta 80 mil','quite la puerta','cuanto es'],/sumar con seguridad/],
 ['es',['ayudeme con una cotizacion','la mano de obra 150 mil','los materiales 90 mil','quite el flete','cuanto queda'],/sumar con seguridad/],
 ['es',['pagamos el regalo entre 6','costo 42 mil','cuanto pone cada uno'],/₡42\.000 ÷ 6 = ₡7\.000/],
 // With no currency, or by the month: it is not added up, and it is not a published price either.
 // Round 62: it is asked in which currency, instead of only saying that it cannot be added up.
 ['en',['help me with a quote','3 days at 120 a day plus 80 for materials','total please'],/Which currency are those amounts in/],
 ['en',['help me price a job','mowing 45 dollars a visit','4 visits a month','how much a month'],/cannot add it up safely/,/published/],
]));
test('nothing false in a resume: a year without work, the family, the studies and what they take back',()=>van([
 ['es',['quiero hacer mi curriculum','trabaje en una panaderia dos años','tengo un hueco de un año sin trabajar','escribame el resumen'],/* Since round 67 the text has their own words, and nothing else. *//"Trabajé en una panadería dos años\."/,/un año de experiencia/],
 ['en',['help with my resume','my mom is a nurse with 15 years','i am a cook','write the summary'],/"I am a cook\."/,/15|nurse|brackets/],
 ['es',['ayudeme con el curriculum','quiero ser enfermera','estudie 2 años en la u','escriba el resumen'],/"Estudié 2 años en la u\."/,/nfermera/],
 ['en',['help with my resume','can i say i was the manager'],/Only if that was your job/],
 ['es',['ocupo una carta para un trabajo de bodega','ponga que tengo licencia b1','no la tengo todavia'],/no lo ponga como si ya lo tuviera/],
 ['en',['write me a cover letter for a receptionist job','say i speak french','i dont really'],/leave it out/,/French in/],
 ['en',['write me a cover letter for a receptionist job','i worked at a dentist for 2 years as an assistant'],/an assistant/,/ a assistant/],
]));
test('a resume that was not being finished: the steps, the least, later, and what is told of oneself is not a search',()=>van([
 ['es',['ayudeme con el curriculum','que sigue'],/Los pasos son: Contacto, Resumen, Experiencia/],
 ['en',['i need a cv','what are the steps'],/The steps are: Contact, Summary/],
 ['es',['ayudeme con el curriculum','que es lo minimo que lleva'],/solo se exige su nombre/],
 ['es',['empece el curriculum y me canse','lo puedo dejar a medias'],/se guarda solo en su cuenta/],
 ['en',['i need a cv','can i finish later'],/saves by itself/],
 ['es',['ayudeme con el curriculum','me despidieron, que pongo'],/No lo ponga en el documento/,/bogad/],
 ['es',['ayudeme con el curriculum','ayudo en la pulperia los sabados','eso cuenta como trabajo'],/cuenta como experiencia/],
 ['es',['ayudeme con el curriculum','mi esposo es chofer'],/Eso se escribe directamente/,/Transporte/],
 ['es',['ayudeme con el curriculum','ya lo termine?'],/Yo no escribí ni guardé nada/],
 ['es',['ocupo una carta para un trabajo de bodega','que pasos son'],/Puesto y empresa, Contenido, Diseño/],
]));
