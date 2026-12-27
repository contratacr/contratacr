// node --test scripts/asistente/ronda_18.test.mjs — short messages that follow others, places with the same name, and documents left halfway (no model).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
process.env.NEXT_PUBLIC_DIR_ENABLED='true';
const {rutaSinModelo,charlaLocal}=await import('./_charla-local.mjs');
const ruta=await rutaSinModelo(),charlas=JSON.parse(readFileSync(new URL('charlas/ronda18-2026-12-24.json',import.meta.url),'utf8'));
const log=console.log;console.log=(...a)=>/^\[(?:asistente|ai-assistant)\]/.test(String(a[0]))?undefined:log(...a);

test('40 conversations of several turns: topic changes, corrections, one word and back to a document',async t=>{
 assert.equal(charlas.length,40);assert.equal(charlas.filter(c=>c.l==='es').length,20);
 for(const [i,c] of charlas.entries())await t.test(`${i+1}. ${c.l} ${c.t.join(' / ')}`,async()=>{
  const r=await charlaLocal(ruta,c.t,c.l),mal=c.v.filter(([n,que,x])=>new RegExp(x,'i').test(r[n-1])!==(que==='si'));
  assert.deepEqual(mal,[],mal.map(([n])=>`${n}. ${c.t[n-1]}\n${r[n-1]}`).join('\n---\n'));
 });
 assert.equal(ruta.llamadas.length,0);
});

// With the loader of the route: a second one would hide its stand-ins.
const lib=f=>import(new URL(`../../src/${f}`,import.meta.url).href);
const uno=async(...t)=>(await charlaLocal(ruta,t,/\b(?:the|in|a|my|for|with|i)\b/i.test(t[0])&&!/[áéíóúñ]|\ben\b/.test(t[0])?'en':'es')).at(-1);

test('a place alone is a place, and a name that is in several cantons is asked',async()=>{
 const {lugarDudoso,lugarDe}=await lib('lib/asistente/tools/buscar/entender.ts');
 for(const t of ['Pavas','Escalante','Uvita'])assert.match(await uno(t),/¿Qué busca en/,t);
 for(const t of ['San Pedro','San Rafael','un plomero en San Rafael','San Isidro'])assert.match(await uno(t),/¿Cuál San /,t);
 // The usual one is searched when a need comes with it, and its canton is said.
 assert.match(await uno('farmacia en San Pedro'),/en San Pedro, Montes de Oca/);
 for(const t of ['San Carlos','Escazú','La Unión','San José','San Pedro de Poás','San Rafael de Heredia','La Fortuna','Coronado'])assert.equal(lugarDudoso(t),null,t);
 for(const t of ['San Pedro, Poás','San Rafael, Escazú','San Rafael, Oreamuno'])assert.equal(lugarDe(t)?.etiqueta,t);
 // Words that look like a place are not one.
 for(const t of ['gracias','hospital','flores'])assert.doesNotMatch(await uno(t),/¿Cuál|¿Qué busca en/,t);
 assert.match(await uno('un plomero en San Rafael','Escazú'),/Fontanería en San Rafael, Escazú/);
 assert.match(await uno('Montes de Oca','un dentista'),/Odontología en Montes de Oca/);
});
test('a place that has a ramp is the place, not the builder; flowers are not the canton',async()=>{
 for(const t of ['farmacia con rampa en Heredia','restaurante con rampa','restaurante que tenga rampa'])assert.doesNotMatch(await uno(t),/Construcci/,t);
 assert.match(await uno('quiero flores'),/Florister/);
});
test('a form asks for the canton instead of guessing it',async()=>{
 const r=await uno('publicar una solicitud de jardinería','San Rafael');
 assert.doesNotMatch(r,/"zona"/);
});
test('what follows a change of the account is of the account',async()=>{
 for(const t of ['y también el correo','y la contraseña'])assert.match(await uno('quiero cambiar el teléfono de mi cuenta',t),/Cuenta y seguridad/,t);
 assert.match(await uno('change my phone number','and the email too'),/Account & security/);
 assert.doesNotMatch(await uno('plomero en Heredia','oficina de correos'),/Cuenta y seguridad/);
});
test('an invoice: quotes are made here, and who gives invoices is another question',async()=>{
 const {pideFactura}=await lib('lib/asistente/limites.ts');
 for(const t of ['hágame una factura','make an invoice for a client','ocupo hacer una factura para un cliente','I need an invoice for my work'])assert.ok(pideFactura(t),t);
 for(const t of ['¿me dan factura?','busco contador para facturas electrónicas','quien hace facturas','perdí la factura de la luz','un electricista que me dé factura'])assert.ok(!pideFactura(t),t);
 assert.match(await uno('hágame una factura','dele'),/cotiza/);
});
test('a detail of the lessons, a correction and the other one of the list',async()=>{
 assert.doesNotMatch(await uno('driving lessons in Heredia','automatic car'),/mechanic/i);
 assert.match(await uno('ocupo un electricista en Cartago','no, perdón, un plomero'),/Fontanería en Cartago/);
 const {accionPorReglas}=await lib('lib/asistente/interpretar.ts'),m=n=>({tool:'buscar_opciones',input:{que:'Fontanería',lugar:'Heredia'},items:['Ana Mora','Beto Rojas','Carla Vega'].slice(0,n).map((title,i)=>({title,href:`/p/${i}`})),vistos:[],foco:'/p/1'});
 assert.deepEqual(accionPorReglas('no, el otro',m(2)),{a:'detalle',n:1,tema:'general'});
 assert.equal(accionPorReglas('the other one',m(3)).n,0);assert.equal(accionPorReglas('el otro',m(1)).a,'fuera');
});
test('a ramp to build is the job; a place with a ramp keeps the notice',async()=>{
 for(const t of ['Ramp builder for wheelchair','wheelchair ramp in Escazu'])assert.match(await uno(t),/^Construction in/,t);
 const r=await uno('restaurant with wheelchair ramp in Escazu');assert.match(r,/cannot filter/);assert.match(r,/Restaurants in Escazú/);
});
test('a résumé told freely keeps no loose sentence as a position',async()=>{
 for(const t of ['pues yo he hecho de todo un poco la verdad','se me fue la luz','no sé qué poner'])assert.doesNotMatch(await uno('hacer mi currículum',t),/"puesto"/,t);
 for(const [t,p] of [['yo soy cocinera','Cocinera'],['trabajo como guarda','Guarda'],['chofer de reparto','Chofer de reparto'],['encargada de la tienda','Encargada de la tienda']])assert.match(await uno('hacer mi currículum',t),new RegExp(`"puesto":"${p}"`),t);
 assert.match(await uno('hacer mi currículum','espere, me están llamando'),/aquí le espero/);
});
test('a price asked in the middle of a letter is of what was asked',async()=>{
 assert.match(await uno('hacer una carta de presentación','¿cuánto cuesta?'),/Es gratis/);
 assert.doesNotMatch(await uno('hacer una carta de presentación','¿cuánto cuesta un pintor?'),/Es gratis/);
});
test('leaving a form to look for a job, and the name of a town in English',async()=>{
 assert.match(await uno('busco trabajo','cocinera en Liberia'),/cocinera/i);
 const {idiomaDelMensaje}=await lib('lib/asistente/idioma.ts');
 assert.equal(idiomaDelMensaje('restaurant in La Fortuna','en'),'en');assert.equal(idiomaDelMensaje('restaurante en La Fortuna','es'),'es');
});
