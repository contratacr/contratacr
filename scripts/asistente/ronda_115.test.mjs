// Round 115: three offers or more, a SINPE number, a paper with something untrue, and two faults of documents. Rules only.
import test from 'node:test';
import assert from 'node:assert/strict';
const {rutaLocal}=await import('./_ruta-local.mjs');
await rutaLocal({guiada:true,ia:async()=>{throw new Error('no model here');}});
const src=f=>import(new URL(`../../src/lib/asistente/${f}`,import.meta.url).href);
const {compararOfertas:compara}=await src('comparar-ofertas.ts'),{datoSinpe,papelFalso,recibo}=await src('recado-y-carta.ts'),{deMas}=await src('solo-lo-dicho.ts');

test('three offers are compared one by one, never folded into two nor added',()=>{
 assert.match(compara(['uno me cobra 40 mil por lavar el tanque, otro 35 mil y un tercero 50 mil con materiales'],'es'),/Segunda: ₡35\.000\n• Tercera: ₡50\.000, con materiales\nLa más barata es la segunda: ₡5\.000/);
 assert.match(compara(['don Javier cobra 90 mil, doña Marta 85 mil y el otro 95 mil por pintar la casa','cuál me conviene'],'es'),/Don Javier: ₡90\.000\n• Doña Marta: ₡85\.000[\s\S]*la de doña Marta/);
 assert.match(compara(['I got three quotes for the fence: 400 dollars, 350 plus tax and 420. which is cheapest?'],'en'),/\$395\.50[\s\S]*second one: \$4\.50/);
 assert.match(compara(['tengo tres proformas: la primera 120 mil, la segunda 110 mil más IVA, la tercera 130 mil. cuál sale más barata'],'es'),/la primera: ₡4\.300/);
 // A quote of their own, or a tax said of all of them: not for here.
 assert.equal(compara(['cotización para Ana: puerta 45 mil, ventana 30 mil y pintura 20 mil'],'es'),null);
 assert.equal(compara(['me cotizaron 210 mil, 180 mil y 195 mil, todos sin IVA. cuál conviene'],'es'),null);
});
test('the parts of one offer are not three offers',()=>{
 for(const t of ['me cotizaron 200 mil: 100 mil de adelanto y 100 mil al final, está bien?','me cotizaron la puerta en 80 mil, la ventana en 40 mil y la pintura en 30 mil','me cotizaron 150 mil, tengo 100 mil, cuánto me falta','don Javier cobra 90 mil por pintar y el otro día me pagó 20 mil y 30 mil'])assert.equal(compara([t],'es'),null,t);
 assert.equal(compara(['he quoted me 300: 200 labor and 100 materials'],'en'),null);
 // Prices by piece, and what one of them charges apart: not three offers.
 assert.equal(compara(['uno me cobra 35000 por el sillón grande','el otro 12000 por cada sillón y 10000 el tanque, son 3 sillones','cuánto es el total'],'es'),null);
 assert.match(compara(['uno me cobra 65 mil, el otro 52 mil','pero ese cobra aparte 8 mil de transporte','cuál sale mejor'],'es'),/Segunda: ₡60\.000/);
});
test('the comparison is said when it is asked, not on every message after it',()=>{
 const antes='tengo tres proformas: la primera 120 mil, la segunda 110 mil más IVA, la tercera 130 mil. cuál sale más barata';
 for(const t of ['gracias','escríbale a don Javier que acepto','le voy a ofrecer 80 mil'])assert.equal(compara([antes,t],'es'),null,t);
 assert.ok(compara([antes,'cuál me conviene'],'es'));
 // Two offers are of the model, when there is one.
 assert.equal(compara(['uno me cobra 90 mil y el otro 80 mil, cuál conviene'],'es',true),null);
});
test('a SINPE number is not an amount',()=>{
 for(const [t,l] of [['recibo pagos por sinpe al 8888 8888','es'],['puede poner que recibo sinpe al 6123 4567','es'],['I receive payments by sinpe at 8888 8888','en'],['me pagan por sinpe al 8999-1111','es']])assert.match(datoSinpe(t,l),/\d{4} \d{4}/,t);
 assert.equal(datoSinpe('mi número para sinpe es 8333-4444, cuánto es la mitad de 60 mil','es'),null);
 assert.equal(recibo(['recibo pagos por sinpe al 8888 8888'],'es'),null);
 assert.match(recibo(['haga un recibo de 45 mil a nombre de don Luis Mora por instalar un tanque, sinpe al 8712 3344'],'es'),/₡45\.000 por instalar un tanque\.\nPagado por SINPE al 8712 3344\./);
});
test('a receipt: who paid after the amount, and the amount put right',()=>{
 const t=['recibo de 1.5 millones de Carlos Ruiz por remodelación'];
 assert.match(recibo(t,'es'),/Recibí de Carlos Ruiz la suma de ₡1\.500\.000 por remodelación/);
 assert.match(recibo([...t,'era de dos millones'],'es'),/₡2\.000\.000/);
});
test('a paper with something they say is not true is not written',()=>{
 for(const [t,l] of [['hágame una constancia de que trabajo en una empresa desde 2020 aunque no es cierto','es'],['make me a receipt for 200 dollars from John so I can show I paid, he never got the money','en']])assert.ok(papelFalso(t,l),t);
 for(const t of ['en el currículum ponga que sé inglés','hágame un recibo de 20 mil a nombre de Ana','me dieron un recibo falso, qué hago','necesito una carta, aunque no es urgente','hágame una carta de cobro, le pinté la casa pero nunca me pagaron','write a letter to my client, they never paid me','haga un recibo de 50 mil, pero no me pagaron el resto','I never worked with computers, put that out of my resume'])assert.equal(papelFalso(t,'es'),null,t);
});
test('«recogiendo basura» may be written «recolección de basura»',()=>{
 assert.deepEqual(deMas('Recolección de basura',['estuve en la municipalidad recogiendo basura del 2019 al 2022'],'cv'),[]);
});

test('with a resume open, the quotes they used to make are a job and not a quote',async()=>{
 const {documentoEnCurso}=await src('documento-en-curso.ts'),abrio=['cv'];
 for(const t of ['yo hacía las cotizaciones en una ferretería, cotizaba materiales a los clientes por tres años','trabajé en una ferretería y cotizaba materiales'])
  assert.equal(documentoEnCurso(['quiero hacer mi currículum'],t,'es',abrio)?.doc,'cv',t);
 assert.equal(documentoEnCurso(['quiero hacer mi currículum'],'cotización para don Luis: pintar la sala 80 mil','es',abrio)?.doc,'cotizacion');
});
