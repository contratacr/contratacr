// Round 123: an account in two currencies or changed after the conversion, a second job that hangs from the first, more ways of asking for the text,
// and short things that need no model. No model is asked.
import test from 'node:test';
import assert from 'node:assert/strict';
Object.assign(process.env,{NEXT_PUBLIC_DIR_ENABLED:'true',DIR_ENABLED:'true',PRO_ENABLED:'true',ASISTENTE_COTIZACIONES:'on',ASISTENTE_FLUJOS:'',ASISTENTE_PRIMERO_POR_MINUTO:'20'});
delete process.env.ASISTENTE_ORDEN;
const {cargar}=await import('./_carga.mjs'),raiz=new URL('../../',import.meta.url),c=f=>cargar(raiz,{})(`lib/asistente/${f}`);
const {cuentaMixta}=await c('cuenta-mixta.ts'),{aColones}=await c('a-colones.ts'),{sinColgar,habilidadesEnSuLugar,sinFirmaEnCv,cvEnOrden}=await c('cv-en-orden.ts'),{sumaSeguida,loSabido}=await c('lo-sabido.ts'),{YA_SIN_MAS}=await c('sin-cupo.ts'),{sinDosVeces}=await c('documento-leido.ts'),{sinPoner}=await c('lo-ultimo.ts'),{sinSolicitud}=await c('urgencia.ts'),{trasFumigar}=await c('fumigacion.ts');
const {rutaSinModelo,charlaLocal}=await import('./_charla-local.mjs'),ruta=await rutaSinModelo();
const cada=(t,l='es')=>t.map((x,i)=>cuentaMixta(x,t.slice(0,i),l));

