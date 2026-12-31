// Round 123: an account in two currencies or changed after the conversion, a second job that hangs from the first, more ways of asking for the text,
// and short things that need no model. No model is asked.
import test from 'node:test';
import assert from 'node:assert/strict';
Object.assign(process.env,{NEXT_PUBLIC_DIR_ENABLED:'true',DIR_ENABLED:'true',PRO_ENABLED:'true',ASISTENTE_COTIZACIONES:'on',ASISTENTE_FLUJOS:'',ASISTENTE_PRIMERO_POR_MINUTO:'20'});
delete process.env.ASISTENTE_ORDEN;
const {cargar}=await import('./_carga.mjs'),raiz=new URL('../../',import.meta.url),c=f=>cargar(raiz,{})(`lib/asistente/${f}`);
const {sinColgar,habilidadesEnSuLugar,sinFirmaEnCv,cvEnOrden}=await c('cv-en-orden.ts'),{loSabido}=await c('lo-sabido.ts'),{YA_SIN_MAS}=await c('sin-cupo.ts'),{sinDosVeces}=await c('documento-leido.ts'),{sinPoner}=await c('lo-ultimo.ts'),{sinSolicitud}=await c('urgencia.ts'),{trasFumigar}=await c('fumigacion.ts');
const {rutaSinModelo,charlaLocal}=await import('./_charla-local.mjs'),ruta=await rutaSinModelo();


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
test('a message about somebody sick keeps the warning apart, and granite is not of the spraying',async()=>{
 const o={locale:'es',lugar:'',avisos:'',solas:[],secciones:['salud','farmacias']},m=[{kind:'answer',text:'Puede copiar este texto:\n"Mi hijo no va mañana porque tiene fiebre."'}];
 const r=sinSolicitud(m,{...o,escrito:true})[0];assert.match(r.text,/fiebre\."\n\nSi es grave o empeora, vaya a emergencias o llame al 9-1-1\.$/);assert.ok(!r.items?.length);
 assert.equal(sinSolicitud(m,{...o,escrito:true,avisos:'llame al 9-1-1'})[0].text,m[0].text,'said once');assert.equal(sinSolicitud(m,o)[0].items.length,3);
 assert.match((await charlaLocal(ruta,['mi hijo tiene fiebre']))[0],/9-1-1|Farmacias|Hospitales/);
 assert.equal(trasFumigar('is vinegar safe on granite',{que:'Pest control',antes:['ants'],dichos:[],l:'en'}),null);assert.ok(trasFumigar('is it safe for my dog',{que:'Pest control',antes:['ants'],dichos:[],l:'en'}));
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

test('short things that are known',()=>{
 assert.match(loSabido('cuanto rato se hierve un huevo duro','','es'),/10 a 12 minutos/);assert.equal(loSabido('cuanto cuesta un carton de huevos duros','','es'),null);
 const d=loSabido('whats the difference between a debit and credit card','','en');assert.match(d,/lends you the money/);assert.match(loSabido('which one is better for buying online',d,'en'),/dispute/);
});
