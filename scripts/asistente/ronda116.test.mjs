// Round 116: papers written by code with only what was told, and the amounts put right without a model.
import test from 'node:test';
import assert from 'node:assert/strict';
import {cargar} from './_carga.mjs';
const {recibo,constancia,cartaDeReferencia,recadoEnEspanol}=await cargar(new URL('../../',import.meta.url))('lib/asistente/recado-y-carta.ts');

test('a receipt of a part says the total and what is still due',()=>{
 const r=recibo(['haga un recibo por 120 mil que me pagó don Efraín de adelanto por la tapia, el total es 300 mil'],'es');
 assert.match(r,/Recibí de don Efraín la suma de ₡120\.000 por adelanto de la tapia\./);assert.match(r,/El total es ₡300\.000; quedan pendientes ₡180\.000\./);
 assert.match(recibo(['make a receipt for 200 dollars from Tom Baker for surf lessons, the total is 350'],'en'),/\$200 for surf lessons\.\nThe total is \$350; \$150 is still due\./);
 assert.equal(recibo(['recibo de 300 mil de don Efraín por la tapia, el total es 200 mil'],'es'),null);
});
test('the month and how it was paid, put right after the receipt',()=>{
 const a='haga un recibo de 60 mil a nombre de Silvia Porras por dos clases de inglés';
 const r=recibo([a,'era de noviembre, no de diciembre','fue en efectivo'],'es');
 assert.match(r,/Fecha: \[día\] de noviembre de \[año\]/);assert.match(r,/Pagado en efectivo\./);assert.doesNotMatch(r,/diciembre/);
});
test('a certificate of work asked whole is a certificate, not a request for one',()=>{
 const a='necesito una constancia de trabajo para Jorge Ureña que laboró en mi panadería de marzo 2022 a octubre 2025';
 const r=constancia([a],'es');assert.match(r,/Hago constar que Jorge Ureña laboró en mi panadería de marzo 2022 a octubre 2025\./);assert.doesNotMatch(r,/Solicito/);
 assert.match(constancia([a,'yo soy Marlene Castro'],'es'),/Marlene Castro\nCédula/);
 assert.equal(constancia(['necesito una constancia de trabajo para Ana Mora que trabajó en mi casa pero no la puse en la caja'],'es'),null);
 assert.equal(constancia(['necesito una constancia de trabajo para presentar en el banco'],'es'),null);
});
test('a reference letter whose name comes after',()=>{
 const r=cartaDeReferencia(['haga una carta de recomendación para la muchacha que cuidaba a mi mamá','se llama Yorleny, estuvo como año y medio','póngale que es muy buena'],'es');
 assert.match(r,/Recomiendo a Yorleny, que cuidaba a mi mamá\. Estuvo como año y medio\. Es muy buena\./);
 assert.equal(cartaDeReferencia(['haga una carta de recomendación para la muchacha que cuidaba a mi mamá','estuvo como año y medio'],'es'),null);
 assert.match(cartaDeReferencia(['write a reference letter for my former tenant Mark Ellis, he always paid on time','he lived there two years'],'en'),/I recommend Mark Ellis, my former tenant\. He always paid on time\. He lived there two years\./);
});
test('a message in Spanish asked with «escriba un mensaje», and the hour put right',()=>{
 const a='escriba un mensaje a doña Cecilia diciéndole que no llego hoy, que llego mañana a las 8';
 assert.match(recadoEnEspanol([a],'es'),/Doña Cecilia, no llego hoy, llego mañana a las 8\./);
 assert.match(recadoEnEspanol([a,'mejor a las 9'],'es'),/llego mañana a las 9\./);
});

const {leerContada}=await cargar(new URL('../../',import.meta.url))('lib/asistente/cotizacion-dictada.ts');
const lineas=xs=>leerContada(xs)?.renglones.map(r=>[r.que,r.v])??null;
test('a price that went up replaces its line, and is never one more',()=>{
 const a='cotización para Mariela Soto: mano de obra 80 mil, materiales 45 mil';
 assert.deepEqual(lineas([a,'los materiales subieron a 52 mil'])?.map(x=>x[1]),[80000,52000]);
 assert.equal(leerContada([a,'el flete subió a 9 mil']),null);
});
test('a count with its price said apart, and an extra said price first',()=>{
 const a='cotización para Luis: cambiar 6 lámparas, 8 mil cada una, más 15 mil de revisión';
 assert.deepEqual(lineas([a])?.map(x=>x[1]),[48000,15000]);
 assert.deepEqual(lineas([a,'son 8 lámparas, no 6'])?.map(x=>x[1]),[64000,15000]);
});