test('dollars and colones: apart with no rate, and one total with theirs',()=>{
 const r=cada(['cotizacion: pintura $200 y mano de obra 80000 colones','paselo todo a colones a 500','y con iva?']);
 assert.match(r[0],/Total: \$200 \+ ₡80\.000[\s\S]*¿a cuánto quiere el tipo de cambio\?/);assert.match(r[1],/₡100\.000[\s\S]*Total: ₡180\.000$/);assert.match(r[2],/₡23\.400\nTotal: ₡203\.400$/);
 assert.match(cada(['quote: tiles $300, labor 90000 colones','total in colones at 510'],'en')[1],/Total: ₡243,000$/);
 assert.match(cada(['factura: 3 lamparas a $25 cada una y 30000 colones de instalacion','cuanto es todo en colones, el dolar a 500'])[1],/3 × \$25 × 500 = ₡37\.500[\s\S]*Total: ₡67\.500$/);
 assert.match(cada(['quote: tiles $300, labor 90000 colones','in dollars at 500'],'en')[1],/₡90,000 ÷ 500 = \$180\nTotal: \$480$/);
});
test('a line out, a discount, one more line and a deposit after the conversion',()=>{
 const r=cada(['cotizar: lavadora $400, instalacion $60 y transporte $40','a colones a 505','quite el transporte','y hagale 10% de descuento','sin descuento','la lavadora mejor en $350']);
 assert.equal(r[1],null,'only a conversion: a-colones.ts');assert.match(r[2],/Total: ₡232\.300$/);assert.match(r[3],/−₡23\.230\nTotal: ₡209\.070$/);assert.match(r[4],/Total: ₡232\.300$/);assert.match(r[5],/Lavadora: \$350[\s\S]*Total: ₡207\.050$/);
 const m=cada(['cotizacion: porton $600 y motor $350','pasemelo a colones a 505','agreguele $50 de cableado','cuanto seria el adelanto del 50%']);
 assert.match(m[2],/Total: ₡505\.000$/);assert.match(m[3],/Adelanto \(50 %\): ₡252\.500\. Queda: ₡252\.500$/);
 assert.match(cada(['invoice: design $250, hosting $90','in colones at 500','$20 off'],'en')[2],/Discount: −₡10,000\nTotal: ₡160,000$/);
});
test('what is not understood whole is not added up',()=>{
 const b=['cotizar: lavadora $400, instalacion $60','a colones a 505'];
 for(const x of ['quite la pintura','ya me pago la mitad','dividalo entre 3','agregue otra lavadora $350','descuento del 10% solo a la lavadora','agregue 3 lamparas $75','agregue transporte 40'])assert.equal(cuentaMixta(x,b,'es'),null,x);
 assert.equal(cuentaMixta('gracias',b,'es'),null);assert.equal(cuentaMixta('ocupo un pintor en Heredia',[],'es'),null);
 assert.equal(cuentaMixta('quite el envio',['pintura 40000 colones y envio 5000 colones'],'es'),null,'no dollars: it is of the others');
 // The other reader no longer converts only the dollars of an account that has colones too.
 assert.equal(aColones('total in colones at 510',[{role:'user',content:'tiles $300 and labor 90000 colones, my brother pays some'},{role:'assistant',content:'Total: $300 + 90,000 colones'}],'en',()=>null),null);
});
test('a second job does not hang from the place and the years of the first',()=>{
 assert.equal(sinColgar('Receptionist with 2 years of experience at a clinic in Escazú, and some tutoring experience.',['receptionist 2 years at a clinic','and some tutoring on the side']),'Receptionist with 2 years of experience at a clinic in Escazú. Some tutoring experience.');
 assert.equal(sinColgar('Cajera con 5 años de experiencia en un supermercado y algo de costura.',['cajera 5 años en un super','aparte de eso algo de costura']),'Cajera con 5 años de experiencia en un supermercado. Algo de costura.');
 const suyo='Barista with 4 years of experience, and babysitting for 2 years.';assert.equal(sinColgar(suyo,['barista 4 years','also babysitting for 2 years']),suyo);
 const junto='Cook with 3 years of experience in soups and salads.';assert.equal(sinColgar(junto,['cook 3 years, soups and salads']),junto);
});
test('what they can use goes under skills, and the blank for the name only at the top',()=>{
 assert.equal(habilidadesEnSuLugar('[Su nombre]\n\nExperiencia\nBodeguero — Alajuela — 3 años\nManejo Excel\n\nEstudios\n[estudios]',['bodeguero 3 años','manejo excel']),'[Su nombre]\n\nExperiencia\nBodeguero — Alajuela — 3 años\n\nHabilidades\nManejo Excel\n\nEstudios\n[estudios]');
 const chofer='Experiencia\nManejo camión — Heredia — 3 años\nBodeguero';assert.equal(habilidadesEnSuLugar(chofer,['manejo camion 3 años en Heredia']),chofer);
 assert.equal(sinFirmaEnCv('[Su nombre]\n[su teléfono]\n\nExperiencia\nSalonero\n\n[Su nombre]'),'[Su nombre]\n[su teléfono]\n\nExperiencia\nSalonero');
 const carta='Estimado equipo:\nTengo experiencia haciendo pan en una soda de mi familia.\n\nAtentamente,\n[Su nombre]';assert.equal(cvEnOrden(carta,['pan']),carta);
});
test('more ways of asking for the text, and none of them is a fact',async()=>{
 for(const x of ['pasame el texto','me lo pasa ya','mandemelo','a ver como quedo','lemme have it','gimme the text','lets see it','hazlo','ok pasemelo pues'])assert.match(x,YA_SIN_MAS,x);
 for(const x of ['me lo paso trabajando','a ver si consigo trabajo','mandeme un pintor','hago fletes','i can have it done','me la pasa al ingles'])assert.doesNotMatch(x,YA_SIN_MAS,x);
 const r=await charlaLocal(ruta,['quiero hacer mi curriculum','fui bodeguero 3 años en una distribuidora en Alajuela','manejo excel','me lo pasa ya']);
 assert.match(r[3],/Manejo Excel/i);assert.doesNotMatch(r[3],/No puse|me lo pasa/);
 const e=await charlaLocal(ruta,['make my resume','warehouse clerk in Heredia 2018 to 2021','plus a little house painting','lemme have it'],'en');
 assert.match(e[3],/I did a little house painting/);assert.doesNotMatch(e[3],/did not put/);
});
test('the sum goes on, and short things that are known',()=>{
 assert.equal(sumaSeguida('y si le quito eso cuanto queda','El 18% de 245.000 es 44.100. Sumado, da 289.100.','es'),'245.000 − 44.100 = 200.900.');
 assert.equal(sumaSeguida('dividalo entre 3','245.000 − 44.100 = 200.900.','es'),'200.900 ÷ 3 = 66.966,67.');
 assert.equal(sumaSeguida('split it 3 ways','200 − 50 = 150.','en'),'150 ÷ 3 = 50.');
 assert.equal(sumaSeguida('busco 3 pintores','200 − 50 = 150.','es'),null);assert.equal(sumaSeguida('quite el transporte','El 18% de 245.000 es 44.100. Sumado, da 289.100.','es'),null);
 assert.match(loSabido('cuanto rato se hierve un huevo duro','','es'),/10 a 12 minutos/);assert.equal(loSabido('cuanto cuesta un carton de huevos duros','','es'),null);
 const d=loSabido('whats the difference between a debit and credit card','','en');assert.match(d,/lends you the money/);assert.match(loSabido('which one is better for buying online',d,'en'),/dispute/);
});
test('a message about somebody sick keeps the warning apart, and granite is not of the spraying',async()=>{
 const o={locale:'es',lugar:'',avisos:'',solas:[],secciones:['salud','farmacias']},m=[{kind:'answer',text:'Puede copiar este texto:\n"Mi hijo no va mañana porque tiene fiebre."'}];
 const r=sinSolicitud(m,{...o,escrito:true})[0];assert.match(r.text,/fiebre\."\n\nSi es grave o empeora, vaya a emergencias o llame al 9-1-1\.$/);assert.ok(!r.items?.length);
 assert.equal(sinSolicitud(m,{...o,escrito:true,avisos:'llame al 9-1-1'})[0].text,m[0].text,'said once');assert.equal(sinSolicitud(m,o)[0].items.length,3);
 assert.match((await charlaLocal(ruta,['mi hijo tiene fiebre']))[0],/9-1-1|Farmacias|Hospitales/);
 assert.equal(trasFumigar('is vinegar safe on granite',{que:'Pest control',antes:['ants'],dichos:[],l:'en'}),null);assert.ok(trasFumigar('is it safe for my dog',{que:'Pest control',antes:['ants'],dichos:[],l:'en'}));
});
test('after the reading: loose ways of saying the rate, a line out with its reason, small amounts in colones, and the total asked again',()=>{
 const r=cada(['pintar la sala 45000, pintar 2 cuartos a 30000 cada uno, y materiales 60 dolares','el dolar tomelo a 500','y metale el iva del 13','cuanto queda al final']);
 assert.match(r[0],/Total: \$60 \+ ₡105\.000/);assert.match(r[1],/Total: ₡135\.000$/);assert.match(r[2],/Total: ₡152\.550$/);assert.equal(r[3],r[2]);
 const f=cada(['diseño de logo $100, tarjetas $30, rotulo $150','pasemelo a colones con el cambio a 510','quitele las tarjetas que al final no las quiso','y hagale 10% de descuento']);assert.match(f[3],/Diseño de logo[\s\S]*Total: ₡114\.750$/);
 const e=cada(['3 hrs cleaning at 6000 colones an hour, window cleaning 10000, supplies $8','exchange rate is 500','actually add a fridge cleaning for 7000','and add 13% tax'],'en');assert.match(e[2],/Total: ₡39,000$/);assert.match(e[3],/Total: ₡44,070$/);
 assert.match(cada(['install $40, repair $85, parts 12000 colones','use 500 colones per dollar and give me the total in dollars','now 10% off the whole thing'],'en')[2],/Total: \$134\.10$/);
});
test('after the reading: dates and sentences once, their name without brackets, closings that are not facts, and no age when they said so',async()=>{
 assert.equal(sinDosVeces('I was at Hotel Vista in Liberia from 2020 to 2024, 2020 til 2024.',null),'I was at Hotel Vista in Liberia from 2020 to 2024.');
 assert.equal(sinDosVeces('I drove from January 2016 to December 2019. Jan 2016 to dec 2019. I paint.',null),'I drove from January 2016 to December 2019. I paint.');
 assert.equal(sinDosVeces('I drove from January 2016 to December 2019. I paint houses. Jan 2016 to dec 2019.',null),'I drove from January 2016 to December 2019. I paint houses.');
 assert.equal(sinDosVeces('I was a clerk at a hotel from 2020 til 2024. I was a clerk at a hotel from 2020 until 2024.',null),'I was a clerk at a hotel from 2020 til 2024.');
 assert.equal(sinDosVeces('My name is [jess]. Sincerely, [Your name] at [company name]','jess'),'My name is Jess. Sincerely, Jess at [company name]');
 assert.equal(sinDosVeces('Cajera de 2019 a 2021. Mesera de 2021 a 2023.',null),'Cajera de 2019 a 2021. Mesera de 2021 a 2023.');
 for(const x of ['diay tirelo pa verlo','echelo asi como este','diay eso seria','ya no hay mas q contar','just whip somethin up w that'])assert.deepEqual(sinPoner('He ayudado en construcción.',x),[],x);
 assert.deepEqual(sinPoner('He ayudado en construcción.','manejo montacargas'),['manejo montacargas']);
 const r=await charlaLocal(ruta,['mi mamá quiere un cv, tiene 58 años y siempre ha cosido','cose uniformes de escuela en la casa','no ponga la edad','póngalo ya']);assert.doesNotMatch(r[3],/58/);assert.match(r[3],/iempre ha cosido/);
});
test('it is cheap: a long message is not read twice nor in full',()=>{
 const largo='pintura $200 y mano de obra 80000 colones y '.repeat(9).slice(0,395),antes=Array.from({length:11},()=>largo);let ms=Infinity;
 for(let i=0;i<9&&ms>=15;i++){const a=process.cpuUsage();cuentaMixta(largo,antes,'es');sinColgar('a, and '.repeat(400)+'.',['and some tutoring']);const d=process.cpuUsage(a);ms=Math.min(ms,(d.user+d.system)/1000);}assert.ok(ms<15,`${ms} ms`);
});
