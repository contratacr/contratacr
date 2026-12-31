// Round 135: with the model first, an account is of the model again (it writes the operations and the code works them out), and four errors that the blind
// reading found. No model is asked here: its answers are made up.
import test from 'node:test';
import assert from 'node:assert/strict';
Object.assign(process.env,{NEXT_PUBLIC_DIR_ENABLED:'true',DIR_ENABLED:'true',PRO_ENABLED:'true',ASISTENTE_COTIZACIONES:'on',ASISTENTE_FLUJOS:'',ASISTENTE_PRIMERO_POR_MINUTO:'60'});
process.env.ASISTENTE_ORDEN='1';
const {cargar}=await import('./_carga.mjs'),raiz=new URL('../../',import.meta.url),c=f=>cargar(raiz,{})(`lib/asistente/${f}`);
const {rutaLocal}=await import('./_ruta-local.mjs'),{charlaLocal}=await import('./_charla-local.mjs');
const {dosMonedas,mitadMasMateriales,sinAnotado,sinFechaInventada,cambioLaCuenta}=await c('sin-inventar.ts'),{revisar}=await c('modelo-primero.ts');
const suyos=(...xs)=>xs.map(content=>({role:'user',content}));
async function conModelo(ia,t,l='es'){let n=0;const ruta=await rutaLocal({guiada:true,ia:async(_,i)=>{n++;return {choices:[{message:{content:typeof ia==='function'?ia(i,n):ia}}],usage:{}};}});return {dice:(await charlaLocal(ruta,t,l)).at(-1),n};}