const {documentoEnCurso}=await cargar(new URL('../../',import.meta.url))('lib/asistente/documento-en-curso.ts');
const datos=(t,l='es')=>documentoEnCurso(['currículum'],t,l,[null])?.datos.map(d=>d.texto);
test('a resume keeps what was told, in the ways it was told',()=>{
 assert.deepEqual(datos('con mi hermano 3 años soldando portones'),['3 años soldando portones con mi hermano']);
 assert.deepEqual(datos('en pandemia estuve parado y después en un parqueo de guarda desde el 2022'),['En un parqueo de guarda desde el 2022']);
 assert.deepEqual(datos("moved down here in 2020 and I've been teaching english online since then",'en'),["I've been teaching English online since 2020"]);
 assert.equal(documentoEnCurso(['currículum'],'se llama Josué','es',[null]).nombre,'Josué');
 assert.deepEqual(documentoEnCurso(['I need a resume',"I've been teaching english online since 2020"],'nothing else, finish it','en',[null,null]).datos.map(d=>d.texto),["I've been teaching English online since 2020"]);
});

const {sinCojas}=await cargar(new URL('../../',import.meta.url))('lib/asistente/papel-final.ts');
test('a sentence that lost whom it affects is left to fill in, not broken',()=>{
 assert.equal(sinCojas('El hueco [indique desde cuándo está] afecta. Agradezco que se revise.'),'El hueco [indique desde cuándo está] afecta a [indique a quiénes]. Agradezco que se revise.');
 assert.equal(sinCojas('Este problema me afecta.'),'Este problema me afecta.');
});

test('what the changes of this round must not touch',()=>{
 assert.doesNotMatch(documentoEnCurso(['necesito una carta de presentación'],'se llama Ferretería El Clavo Feliz','es',[null])?.nombre??'',/Ferreter/);
 assert.match(cartaDeReferencia(['necesito una carta de recomendación para mi ayudante Laura','trabajó conmigo en la casa','se llama Laura Solano, no Solís'],'es'),/Recomiendo a Laura Solano/);
 assert.equal(cartaDeReferencia(['hágame una carta de trabajo para Daniela, limpia en mi casa'],'es'),null);
 assert.match(recibo(['recibo de 200 mil por alquiler de diciembre','era de noviembre, no de diciembre'],'es'),/por alquiler de noviembre\.\nFecha: \[fecha\]/);
 const dos="I bartended in 2017, then ran a desk until 2021 and since then I have been a translator";
 assert.doesNotMatch(datos(dos,'en').join(' '),/since 2017/);
});

const {conPrecioNuevo}=await cargar(new URL('../../',import.meta.url))('lib/asistente/cotizacion-dictada.ts');
test('the tax after a price that went up is over the new price only',()=>{
 assert.deepEqual(conPrecioNuevo(['mano de obra 80 mil, materiales 45 mil','los materiales subieron a 52 mil','y agréguele el IVA']),['mano de obra 80 mil, materiales 52 mil','y agréguele el IVA']);
});

test('«only paid» after a receipt keeps the total and what is still due (seen in the reserve)',()=>{
 const en='make a receipt for 200 dollars from Tom Baker for surf lessons';
 assert.match(recibo([en,'he only paid 150, the rest next week'],'en'),/sum of \$150 for surf lessons\.\nThe total is \$200; \$50 is still due\./);
 assert.match(recibo(['haga un recibo de 90 mil a nombre de Ana Mora por pintura','solo pagó 40 mil, el resto el viernes'],'es'),/₡40\.000 por pintura\.\nEl total es ₡90\.000; quedan pendientes ₡50\.000\./);
 assert.equal(recibo([en,'he only paid 250'],'en'),null);
});
