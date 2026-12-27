// node --test scripts/asistente/ronda_66.test.mjs
// Round 66, without a model: no total while an amount was not read, and what was open goes on when the next message asks for nothing new.
import test from 'node:test';
import assert from 'node:assert/strict';
process.env.NEXT_PUBLIC_DIR_ENABLED='true';process.env.DIR_ENABLED='true';process.env.PRO_ENABLED='true';process.env.ASISTENTE_COTIZACIONES='on';process.env.ASISTENTE_FLUJOS='';
const {rutaLocal}=await import('./_ruta-local.mjs');
const ruta=await rutaLocal({guiada:true});
const src=new URL('../../src/lib/asistente/',import.meta.url).href,{conAclaraciones,cuentaDeLaCharla}=await import(src+'cuenta-de-la-charla.ts'),{loNuevo}=await import(src+'sigue-lo-abierto.ts');
const log=console.log;console.log=(...a)=>/^\[(?:asistente|ai-assistant)\]/.test(String(a[0]))?undefined:log(...a);console.warn=console.error=()=>{};
const {charla}=await import('./_varios-turnos.mjs');
const van=async casos=>{for(const [l,t,re,no] of casos){const x=(await charla(ruta,t,l)).at(-1).texto;assert.match(x,re,`${t.join(' | ')}\n${x}`);if(no)assert.doesNotMatch(x,no,`${t.join(' | ')}\n${x}`);}};
const TOTAL=/= [₡$]/;

