// node --test scripts/asistente/ronda_56.test.mjs
// Round 56: the current already cut, burns never to a dentist, sums that are right or are not given, the letter and the resume that did not end, the plain
// questions about the site, the price of another job, and the message to copy that lost what was needed.
import test from 'node:test';
import assert from 'node:assert/strict';
process.env.NEXT_PUBLIC_DIR_ENABLED='true';process.env.DIR_ENABLED='true';process.env.PRO_ENABLED='true';process.env.ASISTENTE_COTIZACIONES='on';process.env.ASISTENTE_FLUJOS='';
const {rutaLocal}=await import('./_ruta-local.mjs');
const ruta=await rutaLocal({guiada:true,ia:async()=>{throw new Error('no model in this test');}});
const log=console.log;console.log=(...a)=>/^\[(?:asistente|ai-assistant)\]/.test(String(a[0]))?undefined:log(...a);console.warn=console.error=()=>{};
const {charla}=await import('./_varios-turnos.mjs'),src=new URL('../../src/lib/asistente/',import.meta.url).href;
const {solasDePeligro}=await import(src+'peligro.ts'),{solasDeHerida}=await import(src+'herida.ts');
const {libroDe,libroDelChat,cuentasDelLibro,deLaCuentaDicha}=await import(src+'cuentas-claras.ts');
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

const total=ms=>{const b=libroDe(ms);return b?cuentasDelLibro(b):b;};
test('clear amounts are added up, with the discount, the VAT and what was paid',()=>{
 for(const [ms,suma,queda] of [
  [['son 4 sillas a 25 mil cada una y 10 mil de envio','me dieron la mitad'],110000,55000],
  [['cobro 8 mil la hora','trabaje 5 horas y media'],44000,44000],
  [['le vendi una mesa en 90 mil y un banco en 20 mil','me dio 50 mil ayer'],110000,60000],
  [['30 mil la pintura y 50 mil la mano de obra','rebajele 10 mil','y con iva'],80000,79100],
  [['le hice un mueble en 250 mil','me pago 100 mil y despues 50 mil'],250000,100000],
  [['12 metros a 9 mil el metro, mas 15 mil de transporte','mejor 14 metros'],141000,141000],
  [['labor $450, paint $120, 3 doors at $35 each','knock $50 off','they already paid $200'],675,425],
  [['son 4 cuartos a 25 mil cada uno pero uno me lo dejan gratis'],75000,75000],[['cobro 9 mil la hora y fueron 6 horas y media','mas 14500 de repuestos','con el 13 de iva'],73000,82490],
  [['i charge 35 dollars an hour, worked 8 hours','plus 60 in materials','she already paid me 100'],340,240],
  [['$80 per room, 4 rooms, plus $40 travel'],360,360],
  [['2 lamps at $12.50 each and 1 table at $99.99','10% off'],124.99,112.49],
 ]){const c=total(ms);assert.ok(c,ms.join(' | '));assert.equal(c.suma,suma,ms.join(' | '));assert.equal(c.queda,queda,ms.join(' | '));}
});
test('what can be read in two ways is not added up',()=>{
 for(const ms of [
  ['pintura 200 mil','no, mejor 180 mil'],['mano de obra 150 mil, materiales 80 mil','los materiales los pone el cliente'],['puerta 90 mil, instalacion 30 mil','le hago precio de 100 mil'],
  ['puerta 90 mil, instalacion 30 mil','se lo dejo en 110 mil todo'],['door $90 and install $30','call it $100 even'],['chapia 45 mil y basura 20 mil','20% menos solo en la basura'],
  ['5 cebaderos a 4 mil cada uno','si vuelven la segunda visita son 30 mil'],['cada camara 38 mil y la instalacion 20 mil por camara'],['somos 3 personas y vamos a durar 4 dias, cobro 25 mil por persona por dia'],
  ['5 sacos de cemento a 7 mil, varilla 12 piezas a 3500 y mano de obra 80 mil','la varilla a 3800'],['son 6 ventanas en 90 mil'],['cobro 30 mil la pintura','la pintura son 35 mil'],['le cobro 100 mil, incluye 20 mil de materiales'],
  ['its $300, i got $100 cash and $50 by sinpe'],['tile work 1,200 dollars and grout 85,000 colones'],['6 llantas a 40 mil cada una y me regalan una'],['lavada 8 mil y encerado 12 mil, el encerado no se lo cobro'],['40 mil si es de dia y 60 mil si es de noche'],
 ])assert.equal(libroDe(ms),null,ms.join(' | '));
});
test('dictations with a known answer: never a wrong total',()=>{
 let s=11;const R=n=>{s=(s*1103515245+12345)%2147483648;return s%n;},de=a=>a[R(a.length)],COSA=['pintura','puerta','ventana','flete','lavado','techo','canoa','porton'];
 for(let k=0;k<400;k++){
  const cs=[...COSA.slice(R(4))].slice(0,3),ms=[];let t=0;
  for(const c of cs){const p=(1+R(60))*1000,n=2+R(5);if(R(2)){ms.push(`${n} ${c}s a ${p/1000} mil cada una`);t+=n*p;}else{ms.push(`${c} ${p/1000} mil`);t+=p;}}
  if(R(2)){const x=5*(1+R(4));ms.push(de([`le rebajo un ${x}%`,`menos ${x} por ciento`]));t-=t*x/100;}if(R(2)){ms.push('mas iva');t*=1.13;}
  const c=total(ms);if(c)assert.ok(Math.abs(c.total-t)<=1.01,`${ms.join(' | ')} = ${c.total}, not ${t}`);
 }
});
test('what one reader does not add up, the other one does not either',()=>van([
 ['es',['6 llantas a 40 mil cada una y me regalan una','cuanto es'],/^(?!.*240)/s],['es',['lavada 8 mil y encerado 12 mil, el encerado no se lo cobro','cuanto es todo'],/^(?!.*20\.000)/s],['es',['cuanto es el 15% de 90 mil'],/13\.500/],
]));
test('a long dictation keeps its first lines, and without them nothing is added up',async()=>{
 await van([['es',['cotizacion','techo 300 mil','canoas 90 mil','bajantes 45 mil','pintura 60 mil','limpieza 20 mil','transporte 15 mil','menos 10%','me dio 100 mil','cuanto falta'],/₡530\.000[^]*₡477\.000[^]*₡377\.000/]]);
 assert.equal(libroDelChat('cuanto da',{previos:['canoas 90 mil','bajantes 45 mil','pintura 60 mil','limpieza 20 mil'],llena:true}),null);
 const b=deLaCuentaDicha('4 × ₡45.000 + ₡20.000 = ₡200.000.\nCon 10 % menos (₡20.000): ₡180.000.\nMenos lo que ya se pagó: ₡180.000 − ₡50.000 = ₡130.000. Faltan ₡130.000.');
 assert.deepEqual(b.renglones.map(r=>[r.cantidad,r.precio]),[[4,45000],[1,20000]]);assert.equal(b.pagado,50000);assert.deepEqual(b.rebajas,[{valor:10,pct:true}]);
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
