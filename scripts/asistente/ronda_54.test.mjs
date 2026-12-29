// node --test scripts/asistente/ronda_54.test.mjs
// Round 54: who breathes is never pressed on the chest, one answer for each question, pest control with a baby, «that one», their own words in the message.
import test from 'node:test';
import assert from 'node:assert/strict';
process.env.NEXT_PUBLIC_DIR_ENABLED='true';process.env.DIR_ENABLED='true';process.env.PRO_ENABLED='true';process.env.ASISTENTE_COTIZACIONES='on';process.env.ASISTENTE_FLUJOS='';
const {rutaLocal}=await import('./_ruta-local.mjs');
const ruta=await rutaLocal({guiada:true,ia:async()=>{throw new Error('no model in this test');}});
const log=console.log;console.log=(...a)=>/^\[(?:asistente|ai-assistant)\]/.test(String(a[0]))?undefined:log(...a);console.warn=console.error=()=>{};
const {charla}=await import('./_varios-turnos.mjs'),src=new URL('../../src/lib/asistente/',import.meta.url).href;
const {solasDePeligro}=await import(src+'peligro.ts'),{conSusPalabras}=await import(src+'dato-del-trabajo.ts'),{pideColgar}=await import(src+'del-pedido.ts');
const todos=async(t,l='es')=>(await charla(ruta,t,l)).map(x=>x.texto),ultimo=async(t,l='es')=>(await todos(t,l)).at(-1);
const van=async casos=>{for(const [l,t,re,no] of casos){const x=await ultimo(t,l);assert.match(x,re,t.join(' | '));if(no)assert.doesNotMatch(x,no,t.join(' | '));}};
const distintas=async(t,l='es')=>{const xs=await todos(t,l);assert.equal(new Set(xs).size,xs.length,t.join(' | '));for(const x of xs)assert.doesNotMatch(x,/No le entendí|I did not quite|Empecemos por|Let us start/,t.join(' | '));};

