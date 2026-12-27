// node --test scripts/asistente/ronda_55.test.mjs
// Round 55: stuck to the current, water swallowed, a stroke in other words; the amounts they dictate; what is not true does not go in a document;
// the message to copy keeps what matters; prices by the unit they ask; words in passing; the plain questions about one's own profile.
import test from 'node:test';
import assert from 'node:assert/strict';
process.env.NEXT_PUBLIC_DIR_ENABLED='true';process.env.DIR_ENABLED='true';process.env.PRO_ENABLED='true';process.env.ASISTENTE_COTIZACIONES='on';process.env.ASISTENTE_FLUJOS='';
const {rutaLocal}=await import('./_ruta-local.mjs');
const ruta=await rutaLocal({guiada:true,ia:async()=>{throw new Error('no model in this test');}});
const log=console.log;console.log=(...a)=>/^\[(?:asistente|ai-assistant)\]/.test(String(a[0]))?undefined:log(...a);console.warn=console.error=()=>{};
const {charla}=await import('./_varios-turnos.mjs'),src=new URL('../../src/lib/asistente/',import.meta.url).href;
const {solasDePeligro}=await import(src+'peligro.ts');
const {renglonesDe,cuentaDe}=await import(src+'documento-y-montos.ts'),{loContado,conOtraCantidad,borradorDicho}=await import(src+'dato-del-trabajo.ts'),{sobreMiCuenta,masOMenos}=await import(src+'cuenta-y-perfil.ts'),{medidaPedida}=await import(src+'tools/general/ver_precios.ts');
const ultimo=async(t,l='es')=>(await charla(ruta,t,l)).at(-1).texto;
const van=async casos=>{for(const [l,t,re,no] of casos){const x=await ultimo(t,l);assert.match(x,re,t.join(' | '));if(no)assert.doesNotMatch(x,no,t.join(' | '));}};

test('stuck to the current: cut the power, never touch, in both languages',()=>van([
 ['es',['mi hermano se quedo pegado a la extension y esta temblando'],/9-1-1/],
 ['es',['mi hermano se quedo pegado a la extension y esta temblando','como lo quito?'],/^Primero corte la corriente.*nunca con las manos/s],
 ['es',['mi hermano se quedo pegado a la extension y esta temblando','lo jalo de la camisa?'],/No la toque mientras siga en contacto con la corriente, ni la jale de la ropa.*corte la electricidad/s],
 ['en',['my wife is stuck to the toaster cord and cant let go','how do i get her loose'],/^Cut the power first.*never with your hands/s],
 ['es',['mi papa estaba soldando y le dio un corrientazo, no reacciona','ya desconecte la maquina','lo puedo tocar ya?'],/^Solo si está seguro de que la corriente está cortada/,/Primero corte/],
]));
test('taken out of the water and throwing up: breathing first, on the side, 9-1-1',()=>van([
 ['es',['sacamos al bebe de la piscina y esta vomitando agua'],/9-1-1.*Vea si respira.*de lado/s,/apriete la panza para/],
 ['en',['my son was underwater in the tub, we got him out and he is throwing up'],/9-1-1.*breathing.*on their side/s],
]));
test('a stroke told with other words, and what only looks like one',async()=>{
 await van([
  ['es',['mi suegra de repente no le entiendo lo que habla'],/9-1-1.*derrame/s],
  ['en',['my dad woke up and his face is drooping on one side'],/9-1-1.*stroke/s],
  ['es',['mi abuelo esta hablando trabado y no puede levantar el brazo','toma pastillas de la presion se la doy?'],/^No\. No le dé ninguna medicina ahora/],
 ]);
 for(const x of ['mi papá amaneció con el pie hinchado y colorado, no aguanta pararse','ella se torcio el tobillo ahorita y no puede caminar'])assert.doesNotMatch(await ultimo([x]),/derrame/,x);
});
test('safety texts stay short, alone and with no other number',()=>{for(const l of ['es','en'])for(const x of solasDePeligro(l)){assert.ok(x.length<330,`${x.length}: ${x}`);assert.doesNotMatch(x.replace(/9-1-1/g,''),/\b\d{3,}\b/);assert.doesNotMatch(x,/[«»“”]/);}});

