/**
 * ROUND 84 (27-Dec-2026), by the real route and with no model. The whole neighbourhood without power is of the electricity company; «carta para una
 * panadería», alone, begins the letter; «mejor 4 mesas» is how many, and not where; and the weekday nobody said leaves the notes of a quote.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {rutaLocal} from './_ruta-local.mjs';
import {charla} from './_varios-turnos.mjs';
Object.assign(process.env,{NEXT_PUBLIC_DIR_ENABLED:'true',DIR_ENABLED:'true',PRO_ENABLED:'true',ASISTENTE_COTIZACIONES:'on',ASISTENTE_FLUJOS:''});
const ruta=await rutaLocal({guiada:true,ia:async()=>{throw new Error('no model');}});
const {validarCotizacion}=await import('../../src/lib/quote-ai.ts');
const fin=async(l,...t)=>(await charla(ruta,t,l)).at(-1),texto=async(l,...t)=>(await fin(l,...t)).texto;

test('the whole neighbourhood without power is of the electricity company, with no phone',async()=>{
 for(const [l,...t] of [['es','se fue la luz en todo el barrio'],['es','no hay luz en mi casa ni en la de los vecinos'],['es','se me fue la luz solo en un cuarto','tampoco hay en el barrio'],['es','hay un apagon'],['en','power is out in the whole neighborhood'],['en','the whole street lost power']]){
  const r=await texto(l,...t);assert.match(r,/(?:compañía eléctrica|electricity company).*ICE.*CNFL.*Reporte de averías/s,t.join(' / '));assert.doesNotMatch(r,/\d{3}/,t.join(' / '));}
 assert.match(await texto('es','se fue la luz en todo el barrio','y a quien llamo'),/^La compañía eléctrica de su zona/);
 assert.match(await texto('en','the whole street lost power','who do i call'),/^The electricity company of your area/);
});
test('only their home: an electrician, and the lists stay',async()=>{
 for(const t of [['se fue la luz en todo el barrio','Solo mi casa está sin luz'],['se fue la luz en toda la casa','los vecinos si tienen']])assert.match(await texto('es',...t),/lo revisa un electricista/,t.join(' / '));
 for(const t of [['hay un apagon','Solo mi casa está sin luz','si'],['busco electricista en el barrio'],['necesito electricista, se fue la luz en todo el edificio']])assert.match(await texto('es',...t),/^Electricidad en/,t.join(' / '));
 assert.match(await texto('es','se me fue la luz solo en un cuarto'),/breaker/);
});
test('a letter for a place, as the first message, begins the letter',async()=>{
 for(const [l,t,si] of [['es','carta para una panaderia',/para una panadería\. ¿Para qué puesto es\?/],['es','carta para un hotel',/para un hotel\. ¿Para qué puesto/],['es','carta para una soda',/para una soda\. ¿Para qué puesto/],['en','letter for a bakery',/for a bakery\. What job/]])assert.match(await texto(l,t),si,t);
 assert.match(await texto('es','carta para una panaderia','para ayudante de cocina'),/puesto: ayudante de cocina/);
 /* Round 85: what to say is asked, instead of a letter to fill in. */assert.match(await texto('es','carta para el casero'),/^Claro\. ¿Qué le quiere decir\?/);
});
test('another number of the same thing changes the message and does not ask where',async()=>{
 for(const [l,si,no,...t] of [['es',/Necesito 4 mesas para una fiesta\./,/provincia|3 mesas/,'necesito 3 mesas para una fiesta','mejor 4 mesas'],['es',/Ocupo 5 toldos\./,/provincia|3 toldos/,'ocupo 3 toldos','que sean 5 toldos'],['en',/need 4 tables for a party/,/province|3 tables/,'i need 3 tables for a party in Heredia','actually 4 tables']]){
  const r=await texto(l,...t);assert.match(r,si,t.join(' / '));assert.doesNotMatch(r,no,t.join(' / '));}
 assert.match(await texto('es','necesito 3 mesas para una fiesta','son de madera'),/¿En qué provincia o cantón es\?/);
});
test('the notes of a quote: a weekday nobody said goes out, and the note stays',()=>{
 const q=(detalle,notas)=>validarCotizacion({titulo:'Pintar la sala',cliente:'',lineas:[{descripcion:'Pintar la sala',cantidad:1,precio:80000}],items:[{descripcion:'Pintar la sala',cantidad:1,precio:80000}],notas},detalle)?.notes;
 assert.equal(q('pintar la sala 80 mil, se empieza el 15 de enero','Se empieza el viernes 15 de enero.'),'Se empieza el 15 de enero.');
 assert.equal(q('pintar la sala 80 mil, se empieza el viernes 15 de enero','Se empieza el viernes 15 de enero.'),'Se empieza el viernes 15 de enero.');
 assert.equal(q('paint the living room 80 mil, starts January 15','Starts Friday, January 15.'),'Starts January 15.');
});
test("a men's haircut is not answered with the women's",async()=>{const r=await texto('en','how much is a mens haircut');/* Since round 86 it has a typical price. */assert.match(r,/• Men's haircut: .*typical price/);assert.doesNotMatch(r,/Women/);});
