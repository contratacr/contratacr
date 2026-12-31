// Round 115: three offers or more, a SINPE number, a paper with something untrue, and two faults of documents. Rules only.
import test from 'node:test';
import assert from 'node:assert/strict';
const {rutaLocal}=await import('./_ruta-local.mjs');
await rutaLocal({guiada:true,ia:async()=>{throw new Error('no model here');}});
const src=f=>import(new URL(`../../src/lib/asistente/${f}`,import.meta.url).href);
const {datoSinpe,papelFalso,recibo}=await src('recado-y-carta.ts'),{deMas}=await src('solo-lo-dicho.ts');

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
 assert.equal(documentoEnCurso(['quiero hacer mi currículum'],'cotización para don Luis: pintar la sala 80 mil','es',abrio)?.doc,undefined);/* Round 130: money goes to its tool (cuenta-o-herramienta.ts). */
});
