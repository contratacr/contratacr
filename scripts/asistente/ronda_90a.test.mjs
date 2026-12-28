/**
 * ROUND 90, first part (27-Dec-2026), by the real route. A split that is not equal said with words, how many there are changed with words, and a drain that
 * smells. Every result was worked out by hand. Each talk runs with no model and with one that reads it wrong: the rules go first.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {rutaLocal} from './_ruta-local.mjs';
import {charla} from './_varios-turnos.mjs';
Object.assign(process.env,{NEXT_PUBLIC_DIR_ENABLED:'true',DIR_ENABLED:'true',PRO_ENABLED:'true',ASISTENTE_COTIZACIONES:'on',ASISTENTE_FLUJOS:''});
let lee=false;
const ruta=await rutaLocal({guiada:true,ia:async(_,i)=>{if(!lee)throw new Error('no model');const s=i.messages[0].content,t=i.messages.at(-1).content;
 if(/datos de una cuenta/.test(s)){const ns=[...t.replace(/^\d+\. /gm,'').matchAll(/(\d+)( mil)?/g)].map(m=>Number(m[1])*(m[2]?1000:1)).filter(n=>n>20);return {response:JSON.stringify({clase:'suma',renglones:ns.map(precio=>({que:'',precio})),personas:2,pide:'cada_uno'})};}
 if(/diga qué quiere EL ÚLTIMO MENSAJE/.test(s))return {response:JSON.stringify(/smell|huele/.test(t)?{quiere:'saber',de:'practico',completo:'',respuesta:['It depends on the chemicals used.','Do not mix products.']}:{quiere:'cuenta'})};
 throw new Error('other');}});
const turnos=async(l,...t)=>(await charla(ruta,t,l)).map(x=>x.texto),ultima=async(l,...t)=>(await turnos(l,...t)).at(-1);
const deLasDos=async f=>{for(const x of [false,true]){lee=x;try{await f();}finally{lee=false;}}};
const EN='make a quote for a client',ES='hacer una cotización para un cliente';

test('who has double pays double, and nobody splits it in halves',()=>deLasDos(async()=>{
 for(const [l,ts,...si] of [
  ['es',['repartimos el costo de un techo entre dos casas','el techo es de 640 mil, la de ellos es el doble de grande','cuanto me toca a mi'],/A usted le tocan ₡213\.333 y a la otra parte ₡426\.667/],
  ['en',['me and my neighbor split a fence, 900 dollars','his side is twice as long','how much do i pay'],/Your part is \$300 and the other side's is \$600/],
  ['en',['splitting a fence with my neighbor','my side is three times as long','it was 1200 dollars'],/Your part is \$900 and the other side's is \$300/],
  ['es',['dividimos el internet de 30 mil entre 2 casas','la mia es la mitad de grande','cuanto pago'],/A usted le tocan ₡10\.000/],
  ['es',['somos 3 y el recibo de luz es 90 mil','mi hermano gasta el doble que nosotros','cuanto pone cada uno'],/pone ₡45\.000\. Cada uno de los otros 2 pone ₡22\.500/],
  ['es',['vamos a repartir el recibo de agua entre 4','una casa tiene el doble de gente','48 mil'],/pone ₡19\.200\. Cada uno de los otros 3 pone ₡9\.600/],
  ['es',['dividimos 120 mil entre 3','uno tiene el doble de cuartos','no, el triple'],/pone ₡72\.000\. Cada uno de los otros 2 pone ₡24\.000/],
  ['en',['split the 90000 bill 3 ways but juan pays double','Yes, compared with each of the others'],/pays 45,000\. Each of the other 2 pays 22,500/],
 ]){const r=await ultima(l,...ts);for(const x of si)assert.match(r,x,ts.join(' / '));}
}));
test('what only one of them had is on top of the part of everyone',()=>deLasDos(async()=>{
 const p=['we split a rental car, 4 of us, 212 dollars','one of us drove it alone two extra days for 60 more'];
 for(const y of [[],['what do the rest pay']]){const r=await ultima('en',...p,...y);assert.match(r,/\$53 \+ \$60 = \$113[\s\S]*The other 3 pay \$53 each/);assert.doesNotMatch(r,/50\.67|\$68/);}
 assert.match(await ultima('es','alquilamos una casa entre 5, 200 mil','Luis se quedo una noche mas, son 40 mil mas','cuanto paga cada quien'),/= ₡80\.000[\s\S]*Los otros 4 ponen ₡40\.000/);
 assert.match(await ultima('es','la cuenta fue 80 mil entre 4 amigos','yo pedi un postre de 6 mil aparte'),/Usted pone además[^\n]*= ₡26\.000[\s\S]*otros 3 ponen ₡20\.000/);
}));
test('with something not sure, one question and no figure worked out; and its answer gives it',()=>deLasDos(async()=>{
 const cena=['la cena fue 90 mil entre 4','mi primo pidio un vino de 20 mil'];
 const q=await ultima('es',...cena);assert.match(q,/^¿Esos ₡20\.000 van aparte de los ₡90\.000, o ya están incluidos\?/);assert.doesNotMatch(q,/ = /);
 assert.match(await ultima('es',...cena,'Va aparte del total'),/= ₡42\.500/);assert.match(await ultima('es',...cena,'Ya va incluido en el total'),/₡90\.000 − ₡20\.000 = ₡70\.000[\s\S]*= ₡37\.500/);
 const cabina=['we are 5, the cabin was 500 dollars','two of us stayed an extra night for 80 more'];
 assert.match(await ultima('en',...cabina),/between the 2 of them, or \$80 each\?/);assert.match(await ultima('en',...cabina,'It is between them'),/= \$140 each/);assert.match(await ultima('en',...cabina,'It is that much each'),/= \$180 each/);
 for(const [l,...t] of [['es','repartimos la cerca entre tres','la mia es el doble de larga'],['en','splitting a fence with my neighbor','my side is twice as long']]){const r=await ultima(l,...t);assert.equal((r.match(/\?/g)??[]).length,1,r);assert.doesNotMatch(r,/ = /);}
}));
test('an equal split, a double bed and half of the total are not this',async()=>{
 assert.match(await ultima('en','4 of us split 200 dollars','how much each'),/\$50 each/);
 assert.doesNotMatch(await ultima('es','dividimos 120 mil entre 2','cada uno pone la mitad'),/partes/);
 assert.doesNotMatch(await ultima('es','necesito una cama matrimonial doble'),/partes|reparten/);
 assert.match(await ultima('es','la cena fue 60 mil entre 4','uno ya puso 15 mil','cuanto ponen los demas'),/₡45\.000 ÷ 3 = ₡15\.000/);
});
test('how many there are, changed with words, changes the total',()=>deLasDos(async()=>{
 const r=(await turnos('en','quote for 3 days of tile work at 45000 colones a day','materials 88000','day 3 is only half a day','total','write it')).slice(2);for(const x of r){assert.match(x,/₡200,500/);assert.doesNotMatch(x,/223,000/);}assert.match(r[2],/2\.5 days of tile work/);
 for(const [l,si,...t] of [
  ['es',/₡155\.000/,ES,'4 días a 30 mil el día','materiales 50 mil','el último día es solo medio día','cuánto queda'],['en',/\$400/,EN,'5 days at 100 dollars a day','one day less','total'],
  ['es',/₡80\.000/,ES,'5 ventanas a 20 mil cada una','una ventana menos','total'],['es',/₡113\.000/,ES,'3 días de trabajo','a 40 mil el día','al final son 2 días y medio','total con iva'],
  ['en',/\$200/,EN,'6 hours at 25 dollars an hour','two more hours','how much is it'],['en',/\$600/,EN,'4 days at 200 dollars a day','2 of the days are half days','total'],['es',/₡70\.000/,ES,'4 días y medio a 20 mil el día','un día menos','total'],
 ])assert.match(await ultima(l,...t),si,t.join(' / '));
 assert.match(await ultima('es',ES,'4 días a 30 mil el día','el último día es solo medio día','escríbalo'),/3,5 días a 30 mil el día/);
}));
test('which day is the half one is not known: asked, with no total, and told again it is the line',()=>deLasDos(async()=>{
 const p=[ES,'2 días pintando a 30 mil el día','3 días de piso a 40 mil el día','el último día es medio día'];
 for(const y of [[],['cuánto es']]){const r=await ultima('es',...p,...y);assert.match(r,/^Para no darle un total equivocado/);assert.doesNotMatch(r,/ = |180/);}
 assert.match(await ultima('es',...p,'2 días pintando a 30 mil el día y 2,5 días de piso a 40 mil el día'),/= ₡160\.000/);
 for(const t of [[ES,'pintar 3 cuartos por 90 mil','un cuarto menos','total'],[ES,'2 peones, 4 horas a 3 mil la hora cada uno','perdón, fueron 5 horas y media','total']])assert.doesNotMatch(await ultima('es',...t),/ = |Total: /,t.join(' / '));
}));
test('a drain that smells: whether it is dangerous stays with the drain',()=>deLasDos(async()=>{
 for(const [l,si,...t] of [['en',/trap/,'my shower drain smells but water goes down fine','is it dangerous'],['en',/trap/,'sewer smell in the bathroom','can it make me sick'],['es',/sifón/,'huele feo el desagüe del baño','es peligroso'],['es',/sifón/,'sale olor a caño en la cocina','me puede hacer daño'],['es',/sifón/,'huele a alcantarilla en la ducha, es malo respirar eso?']]){
  const r=await ultima(l,...t);assert.match(r,si,t.join(' / '));assert.match(r,/9-1-1/);assert.match(r,/ventanas|windows/);assert.doesNotMatch(r,/chemical|químic|mix|mezcl/i);}
 assert.match(await ultima('en','my shower drain smells','i feel dizzy'),/^Everyone go out to fresh air now[\s\S]*9-1-1/);
 assert.match(await ultima('es','huele feo el desagüe','me duele la cabeza'),/^Salgan todos ahora/);
}));