test('the accounts that were refused are of the model again, with the result worked out by the code',async()=>{
 for(const [l,m,ia,r] of [
  ['es','buenas, el señor q me pinto la sala cobro 38 mil y le di dos billetes de 20, cuanto es el vuelto?','Le devuelve ₡{{2*20000-38000}}.',/₡2\.000/],
  ['es','somos 5 para la piñata y el inflable, sale 75000 todo pero la cumpleañera no pone','Cada una de las otras 4 pone ₡{{75000/4}}.\n[[suma: 4*(75000/4) = 75000]]',/₡18\.750/],
  ['es','gaste 12.500 en pintura, 3200 en brochas, lija 1800 y 950 de masking. cuanto llevo?','Lleva ₡{{12500+3200+1800+950}}.',/₡18\.450/],
  ['en','My cleaner charges $8 an hour and comes 4 hrs a day, 3 days a week, what do i pay her for 2 weeks?','For two weeks: ${{8*4*3*2}}.',/\$192/],
 ]){const y=await conModelo(ia,[m],l);assert.match(y.dice,r,`${m}\n${y.dice}`);assert.equal(y.n,1,m);}
});
test('a figure that nobody said does not go out, and with no model the tool stays',async()=>{
 const P='somos 5 y sale 75000 todo, cuánto pone cada uno';
 assert.doesNotMatch((await conModelo('Cada uno pone ₡99.999.',[P])).dice,/99\.999/);
 const sin=await rutaLocal({guiada:true});
 assert.match((await charlaLocal(sin,['el señor cobro 38 mil y le di dos billetes de 20, cuanto es el vuelto?'],'es'))[0],/Cotizaciones/);
});
test('the model did not take it: the reading of round 131 is still tried',async()=>{
 const BUENA=JSON.stringify({pide:'vuelto',datos:[{n:'a',trozo:'50 rojos',valor:50000},{n:'b',trozo:'36.800',valor:36800}],otros:[],cuenta:[{op:'resta',de:['a','b']}]});
 assert.match((await conModelo(i=>/Usted es el asistente/.test(i.messages[0].content)?'Son ₡99.999.':BUENA,['le di 50 rojos al fontanero y el trabajo eran 36.800, cuánto me tiene que devolver'])).dice,/₡13\.200 de vuelto/);
});
test('an account that was changed after it was told stays with the tool',async()=>{
 assert.ok(cambioLaCuenta(['pintura 60 mil y mano de obra 90 mil','la mano de obra es 100 mil'],'cuánto es'));
 assert.ok(cambioLaCuenta(['silla 40 mil'],'ahora otro cliente, portón 200 mil'));
 assert.ok(!cambioLaCuenta(['somos 5 y sale 75000'],'cada quien cuanto'));
 for(const t of ['son 6, no 4','sin el transporte','no, son 6 puertas','el transporte ya no','me equivoqué, son 6','el transporte sale en 30 mil','ahora para Luis: portón 200 mil','en realidad son 6 puertas'])assert.ok(cambioLaCuenta(['4 puertas a 45 mil y 20 mil de transporte'],t),t);
 assert.ok(!cambioLaCuenta(['son 45 mil'],'cuánto es sin IVA'));
 assert.ok(!cambioLaCuenta([],'mejor cuánto es el vuelto de 20 mil'));
});
test('dollars and colones with no rate: the rate is asked, nothing is added',async()=>{
 const x=await conModelo('$60 + ₡25.000 = ₡25.060 en total.',['el mecanico me cobra $60 de mano de obra y 25000 de repuestos, cuanto es todo junto']);
 assert.match(x.dice,/tipo de cambio/);assert.doesNotMatch(x.dice,/25\.060/);assert.equal(x.n,0);
 assert.match(dosMonedas('total?',['windows $300','paint 60 thousand colones'],'en'),/exchange rate/);
 for(const t of ['el dólar a 500: $60 y 25000, cuánto es todo','60 dólares o 25000 colones, cuál es en total más barato','$60 y $30, total','60 mil y 25 mil, total'])assert.equal(dosMonedas(t,[],'es'),null,t);
 assert.ok(revisar('$60 + ₡25.000 = ₡25.060.',suyos('cobra $60 y 25000 de repuestos'),'es').fallos.some(f=>/dólares con colones/.test(f.que)));
});
test('half upfront plus the materials: half of the price, and then the materials',async()=>{
 const P='painter quoted 320000 and wants half upfront plus 15000 for materials now';
 for(const t of [[P,'how much do i need to hand him on monday the 4th']]){const x=await conModelo('Ask for it in writing.',t,'en');assert.match(x.dice,/₡175,000/,x.dice);assert.doesNotMatch(x.dice,/335,000|167,500/);}
 assert.match(mitadMasMateriales('el pintor cobra 320 mil, pide la mitad de adelanto más 15 mil de materiales, cuánto le doy',[],'es'),/₡175\.000/);
 assert.equal(mitadMasMateriales('how much do i owe for 3 doors',[P],'en'),null);
});
test('nothing is said to be noted or saved',()=>{
 assert.equal(sinAnotado('Hoy hizo ₡30.000.\n\nSu número queda anotado por si alguien quiere encargar.'),'Hoy hizo ₡30.000.');
 assert.equal(sinAnotado('I have noted your number. Total: 5.'),'Total: 5.');
 for(const t of ['Guarde ese mensaje. Anote la hora.','Listo: el currículum quedó guardado en Mi panel.'])assert.equal(sinAnotado(t),t);
});
test('a date that nobody gave is not put on a paper, nor a place that nobody said on a list',async()=>{
 const hoy=new Date('2026-12-30T18:00:00Z');
 assert.equal(sinFechaInventada('I received 30,000 colones on December 30, 2026.',['write me a receipt for 30,000 colones'],'en',hoy),'I received 30,000 colones on [date].');
 assert.equal(sinFechaInventada('Fecha: 30 de diciembre de 2026.',['un recibo con fecha de hoy'],'es',hoy),'Fecha: 30 de diciembre de 2026.');
 const x=await conModelo('Son ₡{{3*18000}}.\n[[buscar: cortinas | Orotina]]',['necesito 3 cortinas, la señora cobra 18 mil cada una, cuanto sale todo']);
 assert.match(x.dice,/₡54\.000/);assert.doesNotMatch(x.dice,/Orotina/i);
});
test('the price of each curtain is not the place called Cortina',async()=>{
 const M='necesito cortinas para una ventana de 2.40 x 1.50, la señora cobra 18 rojos por cortina y son 3 ventanas iguales. cuanto sale todo';
 const x=await conModelo('Tres cortinas a ₡18.000 cada una: 3 × ₡18.000 = ₡{{3*18000}}.\n[[buscar: cortinas | ]]',[M]);
 assert.match(x.dice,/₡54\.000/);assert.doesNotMatch(x.dice,/Orotina/);
});
test('a receipt told whole, with a model that did not take the message, is still written',async()=>{
 const x=await conModelo(i=>/You are the assistant|Usted es el asistente/.test(i.messages[0].content)?'':JSON.stringify({tipo:'otro',texto:'I received 30,000 colones in cash from Mr. Tom Bradley for fixing a leaking sink. [your name]'}),['Can you write me a receipt? I fixed a leaking sink for Mr. Tom Bradley, 30,000 colones, paid in cash.'],'en');
 assert.doesNotMatch(x.dice,/write me in one message how much/);assert.match(x.dice,/Tom Bradley/);
});
