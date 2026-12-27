/**
 * ROUND 83 (27-Dec-2026), by the real route and with no model. People who change their mind in the middle of a resume, a letter or a quote: what changed is
 * written over what was told, in the text and in the sum. A weekday nobody said leaves the sentence, and not the sentence the text. And three problems of
 * the home that only got «are you looking for…?».
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {rutaLocal} from './_ruta-local.mjs';
import {charla} from './_varios-turnos.mjs';
Object.assign(process.env,{NEXT_PUBLIC_DIR_ENABLED:'true',DIR_ENABLED:'true',PRO_ENABLED:'true',ASISTENTE_COTIZACIONES:'on',ASISTENTE_FLUJOS:''});
const ruta=await rutaLocal({guiada:true,ia:async()=>{throw new Error('no model');}});
const {comprobarDocumento}=await import('../../src/lib/asistente/documento-leido.ts'),{comprobarEscrito}=await import('../../src/lib/asistente/otra-carta.ts');
const {conCambiosDeIdea}=await import('../../src/lib/asistente/cambia-de-idea.ts');
const todas=async(l,...t)=>await charla(ruta,t,l),fin=async(l,...t)=>(await todas(l,...t)).at(-1);

const CHARLAS=[
 ["es",["hagame un curriculum para mesero", "trabaje en un hotel de Tamarindo del 2019 al 2021", "atendia mesas y cobraba", "mejor que sea para recepcionista", "tambien hablo ingles intermedio", "quite lo de cobrar", "escribalo"],/Atendía mesas\..*recepcionista/s,/cobr|mesero/],
 ["es",["curriculum para chofer", "manejé un camión de reparto 4 años", "perdon fueron 3", "tengo licencia B2", "estudie hasta noveno", "ah no, si saque el bachillerato en 2020", "escribalo"],/camión de reparto 3 años.*Saqué el bachillerato en 2020/s,/noveno|4 años/],
 ["es",["necesito una carta para un puesto en una farmacia", "trabajé 2 años en un super", "no, mejor la carta es para una clinica", "soy ordenada con las cuentas", "mejor hagame el curriculum", "escribalo"],/Trabajé 2 años en un super\. Soy ordenada/s,/1 año|farmacia/],
 ["es",["carta de presentacion para guarda de seguridad", "tengo experiencia de 5 años en condominios", "bueno son 6 contando el ultimo", "disponible de noche", "no, de noche ya no puedo, solo de dia", "escribala"],/6 años en condominios\. Disponible solo de día/s,/noche|5 años/],
 ["es",["una cotizacion para pintar un local", "son 3 paredes a 40 mil cada una", "mejor cobro 35 mil", "y una mas, son 4", "el cliente se llama Rodrigo", "escribalo"],/Rodrigo.*Pintar un local.*4 paredes a 35 mil cada una.*₡140\.000/s,/40 mil/],
 ["es",["cotizacion para instalar 2 ventiladores", "25 mil cada uno", "mejor lo cobro todo junto en 45 mil", "agregue transporte 5 mil", "quite el transporte", "escribalo"],/Instalar 2 ventiladores.*45 mil por todo/s,/25 mil|transporte/],
 ["es",["cotizar corte de zacate para don Luis", "20 mil", "ah pero no es para don Luis es para doña Marta", "y no es cortar, es chapear un lote", "escribalo"],/doña Marta.*Chapear un lote.*20 mil/s,/Luis|zacate/],
 ["es",["cotizacion de una mudanza", "camion 60 mil y dos ayudantes a 15 mil", "solo va un ayudante", "les doy 10% de descuento", "mejor sin descuento", "escribalo"],/Camión 60 mil y 1 ayudante a 15 mil.*₡75\.000/s,/dos ayudantes|sin descuento|10/],
 ["es",["ayudeme con el curriculum", "soy costurera, tengo un taller en la casa hace 8 años", "hago uniformes y arreglos", "mejor no ponga que es en la casa", "hice un curso en el INA", "escribalo"],/tengo un taller hace 8 años.*curso en el INA/s,/en la casa/],
 ["es",["hagame el curriculum", "trabaje en construccion con mi tio", "olvidelo, mejor una cotizacion", "es para hacer una acera, 90 mil", "volvamos al curriculum", "tambien se soldar", "escribalo"],/construcción con mi tío\. Sé soldar/s,/acera|90 mil|olv/],
 ["en",["help me with a resume for a warehouse job", "i worked at a grocery store for 2 years stocking shelves", "actually make it for a cashier", "i also ran the register sometimes", "drop the stocking part", "write it"],/grocery store for 2 years\. I also ran the register.*cashier/s,/stocking|warehouse/],
 ["en",["resume please", "i was a line cook from 2018 to 2022", "wait, 2017", "i dont want kitchen work anymore, its for a driving job", "i have a clean license", "write it"],/from 2017 to 2022.*clean license.*driving\."/s,/2018/],
 ["en",["cover letter for a hotel front desk", "i speak english and some spanish", "i worked at a hostel for one summer", "actually its for a surf school not a hotel", "write it"],/surf school\. I worked at a hostel for one summer/s,/hotel/],
 ["en",["write me a cover letter for a nanny job", "i raised 3 kids and babysat for neighbors", "dont say i raised kids, thats private", "i know first aid", "write it"],/Babysat for neighbors\. I know first aid/s,/raised/],
 ["en",["quote for a customer, pressure washing a driveway", "120 dollars", "actually make it 150", "and the deck, 80", "forget the deck", "write it"],/driveway.*150 dollars/s,/120|deck|80/],
 ["en",["i need to quote a bathroom tile job", "labor 400 dollars, tile 250", "she will buy the tile herself", "add grout 30", "write it"],/Bathroom tile\..*Labor 400 dollars; grout 30.*\$430.*The client will buy the tile/s,/250|680/],
 ["en",["quote for 5 windows cleaning, 12 dollars each", "its 6 windows", "customer is Karen", "no sorry, Kaitlyn", "write it"],/Hello Kaitlyn.*6 windows cleaning.*\$72/s,/Karen|\b5 win/],
 ["en",["estimate for mowing a lawn", "45 dollars a visit, 4 visits", "make it 3 visits", "ill throw in the edging for free", "write it"],/45 dollars a visit.*\$135.*Includes edging at no charge/s,/4 visits|\$180/],
 ["en",["resume for a teacher assistant", "i have a bachelors in psychology", "graduated 2016", "no, 2015", "volunteered at a school for 1 year", "write it"],/Graduated 2015/s,/2016/],
 ["en",["can you do my cover letter", "its for a barista position at Cafe Luna", "i make coffee at home but never worked as a barista", "i worked retail 3 years", "actually i want the resume instead", "write it"],/Resume tool.*retail 3 years/s,/Dear|make coffee for/],
];
for(const l of ['es','en'])test(`ten talks where they change their mind (${l})`,async()=>{
 for(const [k,t,si,no] of CHARLAS.filter(x=>x[0]===l)){const r=(await fin(k,...t)).texto,doc=/"([^]*)"/.exec(r)?.[0]??'';assert.match(r,si,t.join(' / '));assert.doesNotMatch(doc,no,t.join(' / '));}
});

test('other ways to change it: the place, the hours, a discount of their own, a payment of theirs',async()=>{
 for(const [l,t,si,no] of [
  ['es',['hagame un curriculum para cocinera','trabaje 3 años en una soda','digo, en un restaurante','mejor para ayudante de cocina','escribalo'],/3 años en un restaurante\. Busco trabajo de ayudante de cocina/,/soda/],
  ['en',['help me with my resume','i worked at a bakery from 2015 to 2019','sorry it was 2016','only mornings','actually evenings only','write it'],/from 2016 to 2019\. Available evenings only/,/2015|mornings/],
  ['es',['cotizacion para doña Ana, 6 sillas a 20 mil','son 8 sillas','ella pone la tela','mejor le hago 5%','escribalo'],/8 sillas a 20 mil[^]*₡152\.000[^]*El cliente pone la tela; rebaja del 5%/,/falta confirmarlo/],
  ['en',['estimate for painting a fence, 200 dollars','make it 180','no wait, 220','forget the discount','write it'],/Painting a fence\.[^]*220 dollars/,/180|forget/],
  ['en',['mowing quote for a client','mowing 45 dollars, edging 20 dollars','ill throw in the edging for free','write it'],/Mowing 45 dollars\.[^]*edging at no charge/,/20 dollars/],
  ['es',['debo 40 mil y pague 10 mil','cuanto debo'],/quedan ₡30\.000/,/50\.000/],
  ['en',['i owe 400 dollars and paid 150','how much do i owe'],/\$250/,/550/],
 ]){const r=(await fin(l,...t)).texto;assert.match(r,si,t.join(' / '));assert.doesNotMatch(r,no,t.join(' / '));}
});

test('with two places for it, nothing is changed: it is asked',()=>{
 for(const xs of [['porton 250 mil, pintura 40 mil','mejor 230 mil'],['cotizar 4 puertas a 30 mil','busco 2 pintores'],['la puerta 90 mil','otra puerta 80 mil','quite la puerta'],['pintar 3 cuartos a 40 mil','¿mejor 35 mil?']])assert.deepEqual(conCambiosDeIdea(xs),{xs,ultimo:null,hubo:false},xs.join(' / '));
});

test('a weekday nobody said goes, and the sentence stays',()=>{
 const escrito=(l,d,x)=>comprobarEscrito({tipo:'otro',nombre:'mensaje',idioma:l,texto:[x],falta:[]},d,l)?.texto??'',hoja=(k,l,d,x)=>comprobarDocumento({quiere:'texto',texto:[x],falta:[]},d,l,undefined,k)?.texto??'';
 const d=['tengo que renunciar','trabajo en una panaderia','el ultimo dia es el 15 de enero'];
 assert.equal(escrito('es',d,'Mi último día es el viernes 15 de enero.'),'Mi último día es el 15 de enero.');
 assert.equal(escrito('es',[...d.slice(0,2),'el ultimo dia es el viernes 15 de enero'],'Mi último día es el viernes 15 de enero.'),'Mi último día es el viernes 15 de enero.');
 assert.equal(escrito('en',['tell my landlord i move out february 15'],'I will move out on Monday, February 15.'),'I will move out on February 15.');
 assert.equal(hoja('carta','es',['carta para un hotel, empiezo el 15 de febrero'],'Empiezo el lunes 15 de febrero.'),'Empiezo el 15 de febrero.');
 // «The weekend» for «Saturday» stays out.
 assert.equal(escrito('es',['el sabado no puedo ir','avisele a la clienta'],'El fin de semana no puedo ir.'),'');
});

test('the light, the damp and the skunk: something useful first, and then who does it',async()=>{
 for(const [l,x,si] of [
  ['es','se me fue la luz solo en un cuarto',/breaker[^]*electricista[^]*¿Quiere que le busque un electricista\?/],['en','no power in one room',/trips again[^]*electrician\?/],
  ['es','mi casa se llena de humedad',/uno o dos días[^]*\?/],['en','my house is always damp',/a day or two[^]*\?/],
  ['en','my dog got sprayed by a skunk',/hydrogen peroxide[^]*vet\?/],['es','un zorrillo le echo a mi perro',/agua oxigenada al 3 %[^]*veterinaria\?/],
 ])assert.match((await fin(l,x)).texto,si,x);
 assert.match((await fin('es','se me fue la luz solo en un cuarto','ya lo subi y se volvio a bajar')).texto,/no lo suba más/);
 assert.match((await fin('en','no power in one room','all the breakers are on')).texto,/not just the breaker/);
 const p=(await fin('es','se fue la luz solo en el baño y hay agua en el piso')).texto;assert.match(p,/No toque la caja/);assert.doesNotMatch(p,/páselo/);
 assert.match((await fin('en','my dog got sprayed by a skunk','he got it in the eyes')).texto,/vet has to see that right away/);
 assert.match((await fin('es','se me fue la luz solo en un cuarto','si')).texto,/^Electricidad/);
 assert.match((await fin('es','busco electricista en Heredia')).texto,/^Electricidad en Heredia/);
});
