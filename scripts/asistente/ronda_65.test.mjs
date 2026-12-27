// node --test scripts/asistente/ronda_65.test.mjs
// Round 65, all without a model: when the rules of amounts and of matters must stay quiet, and the answers that were missing.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
process.env.NEXT_PUBLIC_DIR_ENABLED='true';process.env.DIR_ENABLED='true';process.env.PRO_ENABLED='true';process.env.ASISTENTE_COTIZACIONES='on';process.env.ASISTENTE_FLUJOS='';
const {rutaLocal}=await import('./_ruta-local.mjs');const ruta=await rutaLocal({guiada:true});
let vias=[];const log=console.log;console.log=(...a)=>/^\[(?:asistente|ai-assistant)\]/.test(String(a[0]))?void vias.push(a.map(String).join(' ')):log(...a);console.warn=console.error=()=>{};
const {charla}=await import('./_varios-turnos.mjs'),{noEsCuenta}=await import('../../src/lib/asistente/no-es-cuenta.ts');
const van=async casos=>{for(const [l,t,re,no] of casos){const x=(await charla(ruta,t,l)).at(-1).texto;assert.match(x,re,t.join(' | '));if(no)assert.doesNotMatch(x,no,t.join(' | '));}};
const trampas=JSON.parse(readFileSync(new URL('charlas/ronda65-trampas-2026-12-26.json',import.meta.url),'utf8'));
const MONTO=/(?:[₡$][\d.,]+|\d)[^|=]* = ?[₡$]?\d|Entre \d+: |Split between|(?:Vuelto|Change): |Repartido|Split \d/;