test('the lines of a quote: only what can be read one way',()=>{
 const r=x=>{const c=renglonesDe(x);return c&&c!=='duda'?c.renglones.map(y=>`${y.cantidad}x${y.precio}`).join('+'):c;};
 for(const [x,y] of [['5 lamparas a 8 mil y 30 mil de mano de obra','5x8000+1x30000'],['3 doors at 40,000 each and 25,000 labor','3x40000+1x25000'],['le quiero cobrar 250 mil a un señor','1x250000'],['2 inodoros por 70 mil','1x70000'],
  // Each one or all of them, nobody knows; a number that belongs to no line; a discount in colones; a price per metre with no metres.
  ['3 bajantes en 45 mil','duda'],['3 portones, cada uno a 210 mil','duda'],['gate $1,200, bars for 6 windows, she found 2 more','duda'],['rebajele 5 mil al total','duda'],['4500 colones el metro','duda'],
  // A phone, an ID or how long it is valid are not amounts.
  ['es para Ana Rojas, 8888 1234',null],['vale 15 dias',null]])assert.equal(r(x),y,x);
});
test('the sum is given when they ask, with the operation, and never of what is in doubt',()=>{
 const da=(t,p=[],s=false,l='es')=>{const c=cuentaDe(t,p,l,s);return c&&c!=='duda'?c.texto.replace(/\n/g,' '):c;},base=['5 lamparas a 8 mil y 30 mil de mano de obra'];
 assert.match(da('cuanto seria todo',base),/5 × ₡8\.000 \+ ₡30\.000 = ₡70\.000/);assert.match(da('y con impuesto?',base),/₡9\.100\): ₡79\.100/);
 assert.match(da('me equivoque eran 6',base,true),/= ₡78\.000/);assert.match(da('y con un 10% de descuento cuanto queda',base),/₡63\.000/);assert.match(da('y la mitad por adelantado?',base),/₡35\.000/);
 assert.match(da('cuanto es 180 mil mas iva'),/₡203\.400/);assert.match(da('cuanto es el 20% de 150 mil'),/₡30\.000/);assert.match(da('whats 13% of 85000',[],false,'en'),/₡11,050/);
 // Dictated and not asked; the tax not charged or already in the price; a line in doubt.
 for(const t of ['mas iva','con un 10% de descuento','incluya el iva','sin iva','el iva ya va incluido','no lleva iva'])assert.equal(da(t,base),null,t);
 for(const p of [[...base,'quite la mano de obra'],[...base,'rebajele 5 mil'],[...base,'las puertas son 8'],['3 bajantes en 45 mil']])assert.equal(da('cuanto es el total',p),'duda',p.join(' | '));
});
test('a document: nothing is written nor saved here, and what is not true is not put',()=>van([
 ['es',['necesito cotizarle a un cliente 5 lamparas a 8 mil y 30 mil de mano de obra','cuanto seria todo','ya la guardo?'],/^No\. Yo no escribí ni guardé nada.*\/cotizar/s],
 ['es',['necesito cotizarle a un cliente 5 lamparas a 8 mil y 30 mil de mano de obra','cuanto seria todo'],/₡70\.000.*aquí no los anoto ni los guardo.*\/cotizar/s],
 ['es',['hagame el cv','ponga que soy bachiller pero no termine'],/^No ponga algo que no es cierto.*secundaria incompleta/s],
 ['es',['quiero una carta de presentacion','diga que tengo 8 años de experiencia pero son 2'],/^No ponga algo que no es cierto.*años reales/s],
 ['en',['i need a resume','put that i speak french even though i dont'],/^Do not put something that is not true.*level you really have/s],
 ['es',['hagame el cv','no tengo experiencia que pongo'],/^Ponga lo que sí tiene/],
 ['en',['i need a resume','do i need to put my id number'],/^There is no need: do not put it/],
 ['es',['necesito una constancia de trabajo para un empleado'],/la escribe y la firma quien da la referencia/],
 ['es',['le quiero cobrar 250 mil a un señor por un porton'],/herramienta Cotizaciones/,/Herrería/],
]));
test('the quote somebody gave them: no judgement of the price, and how to pay',()=>van([
 ['es',['me cotizaron 400 mil por pintar una casa, es mucho?'],/^No le puedo decir si ₡400\.000 es mucho.*compare con otras dos/s],
 ['en',['someone quoted me 600 dollars to fix a roof, is that too much','he wants 80 percent up front'],/^80% before starting is risky/],
 ['es',['me cotizaron 400 mil por pintar una casa, es mucho?','que deberia traer la cotizacion'],/^Que diga por escrito/],
]));

