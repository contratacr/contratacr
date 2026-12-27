/**
 * ROUND 82 (27-Dec-2026), by the real route and by the real checks, with no model. A date that lost its month; words taken for the same thing that are
 * not («hice un curso» is no title, «mi jefe me enseñó» makes nobody a supervisor); another matter in the middle of a quote; a discount that only the
 * client asks for; and twenty plain questions.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {rutaLocal} from './_ruta-local.mjs';
import {charla} from './_varios-turnos.mjs';
Object.assign(process.env,{NEXT_PUBLIC_DIR_ENABLED:'true',DIR_ENABLED:'true',PRO_ENABLED:'true',ASISTENTE_COTIZACIONES:'on',ASISTENTE_FLUJOS:''});
const ruta=await rutaLocal({guiada:true,ia:async()=>{throw new Error('no model');}});
const {comprobarDocumento}=await import('../../src/lib/asistente/documento-leido.ts'),{comprobarEscrito}=await import('../../src/lib/asistente/otra-carta.ts');
const una=(k,l,d,x)=>(k==='escrito'?comprobarEscrito({tipo:'otro',nombre:'mensaje',idioma:l,texto:[x],falta:[]},d,l):comprobarDocumento({quiere:'texto',texto:[x],falta:[]},d,l,undefined,k))?.texto??'';
const revisa=(k,l,d,falsas,ciertas)=>{for(const x of falsas)assert.equal(una(k,l,d,x),'',`${d.join(' / ')} -> ${x}`);for(const x of ciertas)assert.equal(una(k,l,d,x),x,`${d.join(' / ')} -> ${x}`);};
const texto=async(l,...t)=>(await charla(ruta,t,l)).map(r=>r.texto);
const fin=async(l,...t)=>(await texto(l,...t)).at(-1);

test('dates: the month they said stays, another one is corrected, and none is added',()=>{
 for(const [l,d,x,y] of [
  ['es',['tengo que renunciar','trabajo en una panaderia','el ultimo dia es el 15 de enero'],'Mi último día será el 15 de febrero.','Mi último día será el 15 de enero.'],
  ['es',['tengo que renunciar','trabajo en una panaderia','el ultimo dia es el 15/2'],'Mi último día será el 15 de febrero.','Mi último día será el 15 de febrero.'],
  ['es',['tengo que renunciar','trabajo en una panaderia','el ultimo dia es el 15/2'],'Mi último día será el 15 de marzo.','Mi último día será el 15 de febrero.'],
  ['es',['tengo que renunciar, el ultimo dia es el 15'],'Mi último día será el 15 de febrero.','Mi último día será el 15.'],
  ['es',['digale que no puedo el 10 de enero, que mejor el 15 de febrero'],'No puedo el 10 de febrero, mejor el 15 de enero.','No puedo el 10 de enero, mejor el 15 de febrero.'],
  ['es',['digale al dueño que salgo el lunes 15 de febrero'],'Salgo el lunes 15 de febrero.','Salgo el lunes 15 de febrero.'],
  ['es',['digale al dueño que salgo del 9 al 13 de febrero'],'Salgo del 9 al 13 de marzo.','Salgo del 9 al 13 de febrero.'],
  ['en',['tell my landlord i move out february 15'],'I will move out on March 15.','I will move out on February 15.'],
  ['en',['tell my landlord i move out february 15'],'I will move out on Monday, February 15.','I will move out on February 15.'],
 ])assert.equal(una('escrito',l,d,x),y,`${d.at(-1)} -> ${x}`);
 revisa('carta','es',['carta para un hotel, empiezo el 15 de febrero'],['Puedo empezar el 15 de enero.'],['Empiezo el 15 de febrero.']);
});

test('studies and duties: a course is no title, and whoever taught them is not them',()=>{
 revisa('cv','es',['curriculum','hice un curso de uñas'],['Tengo un título en uñas.','Soy técnica en uñas.','Tengo un diploma en uñas.','Estoy certificada en uñas.'],['Hice un curso de uñas.']);
 revisa('cv','en',['resume','i took a course in accounting'],['I have a degree in accounting.','I am a certified accountant.','I am an accounting technician.'],['I took a course in accounting.']);
 revisa('cv','es',['curriculum','trabaje en un taller en Grecia','mi jefe me enseñó a soldar'],['Fui encargado de soldar.','Fui jefe de taller en Grecia.','Supervisé el taller en Grecia.','Encargado del taller en Grecia.'],['Mi jefe me enseñó a soldar.','Trabajé en un taller en Grecia.']);
 revisa('cv','es',['curriculum','fui encargada de una soda 2 años'],[],['Fui encargada de una soda 2 años.']);
 revisa('cv','es',['curriculum','se manejar'],['Tengo licencia de conducir.','Tengo licencia.','Trabajé como chofer.','Soy chofer.'],['Sé manejar.']);
 revisa('cv','en',['resume','i drive a pickup'],['I hold a driver license.','I worked as a driver.'],['I drive a pickup.']);
 revisa('cv','es',['curriculum','ayudaba a mi tia en la soda','cocino para eventos'],['Trabajaba en la soda de mi tía.','Trabajé en una soda.'],['Ayudaba a mi tía en la soda.','Cocino para eventos.']);
 revisa('cv','en',['resume','i helped my uncle paint houses'],['I worked painting houses.','I worked for my uncle.'],['I helped my uncle paint houses.']);
 revisa('cv','es',['curriculum','reparto en moto','limpio la cocina de un hotel'],['Manejo un camión.','Cocino en un hotel.','Fui cocinera en un hotel.'],['Reparto en moto.','Limpio la cocina de un hotel.']);
 revisa('cv','es',['curriculum','hablo ingles'],['Hablo francés.','Hablo inglés y alemán.'],['Hablo inglés.']);
 revisa('cv','es',['curriculum','gano 400 mil limpiando casas'],['Mi salario es de 400 mil.'],[]);
});

test('letters: who paid, what they had, which day',()=>{
 revisa('escrito','es',['me cobraron dos veces en el gimnasio, 22 mil','que les escribo'],['Pagué 22 mil.','Yo pagué dos veces 22 mil.','Cancelé el gimnasio.'],['Me cobraron dos veces 22 mil en el gimnasio.']);
 revisa('escrito','es',['cancele la cita del martes','digale al dentista'],['Ya pagué la cita del martes.','Cancelé la cita del miércoles.'],['Cancelé la cita del martes.']);
 revisa('escrito','es',['escribale a mi jefe que no voy hoy','estaba enferma'],['Tenía fiebre.','Tengo calentura.','Tuve vómitos.','Tengo gripe.'],['No voy hoy porque estaba enferma.']);
 revisa('escrito','es',['mensaje para la escuela, mi hijo tiene fiebre'],['Mi hijo tiene vómitos.','Mi hija tiene fiebre.'],['Mi hijo está enfermo.','Mi hijo tiene fiebre.']);
 revisa('escrito','es',['mi chiquita esta con fiebre','no va a la escuela'],['Mi hijo está con fiebre.'],['Mi hija está con fiebre.']);
 revisa('escrito','es',['el sabado no puedo ir','avisele a la clienta'],['El domingo no puedo ir.'],['El sábado no puedo ir.']);
 revisa('escrito','es',['no puedo ir el fin de semana','avisele a Rosa'],['No puedo ir el sábado.'],['No puedo ir el fin de semana.']);
 revisa('escrito','en',['i cant come today','tell my client'],['I cannot come tonight.'],['I cannot come today.']);
});

test('what is true, said another way, stays only with the same fact',()=>{
 revisa('cv','es',['curriculum','estudie en el colegio de Desamparados, sali en 2023'],['Me gradué en 2022.','Me gradué en la universidad en 2023.','Soy graduado universitario.'],['Estudié en el colegio de Desamparados y me gradué en 2023.']);
 revisa('cv','en',['need a cv','im 19, finished high school'],[],['I am 19 and finished high school.']);
});

test('a quote: another matter in between is answered shortly, and what was told is still there',async()=>{
 const e=await texto('es','cotizacion para un cliente, instalar un portón','el portón 250 mil','que hora es en españa?','instalacion 70 mil');
 assert.match(e[2],/^Eso no se lo puedo contestar aquí con seguridad\. Su cotización sigue igual: Instalar un portón; El portón 250 mil\./);assert.match(e[3],/= ₡320\.000/);
 const n=await texto('en','write a quote for house cleaning','2 rooms at 25 dollars each','whats the weather tomorrow','plus 15 for the oven');
 assert.match(n[2],/^I cannot answer that here for sure\. Your quote is still the same: 2 rooms at 25 dollars each\./);assert.match(n[3],/= \$65/);
 const s=await fin('es','cotizacion para un cliente, cambiar llavines','4 llavines a 12 mil','¿puedo mandarla por whatsapp?');assert.match(s,/^La envía usted/);assert.match(s,/Su cotización sigue igual: Cambiar llavines; 4 llavines a 12 mil/);
});

test('a quote: the discount the client asks for has its own words, and they decide',async()=>{
 const abre=['cotizacion para lavar tapicería','sala 45 mil y sillas 20 mil','el cliente quiere que le baje 10%'];
 assert.match(await fin('es',...abre),/La rebaja del 10% la pide el cliente, así que no la puse/);assert.doesNotMatch(await fin('es',...abre),/fecha o la cantidad/);
 const si=await texto('es',...abre,'hágale la rebaja','escribalo');assert.match(si[3],/₡58\.500/);assert.match(si[4],/Total: ₡58\.500/);assert.match(si[4],/Rebaja del 10%/);
 const no=await texto('es',...abre,'sin rebaja','escribalo');assert.doesNotMatch(no[3],/58\.500/);assert.match(no[4],/Total: ₡65\.000/);assert.doesNotMatch(no[4],/10%/);
 const en=await texto('en','quote for a client, tree trimming','3 trees at 80 dollars each','the client wants 10% off','write it','no discount','write it');
 assert.match(en[3],/you have not agreed to it/);assert.doesNotMatch(en[4],/216/);assert.match(en[5],/Total: \$240/);
});

const GENERALES=[
 ['es','que diferencia hay entre un notario y un abogado',/no la tengo verificada/],['es','puedo publicar una solicitud sin tener cuenta?',/necesita una cuenta/],
 ['es','mi vecino hizo un muro y me quita la luz, que hago',/municipalidad/],['es','quiero cambiar el nombre que sale en mi perfil',/Datos básicos.*tab=profile/s],
 ['es','como le hago para que me vean mas en la pagina',/reseñas de clientes reales/],['es','cuanto dura el trabajo de cambiar un techo',/No tengo un plazo verificado/],
 ['es','que pasa si el profesional no llega',/escríbale ese mismo día/],['es','necesito permiso para hacer un muro en mi lote?',/municipalidad del cantón/],
 ['es','mi hijo de 15 puede registrarse?',/al menos 18 años/],['es','y cuanto cobran ustedes?',/no cobra comisión/],
 ['en','should i get more than one quote',/compare at least two or three/],['en','whats a fair tip for movers',/verified figure for tips/],
 ['en','there are ants all over my kitchen',/Pest control/],['en','is there a warranty if the job goes wrong',/comes from whoever does it/],
 ['en','can i hire someone without a contract',/Put what you agree in writing/],['en','my power bill doubled this month',/Compare the usage/],
 ['en','who pays for the materials, me or him',/You agree on that before starting/],['en','how old do i have to be to have an account',/at least 18/],
 ['en','do i need an account to post a request',/you need an account/],['en','how much do you guys charge',/no commission/],
];
test('twenty plain questions, answered with no model',async()=>{for(const [l,x,re] of GENERALES){const t=await fin(l,x);assert.match(t,re,x);}});
test('and what only looks like them goes where it went',async()=>{
 assert.match(await fin('es','busco un abogado y un notario en Heredia'),/Heredia/);
 assert.doesNotMatch(await fin('es','tengo 16 personas en mi cuenta de luz'),/18 años/);
 assert.match(await fin('es','en que se diferencian ustedes de facebook'),/por servicio y cantón/);
});