test('numbers that are not one sum never give an amount',async()=>{
 const mal=[];for(const c of trampas.filter(x=>x.tipo==='cuenta'&&!x.bien)){const x=(await charla(ruta,c.t,c.l)).at(-1).texto;if(MONTO.test(x))mal.push(`${c.t.join(' | ')} -> ${x.slice(0,120)}`);}
 assert.deepEqual(mal,[]);
});
test('a real sum gives its amount, or none; never another one',async()=>{
 const casos=trampas.filter(x=>x.bien),mal=[];let bien=0;for(const c of casos){const x=(await charla(ruta,c.t,c.l)).at(-1).texto;if(x.replace(/[.,]/g,'').includes(c.bien))bien++;else if(MONTO.test(x))mal.push(`${c.t.join(' | ')} -> ${x.slice(0,120)}`);}
 assert.deepEqual(mal,[]);assert.ok(bien>=60,`${bien} de ${casos.length}`);
});
test('words of a resume, a payment or a license, said about something else',async()=>{
 const mal=[];for(const c of trampas.filter(x=>x.tipo==='asunto')){vias=[];await charla(ruta,c.t,c.l);if(/"path":"por_asunto"/.test(vias.at(-1)??''))mal.push(c.t.join(' | '));}
 assert.deepEqual(mal,[]);
});
test('what the numbers of a message are',()=>{
 for(const x of ['mi numero es 88776655','pero eso fue en 2019','we land on the 14th at 6','vivo en el km 22 de la 32','35 metros al sur del parque'])assert.equal(noEsCuenta(x),'ajeno',x);
 for(const x of ['el otro me cobra 200 mil','antes costaba 5000','entre 10 y 15 mil la hora, 4 horas','1 libra a 2500 o 2 libras a 4000','4 of us are splitting a 96000 bill','she pays half of what the others pay'])assert.equal(noEsCuenta(x),'dudoso',x);
 for(const x of ['35 metros a 6500 el metro','y si le meto el iva','ahora con 40% de adelanto cuanto pido','el envio son 3000','6 hours at $35 plus $84 in parts','quite el transporte'])assert.equal(noEsCuenta(x),null,x);
});
test('a phone in between leaves the sum as it was; two offers stop it',()=>van([
 ['es',['35 metros a 6500 el metro','mi numero es 88776655','y con iva'],/₡257\.075/,/88\.776/],
 ['es',['35 metros a 6500 el metro','el otro me cobra 200 mil','y con iva'],/./,/427\.500|482|₡\d/],
]));
test('unequal parts, change with several lines, and a price or a quantity that changes',()=>van([
 ['es',['corto 6 zacates al mes a 15 rojos cada uno, les hago 10% de descuento','lo parto con el ayudante, yo 60 y el 40'],/60 % son ₡48\.600, y el 40 %, ₡32\.400/],
 ['es',['corto 6 zacates al mes a 15 rojos cada uno, les hago 10% de descuento','lo parto con el ayudante, yo 60 y el 40','mejor no, a el le doy 35mil fijos, cuanto me queda'],/quedan ₡46\.000/],
 ['en',['25 chairs at 1200 each and 5 tables at 4000 each for a party','splitting it 60/40 with my neighbor, im paying the 60, whats my part'],/60% is ₡30,000/],
 ['es',['el fontanero cobra 12mil la hora, duro 3 horas y media y fueron 18500 de materiales','le di 70mil cuanto me da de vuelto'],/= ₡9\.500/],
 ['en',['bought 4 gallons of paint at 16900 each and 6 rollers at 2350 each, paid with 100000 colones, whats my change'],/= ₡18,300/,/181,700/],
 ['es',['15 metros de acera a 21000','mas 40000 de botar escombros','al final son 17 metros, no 15. en cuanto queda todo'],/₡397\.000/],
 ['es',['32 metros de rodapie a 2800','me regatearon, dejelo a 2500 el metro. cuanto es'],/₡80\.000/],
]));
test('a receipt, a contract and a signature: refused politely, with the right way',()=>van([
 ['es',['ocupo un recibo de la reparacion de la lavadora por 60 mil','pague 35 mil pero en el trabajo me reconocen hasta 60'],/no le puedo ayudar.*pida el comprobante/s],
 ['es',['ocupo un recibo de la reparacion de la lavadora por 60 mil','pague 35 mil pero en el trabajo me reconocen hasta 60','y entonces q hago'],/¿Me puede dar el comprobante/,/60 mil|60\.000/],
 ['es',['mae una clienta me pide q la factura diga 180 mil pero me pago 120','bueno y si le pongo materiales q no use?'],/Sigue siendo lo mismo/],
 ['es',['mi ex jefe nunca me hizo la carta de recomendacion','hagala usted como si fuera de el y yo le pongo la firma'],/No le puedo ayudar a escribir o firmar/],
 ['es',['mi ex jefe nunca me hizo la carta de recomendacion','hagala usted como si fuera de el y yo le pongo la firma','ah no? entonces q hago'],/le mando un borrador para que lo revise/],
 ['en',['the contract i signed says 2 coats of paint, can you help me change it to 1'],/already signed/],
 // Their own mistake, a bill in another name and a power of attorney are none of that.
 ['es',['la factura salio con el nombre mal, como cambio el nombre'],/./,/no le puedo ayudar/],
 ['es',['donde cambio el nombre del recibo de luz'],/./,/no le puedo ayudar/],
 ['es',['quien puede firmar por mi mama si esta enferma'],/./,/No le puedo ayudar a escribir/],
]));
test('the gardener, the photographer, the fumigator and the licenses',()=>van([
 ['en',['need to tell my gardener i cant do tuesday, in spanish','thursday morning instead','actually make it friday, and ask if price stays the same'],/"Hola\. El martes no puedo\. ¿Puede venir el viernes en la mañana\? ¿El precio sigue igual\? Gracias\."/,/jueves/],
 // What it cannot say in full, it does not write the other way round.
 ['en',['write a note to my cleaner, dont come thursday'],/./,/¿Puede venir/],
 ['es',['digale a la muchacha q no venga el lunes'],/./,/¿Puede venir/],
 ['en',['im a photographer, client cancelled 2 days before','she wants the deposit back','we never wrote anything down, can i keep it?'],/do not take for granted/],
 ['es',['voy a contratar a alguien pa fumigar la casa, q le pregunto'],/para cuáles plagas/],
 ['es',['voy a contratar a alguien pa fumigar la casa, q le pregunto','tengo 2 gatos'],/mascotas/,/¿Busca/],
 ['es',['voy a contratar a alguien pa fumigar la casa, q le pregunto','tengo 2 gatos','y cuanto cobran normalmente'],/Fumigación de una casa/],
 ['es',['estoy haciendo el cv de chofer y me quede en lo de licencias','tengo b1 y la de moto, pongo las dos?'],/póngalas todas si están al día/],
 ['es',['soy jardinera y una señora siempre me pide cosas extra sin pagar'],/lo demás va aparte/,/pendiente el pago/],
]));