test('an amount that was not read: no total, that part is asked in their own words',()=>van([
 ['en',['quote: clearing the lot 55000','hauling branches twenty grand','and a fiver in thousands for gas','how much all together'],/did not understand this part: "and a fiver in thousands for gas"/,TOTAL],
 ['en',['pool cleaning 4 visits x 17500','chlorine 12,000','the pump filter was half of fifty thousand','sum it up'],/"the pump filter was half of fifty thousand"/,TOTAL],
 ['es',['cemento 6 sacos a 7200','la mano de obra ponga ciento y resto','total'],/no entendí bien esta parte: "la mano de obra ponga ciento y resto"/,TOTAL],
 ['es',['pintura 45 mil','8 sacos de cemento','mano de obra 90 mil','cuanto es todo'],/"8 sacos de cemento"/,TOTAL],
]));
test('that part again, or «no va», and then the whole total',()=>van([
 ['es',['cemento 6 sacos a 7200','la mano de obra ponga ciento y resto','total','mano de obra 115 mil'],/158\.200/],
 ['es',['cemento 6 sacos a 7200','la mano de obra ponga ciento y resto','total','no va'],/43\.200/],
]));
test('one more line is not the part that was asked',()=>{
 const q=[{role:'user',content:'arena 28 mil'},{role:'user',content:'mano de obra ciento y resto'},{role:'user',content:'total'},{role:'assistant',content:'No se lo puedo sumar con seguridad: no entendí bien esta parte: "mano de obra ciento y resto". Escríbame solo esa parte'}];
 assert.equal(conAclaraciones(q,'y el viaje 5 mil').abierta,'mano de obra ciento y resto');
 const x=conAclaraciones(q,'son 115 mil');assert.equal(x.abierta,null);assert.ok(x.aclaro);
});
test('the lines of a chat, in many ways of saying an amount',()=>{
 for(const [d,suma] of [
  [['wire, 2 rolls, 31,500 each','5 bags of cement, 4 mil 2 hundred a bag','labor 110,000. add it up pls'],'₡194,000'],
  [['tornillos 6.300','la cumbrera 11.000, no perdón, 12.500','cuanto suma'],'₡18,800'],
  [['dos cubetas de pintura, a 38 quinientos cada una','rodillos 9 mil','cuanto es todo'],'₡86,000'],
  [['inflable 45 mil','las sillas son 50, a 3 tejas cada una','sume todo'],'₡60,000'],
  [['la novia 55mil','las damas son 5 y cada una paga 18','cuanto es todo'],'₡145,000'],
  [['zipper 3000','el vestido 7 rojos y 5 tejas','cuanto es todo'],'₡10,500'],
  [['big dog 16000','nail trim 2500 each, both dogs','what did I make'],'₡21,000'],
 ])assert.equal(cuentaDeLaCharla(d,'en')?.suma,suma,d.join(' | '));
});
test('deposits, the rest in parts, change, and who dropped out',()=>van([
 ['es',['unos muebles por 480 mil','le pido el 40% de adelanto y el resto en 3 pagos','de a cuanto queda cada pago'],/96\.000/],
 ['es',['son 37.500 y me están dando cuatro billetes de 10 mil','cuanto le doy de vuelto'],/2\.500/],
 ['es',['tengo que pagarle 46.500','solo ando billetes de 20 mil','le doy tres, cuanto me devuelve'],/13\.500/],
 ['en',["bill is 27,800 colones","I've got two 20 mil notes",'what should I get back'],/12,200/],
 ['es',['me quedaron debiendo 320.000 de una tapicería','quedamos en 8 pagos iguales','ya me hizo 3','cuanta plata me falta por recibir'],/200\.000/],
 ['es',['me cobran 215.000 por arreglar la refri','ya le di 80.000','el viernes le doy otros 50','cuanto le quedaria debiendo'],/85\.000/],
 ['es',['somos 5 vecinos y vamos a pagar entre todos la poda, 135 mil','ay no, uno se echó para atrás','cuánto pone cada uno entonces'],/33\.750/],
 ['es',['me dieron 84.000 de adelanto y eso era el 35%','de cuanto era el trabajo completo?'],/240\.000/],
]));
test('nothing new is asked: what was open goes on',()=>van([
 ['en',['i got fired from my last job, what do i put as reason for leaving','they might call them though'],/they may call/,/podiatry/],
 ['es',['Busco un plomero en Desamparados','y si le doy plata y no vuelve? ya me pasó'],/no pague todo antes/,/copiar este mensaje/],
 ['en',['looking for someone to check my roof',"last quote I got seemed crazy high, maybe cause Im a foreigner"],/two or three more quotes/],
 ['es',['necesito jardinero en Escazú','hay uno que me gustó pero no tiene ni una estrella','será por algo?'],/No necesariamente/],
 ['es',['ya mande la cotizacion al señor','y no me contesta nada'],/dos o tres días/],
 ['en',['contractor left my bathroom half done','we never signed anything, it was all over whatsapp'],/screenshots/],
 ['es',['hay trabajo de cocinera en Cartago?','tengo 58, ya a uno a esta edad ni lo vuelven a ver'],/experiencia pesa/],
]));
test('and it does not take what belongs to others',()=>van([
 ['es',['quiero hacer mi curriculum','tengo un hueco de un año sin trabajar'],/fechas/,/hijos/],
 ['en',['need a dog sitter for 2 labs, one takes medicine twice a day'],/./,/9-1-1/],
 ['es',['quiero un curriculum','no, una carta'],/tab=carta/],
 ['es',['cotizacion para doña Teresa por el arreglo de la refri','mano de obra 35 rojos','no le ponga iva'],/./,/Es normal que tarden/],
]));
test('something of a client got damaged: said today, with a message to copy, and nothing made up',()=>van([
 ['es',['lavando la ropa de la señora le encogi un sueter','ella llega a las 5','que le digo'],/lo siento|Lo siento/,/No le entendí|provincia/],
 ['en',['I was hanging a tv for a client and drilled straight into a water pipe',"he's at work. how do I even word this text"],/very sorry/,/plumbing/],
 ['es',['estoy instalando una llave en la casa de una clienta','se me fue la herramienta y le rajé el lavatorio'],/el lavatorio/,/cerrajería/],
 ['es',['le dañe el piso a una señora','y si mejor le digo q ya estaba asi'],/Mejor no/],
]));
test('the profile of who teaches, and not a search for lessons',()=>van([
 ['es',['Soy profe de mate, doy clases a chiquillos de cole','en el perfil me pide una descripción y me quedo en blanco'],/copie esta descripción/,/¿Busca/],
 ['en',['setting up my page as a spanish tutor',"I don't do kids, only grown ups",'how do I say that without sounding rude'],/I teach adults only/],
 ['es',['quiero dar clases particulares','todavia no me graduo','que pongo en el perfil'],/./,/provincia|No le entendí/],
]));
test('a nanny for the first time, and not a job to apply to',()=>van([
 ['en',['need a nanny for 2 kids, first time hiring someone here'],/step by step/,/jobs for/],
 ['es',['nunca he dejado a mi bebe con nadie','mañana viene una muchacha y no sé ni qué preguntarle'],/Pregúntele/,/Limpieza/],
 ['es',['voy a pagarle a alguien que recoja a mi hijo de la escuela','qué cosas hay que dejar claras desde el principio?'],/días y horas exactas/],
]));
test('«otra cosa», at the start, leaves the rest behind; two requests in one message are both read',()=>{
 assert.equal(loNuevo('got it. new thing, my kitchen sink is flooding'),'my kitchen sink is flooding');
 assert.equal(loNuevo('necesito un jardinero en Escazú, y de paso me dice si ustedes cobran comisión?'),null);
});
test('seen in the last unseen batch: an amount next to a word of a place, «I had 4», the other parent of a correction',()=>{
 for(const [d,suma] of [
  [['add up my quote. fix the gate 35000','replace 2 faucets at 12500 each','paint the small bedroom 60k','whats the total'],'₡120,000'],
  [['weekly cleaning 14000, i had 4 this month','chlorine 9800','how much do I owe him'],'₡65,800'],
  [['queque 85 mil','48 cupcakes a 900 cada uno','ah no, los cupcakes al final son 60, no 48. deme el total'],'₡139,000'],
  [['photographer for my daughters quince. session 90 mil','album 28000','how much is it all together'],'₡118,000'],
  [['visita 15 mil','y la mano de obra 2 tucanes y medio no mentira, pongale 27500. cuanto le cobro?'],'₡42,500'],
 ])assert.equal(cuentaDeLaCharla(d,'en')?.suma,suma,d.join(' | '));
 assert.ok(cuentaDeLaCharla(['cleaning 25000 x 3 times','restock 8200','oh and the last cleaning was 30000 not 25000. total?'],'en')?.falta);
});
test('a small child alone behind a closed door is 9-1-1 first; a room that is locked is not',()=>van([
 ['es',['necesito un cerrajero','estoy afuera de la casa y adentro quedo el chiquito dormido'],/9-1-1/],
 ['es',['se me quedo la llave adentro del apartamento','estoy en Zapote','trabajan de noche? son casi las 10'],/./,/9-1-1/],
]));
