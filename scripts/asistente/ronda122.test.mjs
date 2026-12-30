// Round 122: dollars to colones by code, what is said to whoever takes the dictation, a line taken out, and a second job. No model is asked.
import test from 'node:test';
import assert from 'node:assert/strict';
Object.assign(process.env,{NEXT_PUBLIC_DIR_ENABLED:'true',DIR_ENABLED:'true',PRO_ENABLED:'true',ASISTENTE_COTIZACIONES:'on',ASISTENTE_FLUJOS:'',ASISTENTE_PRIMERO_POR_MINUTO:'20'});
delete process.env.ASISTENTE_ORDEN;
const {cargar}=await import('./_carga.mjs'),raiz=new URL('../../',import.meta.url),c=f=>cargar(raiz,{})(`lib/asistente/${f}`);
const {aColones}=await c('a-colones.ts'),{sinAndamio}=await c('sin-andamio.ts'),{sinOficioPrestado}=await c('oficio-prestado.ts'),{comprobarLectura,hacerCuenta}=await c('cuenta-leida.ts');
const {rutaSinModelo,charlaLocal}=await import('./_charla-local.mjs'),ruta=await rutaSinModelo();

test('colones after a quote: the rate is asked, then used, then the tax',async()=>{
 const r=await charlaLocal(ruta,['cotizacion: pintar fachada $320 y materiales $85','pasemela a colones','a 505','y sumele el iva']);
 assert.match(r[1],/¿A cuánto quiere el tipo de cambio\?[\s\S]*\$405/);
 assert.match(r[2],/\$405 × 505 = ₡204\.525/);
 assert.match(r[3],/₡26\.588\): ₡231\.113/);
});
test('the rate in the same message, after an answer with no total, and in English',async()=>{
 assert.match((await charlaLocal(ruta,['haga una factura: 12 horas de trabajo a $15 la hora','pasela a colones a 510']))[1],/\$180 × 510 = ₡91\.800/);
 const r=await charlaLocal(ruta,['quote: 4 windows at $60 each plus $40 transport','show me that in colones','use 500'],'en');
 assert.match(r[1],/What exchange rate/);assert.match(r[2],/\$280 × 500 = ₡140,000/);
});
test('no rate of our own, no total out of doubt, and nothing where there are no dollars',()=>{
 const suma=()=>null,h=[{role:'user',content:'tiles $640, labor $500'},{role:'user',content:'take out the tiles'}];
 assert.match(aColones('and in colones? use 498',h,'en',suma),/I need the total in dollars/);
 assert.match(aColones('1,101',[...h,{role:'assistant',content:'To put it in colones at ₡498, I need the total in dollars, because'}],'en',suma),/\$1,101 × 498 = ₡548,298/);
 assert.equal(aColones('pasemela a colones',[{role:'user',content:'pintar 40000 colones'}],'es',suma),null);
 assert.equal(aColones('me pueden pagar en colones?',[{role:'user',content:'son $50'}],'es',suma),null);
 assert.equal(aColones('ocupo un pintor a 505 metros',[],'es',suma),null);
});
test('the words of the dictation come off, and the part they named keeps what follows',async()=>{
 assert.deepEqual(sinAndamio('de idiomas ponga ingles basico'),{texto:'ingles basico',parte:'habilidades'});
 assert.equal(sinAndamio('primero fui mensajero').texto,'primero fui mensajero');
 assert.equal(sinAndamio('mi primer trabajo fue en una soda').texto,'mi primer trabajo fue en una soda');
 const r=await charlaLocal(ruta,['quiero hacer un curriculum','primero: fui mesero 2 años en una pizzeria','de estudios ponga sexto grado','de idiomas ponga ingles basico','listo, ármelo']);
 assert.match(r[4],/"Fui mesero 2 años en una pizzeria\. Sexto grado\. Inglés basico\."/);assert.doesNotMatch(r[4],/ármelo|ponga|Primero|No puse/);
 const e=await charlaLocal(ruta,['help me with my resume','first of all: 5 years as a gardener','under languages put some Spanish',"that's all, put it together"],'en');
 assert.match(e[3],/"5 years as a gardener\. Some Spanish\."/);assert.doesNotMatch(e[3],/did not put/);
 assert.match((await charlaLocal(ruta,['ayudeme con la hoja de vida','lo primero, trabaje 4 años en una panaderia','en habilidades agregue manejo de caja']))[2],/"Habilidades e idiomas": "Manejo de caja"/);
});
test('a line they took out is not asked about; another loose amount still is',()=>{
 const crudo={clase:'suma',renglones:[{que:'luces',veces:[6],precio:4500}],sin_usar:[12000],pide:'total'};
 const t=hacerCuenta(comprobarLectura(crudo,['6 luces a 4500 cada una y el cableado 12000','quite el cableado'],false,'es'),'es');
 assert.doesNotMatch(t,/No conté/);assert.match(t,/₡27\.000/);
 assert.match(hacerCuenta(comprobarLectura(crudo,['6 luces a 4500 cada una','y 12000'],false,'es'),'es'),/No conté ₡12\.000/);
});
test('a second job does not take the years and the place of the first',()=>{
 const d=['cook at a beach restaurant for 3 years','I also did bartending',"that's it"];
 const t=sinOficioPrestado('Profile\nCook and bartender with 3 years of experience at a beach restaurant.\n\nCook and bartender, [restaurant name]',d);
 assert.equal(t,'Profile\nCook with 3 years of experience at a beach restaurant.\nI also did bartending.\n\nCook, [restaurant name]');
 const lista='Cajera con 3 años. Sé usar Excel y manejo caja.';
 assert.equal(sinOficioPrestado(lista,['cajera 3 años','tambien se usar excel y manejo caja']),lista);
 assert.equal(sinOficioPrestado('Cook and bartender with 3 years.',['cook 3 years','I also did bartending for 2 years']),'Cook and bartender with 3 years.');
});
test('after the reading: the rate told loosely, no second copy of the question, more ways of dictating, and nothing garbled',async()=>{
 const r=await charlaLocal(ruta,['can you total this up: pool cleaning $65 and filter $40','whats that in colones','i dont know the rate tbh','ok my bank says 503'],'en');
 assert.match(r[2],/When you have the rate/);assert.match(r[3],/\$105 × 503 = ₡52,815/);
 assert.equal(sinAndamio('De estudios: bachillerato').texto,'bachillerato');assert.equal(sinAndamio('en experiencia va: montacarguista 3 años').texto,'montacarguista 3 años');
 assert.equal(sinAndamio('despues le pone que soy puntual').texto,'soy puntual');assert.equal(sinAndamio('ah y apunte que manejo excel').texto,'manejo excel');
 assert.equal(sinAndamio('ok asi nomas, juntelo todo').texto,'hágalo');assert.equal(sinAndamio('ponga que hablo inglés fluido').texto,'ponga que hablo inglés fluido');
 const t='Receptionist at a clinic in Escazú, and some tutoring experience.';assert.equal(sinOficioPrestado(t,['receptionist 2 years','i also did some tutoring']),t);
});
test('what follows «para mi cv:» is theirs and stays with the second job',async()=>{
 const r=await charlaLocal(ruta,['para mi cv: fui guarda de seguridad en un condominio del 2021 al 2024','y tambien hice de chofer','escribalo ya porfa']);
 assert.match(r[2],/guarda de seguridad en un condominio[\s\S]*Hice de chofer/);
});
test('a conversion that also changes the account is not converted as it was',()=>{
 const h=[{role:'user',content:'pintura $320 y escombros $90'},{role:'assistant',content:'Total: $410'}];
 for(const q of ['paselo a colones a 505 y quitele los $90 de escombros','en colones a 505 mas $20 de envio','en colones a 505 con 10% de descuento','quite los escombros y paselo a colones','in colones at 505 without the debris','in colones at 500 plus $20 shipping','in colones at 500 with 5% off'])assert.equal(aColones(q,h,/in colones/.test(q)?'en':'es',()=>null),null,q);
 assert.equal(aColones('a 505 pero quite los escombros',[...h,{role:'assistant',content:'¿A cuánto quiere el tipo de cambio? Con ese dato le paso $410 a colones.'}],'es',()=>null),null);
 assert.match(aColones('en colones a 505 mas iva',h,'es',()=>null),/₡207\.050[\s\S]*13 %/);
 assert.match(aColones('paselo a colones a 505',[...h,{role:'user',content:'quite los escombros'},{role:'assistant',content:'Listo, eso queda fuera.'}],'es',()=>'Total: $410'),/necesito el total en dólares/);
});
