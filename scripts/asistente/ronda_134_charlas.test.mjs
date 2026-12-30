// node --test scripts/asistente/ronda_134_charlas.test.mjs — round 134: whole conversations, without a model.
import test from 'node:test';
import assert from 'node:assert/strict';
const {charlaLocal,rutaSinModelo}=await import('./_charla-local.mjs');
const ruta=await rutaSinModelo();
test.after(()=>ruta.cerrar());
test('«mentira, son 46» changes the quantity',async()=>assert.match((await charlaLocal(ruta,['cotizacion de ceramica: 40 metros a 7 mil','mentira son 46'])).at(-1),/46 × ₡7\.000/));
test('resume: laughter and orders are not a position, and the part named comes off',async()=>{
 assert.doesNotMatch((await charlaLocal(ruta,['cv porfa','jajaja no se'])).at(-1),/"puesto"/);
 assert.doesNotMatch((await charlaLocal(ruta,['ocupo curriculum','pongalo bonito para que no se vea tan pobre'])).at(-1),/Bonito/);
 const o=await charlaLocal(ruta,['help me make a cv','Daniel Brooks, tour guide in La Fortuna 2 years','before that barista in Portland 1 year','actually leave the barista part out'],'en');
 assert.match(o.at(-2),/"puesto":"Barista"/);assert.doesNotMatch(o.at(-1),/"(?:puesto|funciones)":"(?:Barista|Actually)/);
});
test('the tax already inside a price is a sum, not a tax adviser or a job search',async()=>{
 for(const [t,l] of [['cuanto es el iva de un trabajo de 226 mil si ya va incluido','es'],['how much is the VAT on a 226 thousand colones job if it is already included?','en']])assert.match((await charlaLocal(ruta,[t],l))[0],/₡26[.,]000/);
});
test('«por ventana» after 14 windows is once for each one',async()=>assert.match((await charlaLocal(ruta,['cotizacion pa 14 ventanas a 23500 cada una','y la instalacion 4 mil por ventana'])).at(-1),/14 × ₡4\.000 = ₡56\.000/));
test('a total «por ventanas» is not multiplied',async()=>assert.doesNotMatch((await charlaLocal(ruta,['cotizacion pa 14 ventanas a 23500 cada una','y la instalacion 30 mil por ventanas'])).at(-1),/14 × ₡30\.000 = ₡420\.000.*instalacion|instalacion: 14 ×/i));
test('resume: «yeah» to the years moves on',async()=>{
 const o=await charlaLocal(ruta,['help me with a CV, I worked at a call center in Heredia','idk like sometime before the pandemic','until it closed i guess','yeah'],'en');
 assert.doesNotMatch(o.at(-1),/Write it like this/);
});