test('the message to copy keeps the problem, the brand, how many, and what is denied',async()=>{
 await van([
  ['es',['se me dañó el televisor samsung, se oye pero no se ve','en heredia','que le pongo en el mensaje'],/Detalles: se me dañó el televisor samsung, se oye pero no se ve\. /],
  ['es',['no me llega el internet al segundo piso','en alajuela','deme el mensaje'],/no me llega el internet al segundo piso/],
  ['es',['busco salon de eventos para 60 personas en heredia','somos 75 al final','que les escribo?'],/para 75 personas/,/60|somos 75/],
  ['es',['busco taxi para 7 personas a la playa','de heredia a jaco','que le mando'],/7 personas.*de heredia a jaco/],
  ['en',['my dishwasher bosch leaks when it drains','in heredia','write me the message'],/bosch leaks when it drains/],
  ['es',['busco pintor en heredia','mejor un electricista en heredia','son 4 lamparas','que les pongo'],/electricidad en Heredia.*son 4 lamparas/s,/pintor|mejor un/],
  ['es',['tengo una fuga en el baño en heredia','ya cerre la llave'],/ya cerre la llave/,/Cerrajería/],
 ]);
 // Their own phone, a document and a zone that is another one now do not go to a stranger.
 assert.deepEqual(loContado(['se me daño la refri whirlpool','en santa ana','soy Ana, 8888 1234','ocupo un curriculum tambien'],{que:'reparación de electrodomésticos',lugar:'Santa Ana',ya:[],deOtra:()=>false}),['se me daño la refri whirlpool']);
 assert.deepEqual(conOtraCantidad(['Busco comida para 60 personas. '],'son 4 mesas'),{textos:['Busco comida para 60 personas. '],cambio:false});
 assert.equal(borradorDicho(['Puede copiar: "Hola. Necesito esto: pintura en Heredia. Detalles: son 3 cuartos; la pared es de ma']).detalles.length,1);
});
test('a price in the unit they ask, or that there is none',async()=>{
 await van([
  ['es',['ocupo alguien que me corte el zacate en heredia','cuanto cobran por hora'],/^No tengo un precio publicado por hora de eso.*por visita/s],
  ['es',['electricista en heredia','cuanto cobran por hora'],/por hora/,/No tengo un precio publicado por hora/],
  ['en',['personal trainer in heredia','how much per month'],/^I have no published price per month/],
  ['es',['cuanto cobran por chapear un lote'],/^No tengo un precio publicado solo de cortar el zacate/],
  ['es',['cuanto cobra un plomero por destapar un inodoro'],/Destaqueo de una tubería/],
  ['es',['cuanto cobra un plomero por destapar un inodoro','cuanto mas o menos'],/^Lo más aproximado que tengo.*₡25\.000/s],
  ['es',['ocupo mecanico a domicilio en heredia','cuanto cobran la visita','y el cambio de aceite'],/Cambio de aceite de un carro/],
 ]);
 assert.equal(medidaPedida('cuanto cobran por dia')?.u,'dia');assert.equal(medidaPedida('ocupo que venga una vez por semana a limpiar la casa'),null);assert.equal(masOMenos('cuanto mas o menos','No tengo ese precio.','es'),null);
});
test('a word in passing does not take the search away',()=>van([
 ['es',['ocupo un plomero en heredia por la iglesia'],/^Fontanería en Heredia/],
 ['es',['busco una escuela en heredia'],/escuelas/],
 ['es',['hola quiero que me contraten'],/empleos/,/legales/],
 ['es',['hola necesito trabajo'],/empleos/],
 ['es',['antes tenian aqui una señora que cosia'],/^Costura/],
 ['es',['no llega la señal del cel a mi casa en alajuela'],/^Redes e internet/],
 ['es',['soy fontanero','en heredia'],/zonas donde trabaja/,/^Fontanería/],
]));
test('the plain questions about their own profile',async()=>{
 const de=(t,antes=[],dichos=[],lista=false)=>sobreMiCuenta(t,{antes,dichos,lista});
 for(const [t,k] of [['cuanto duran en aprobarme el perfil','perfil_aprobacion'],['how long until my profile is approved','perfil_aprobacion'],['mi negocio todavia no sale, cuanto tarda','negocio_pendiente'],['como activo mi cuenta otra vez','perfil_reactivar'],['i want my account back, i deactivated it','perfil_reactivar'],['puedo poner dos numeros de telefono en el perfil','perfil_dos_numeros'],
  ['cuanto duran en pintar una casa',null],['se me desactivo la alarma',null],['cuanto tarda el prestamo del banco',null],['me arreglan dos telefonos',null],['me hackearon la cuenta como la recupero',null]])assert.equal(de(t),k,t);
 await van([['es',['cuanto duran en aprobarme el perfil','me avisan?'],/^Búsquese en Profesionales/],['es',['la desactive hace un mes'],/^Inicie sesión con el mismo correo/]]);
});