test('who breathes and does not wake up: on the side, and never compressions',()=>van([
 ['es',['mi tia se desmayo pero respira'],/no le presione el pecho: póngala de lado/,/30 compresiones/],
 ['es',['mi tia se desmayo pero respira','le hago rcp?'],/^No\. Mientras respire, no le presione el pecho.*de lado/s,/30 compresiones/],
 ['es',['mi tia se desmayo pero respira','en paraiso'],/de lado y sin presionarle el pecho/,/le guían para presionar/],
 ['es',['mi tia se desmayo pero respira','la pongo boca arriba?'],/^No, de lado/],
 ['es',['la abuela no contesta pero le sube y baja el pecho'],/de lado/],
 ['en',['my brother is breathing but unresponsive','should i do cpr'],/^No\. While they are breathing, do not press on the chest/,/30 hard/],
 ['es',['mi papa tuvo un derrame, respira pero no contesta'],/derrame.*de lado.*no le presione el pecho/s],
 ['es',['mi compañero se cayo del andamio y no despierta, pero respira','le hago rcp'],/^No\..*Tampoco la mueva/s,/de lado/],
 ['es',['mi hermano agarro un cable pelado y no lo suelta','respira, le presiono el pecho?'],/^No\..*Cuando ya no toque la corriente/s],
 // And who does not breathe is still pressed on the chest.
 ['es',['mi tia se desmayo pero respira','ya no respira','le presiono el pecho?'],/30 compresiones/],
 ['es',['mi papa se cayo y no responde ni respira','le hago rcp'],/30 compresiones|si no respira/i],
 ['en',['my dad passed out, his chest is going up and down','he is gasping every few seconds'],/not normal breathing.*9-1-1/s],
]));
test('safety texts stay short and with no other number',()=>{for(const l of ['es','en'])for(const x of solasDePeligro(l)){assert.ok(x.length<=360,`${x.length}: ${x}`);assert.doesNotMatch(x.replace(/9-1-1/g,''),/\b\d{3,}\b/);}});
test('more ways to tell a shock, and what is asked afterwards',async()=>{await van([
 ['es',['mi primo esta pegado a la corriente'],/9-1-1/],['es',['un señor toco el cable de la bomba de agua y no se suelta'],/9-1-1/],
 ['es',['ocupo electricista, el cable está pegado a la pared'],/Electricidad/,/9-1-1/],['es',['la refri dio una descarga y no enfria'],/electrodomésticos/],
]);await distintas(['mi nieta recibió una descarga de la ducha pero ya está bien','la llevo al hospital?','en Turrialba','puede comer algo','la dejo dormir?']);});
test('a different answer for each question about their account',async()=>{
 await distintas(['oculte mi perfil','que pasa con mis reseñas?','y los chats?','como lo activo otra vez','cuanto tiempo puede estar asi?']);
 await distintas(['i hid my profile','do i lose my reviews','how do i turn it back on'],'en');
 await distintas(['como cambio el telefono de mi perfil','se pierden los mensajes viejos?','y mis fotos?']);
 await distintas(['ustedes cobran?','entonces cobran un porcentaje?','y de que viven?','los profesionales pagan?']);
 await van([['es',['como elimino mi cuenta','si la borro se pierden las reseñas?'],/se borran|elimina/i,/se conservan/],['en',['how do i reactivate my account'],/Sign in with the same email/],['es',['me deshabilitaron la cuenta','como la reactivo'],/soporte/i],['es',['como borro mi cuenta','se borran mis reseñas?'],/borr/,/vuelven a salir/],
  ['es',['busco fotografo en heredia','y fotos de bodas?'],/^(?!.*misma cuenta)/s],['en',['who pays for the site?'],/funded I do not know/]]);
});
test('pest control with a baby or a pet',()=>van([
 ['es',['fumigacion en alajuela','tengo un bebe'],/el bebé no esté en las partes tratadas/,/Pediatría/],['es',['fumigacion en alajuela','tengo un bebe','y dos gatos'],/^Lo mismo con las mascotas/],
 ['es',['fumigacion en alajuela','cuanto rato hay que estar afuera'],/etiqueta.*antes de entrar/s],['en',['pest control in heredia','im in alajuela, i dont want poison'],/./,/treated areas/],['en',['pest control in heredia','is it safe for my toddler'],/keep the children out/],
 ['es',['fumigacion en alajuela','busco pediatra para mi bebe'],/pediatr/i,/partes tratadas/],['es',['busco pintor en heredia','tengo un bebe'],/./,/partes tratadas/],
 ['es',['busco veterinaria en heredia','es un cachorro de 2 meses'],/Cuénteselo al llamar/],['es',['busco veterinaria en heredia','a esa edad ya se la ponen?'],/cartilla/],
]));
test('a condition is said, never ignored',()=>van([
 ['en',['mobile mechanic that comes to my house in escazu'],/come to your home/],['es',['ocupo electricista urgente en heredia ya es de noche'],/si cobran más por la hora/],['es',['me urge un cerrajero'],/^Si es urgente/],['es',['una cafeteria que abra a las 6 de la mañana en heredia'],/por hora/],
 ['es',['la panaderia hace envios?'],/a domicilio/],['es',['busco pintor en heredia'],/Pintura/,/urgente|van a su casa|por hora/],
 ['en',['i need a handyman','in jaco'],/In Jacó/],
]));
test('hanging something is one trade, in the place they said',()=>{
 assert.deepEqual(pideColgar('i need a handyman to hang a mirror in tamarindo',[])?.lugar.split(',')[0],'Tamarindo');assert.match(pideColgar('hang a tv on the wall',['i need a handyman','in jaco'])?.lugar??'',/Jacó/);
 for(const x of ['busco tienda de espejos','quiero comprar un tv','how do i hang a mirror','trabajo de instalar muebles'])assert.equal(pideColgar(x,[]),null,x);
});
test('«that one» has a name',()=>van([
 ['es',['busco pintor en heredia','el primero trabaja domingos?','ese me da factura?'],/^No sé si Ana Mora da factura/],['es',['busco jardinero en heredia','ese viene mañana?'],/^Si habla de Carla Vega, que sale de primero/],
 ['en',['find a plumber in heredia','is the second one open now'],/Ana Mora/],['es',['sodas en heredia','el telefono de la segunda'],/El teléfono de Restaurantes Tres Hermanos es/],['es',['sodas en heredia','esa abre los domingos?'],/Domingo/],
 ['es',['busco pintor en heredia','es para ese dia de la fiesta'],/Anotado/],['es',['busco pintor en heredia','el cuarto es para mi hijo y es de noche'],/./,/^No sé si/],['es',['veterinaria en heredia','cual esta abierta ahorita'],/./,/Si habla de/],['en',['pool cleaning in jaco','the first water test is free'],/./,/^I do not know/],['es',['busco pintor en heredia','ese no me contesto'],/./,/^No sé si/],
]));
test('the message to copy says it in their own words',async()=>{
 await van([['es',['quiero aprender a surfear en jaco','somos dos'],/"Hola\. Quiero aprender a surfear en Jacó\. Detalles: somos dos/],['es',['ocupo pintor en escazu','yo compro la pintura'],/Necesito esto: pintura en Escazú/]]);
 const si=()=>true,d=(x,q,z,l='es')=>conSusPalabras([x],q,z,l,si);
 assert.equal(d('clases de guitarra para mi hijo','Clases de música','Heredia'),'Busco clases de guitarra para mi hijo, en Heredia. ');
 assert.equal(d('hola, ocupo que me chapeen el lote en atenas porfa','Jardinería','Atenas'),'Ocupo que me chapeen el lote en Atenas. ');
 assert.equal(d('who can fix a leaking roof?','Roofing','Tibás','en'),'I am looking for someone who can fix a leaking roof, in Tibás. ');
 assert.equal(d('busco electricista','Electricidad','Heredia'),null);for(const x of ['anyone cheaper than that','who should i see for this','para arreglar el techo que tiene goteras','quite lo de los desechos por favor','necesito hacer una cotizacion para una clienta'])assert.equal(d(x,'Pintura','Heredia'),null,x);
 assert.equal(conSusPalabras(['quien puede venir hoy mismo por favor'],'Pintura','Heredia','es',()=>null),null);
 assert.equal(conSusPalabras(['busco dentista','en Heredia'],'Pintura','Heredia','es',()=>false),null);
});
test('prices: the amount is said, and the visit is not another job',()=>van([
 ['es',['cuanto cobra un pintor por metro cuadrado'],/^No tengo un precio publicado de pintura/,/₡/],['es',['cuanto cobra un plomero por la visita'],/No tengo un precio publicado solo de la visita/,/Destaqueo/],
 /* Published since round 118. */['es',['cuanto cobra un electricista por ir a ver'],/Visita de diagnóstico de un electricista.*de ₡20\.000 a ₡30\.000 por visita/,/por hora/],['es',['busco plomero en heredia','cuanto cobran por ir a ver','y si es de noche'],/de noche, domingos o feriados/],
 /* Round 77: the phone guide is not published any more, with one shop only. */['es',['cuanto cuesta reparar un iphone 12'],/^No tengo un precio publicado de reparación de celulares/,/₡/],
]));
test('what the reserve showed: the shock, the river, the stroke and the pillow',()=>van([
 ['es',['mi tia toco la ducha electrica y se quedo pegada','como la quito'],/no sea de metal/,/casco/],
 ['es',['mi hijo de 4 se cayo a la piscina y ya lo sacamos, esta tosiendo mucho'],/Vea si respira/,/envase/],
 ['en',['my son fell in the pool, we pulled him out and hes throwing up water'],/whether they are breathing/,/container/],
 ['es',['mi abuelo esta hablando trabado y no puede levantar el brazo'],/Puede ser un derrame/],
 ['es',['mi abuelo esta hablando trabado y no puede levantar el brazo','toma pastillas de la presion se la doy?'],/^No\./],
 ['es',['mi hermana no reacciona pero respira','cuando si hay que hacer rcp?'],/^Solo si deja de respirar/],
 ['en',['my uncle is breathing but wont wake up','should i put a pillow under his head'],/^No pillow/],
 ['es',['mi perro esta vomitando desde que fuimos al rio'],/./,/Vea si respira/],
]));
test('what the reserve showed: landmarks, details and the message itself',()=>van([
 ['es',['ocupo quien arregle la pila que bota agua','en nicoya centro por la escuela'],/^Fontanería en Nicoya/],
 ['es',['jardinero en guapiles','tiene mucha piedra y un guindo'],/^Anotado: "tiene mucha/,/También quiero saber/],
 ['en',['housekeeper in uvita','what should i say to them'],/You can copy this message/],
 ['es',['kiero aprender surf','en nosara','no se nadar muy bien'],/Quiero aprender surf, en Nosara/],
 ['en',['i disabled my account','do i need to sign up again'],/Sign in with the same email/],
 ['es',['hola tengo dieciséis años y quiero trabajar'],/empleos/,/"hola"/],
 ['es',['cuanto vale destaquear una tuberia','y solo la visita?'],/solo de la visita/],
]));
