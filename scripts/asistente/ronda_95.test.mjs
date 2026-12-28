/**
 * ROUND 95 (28-Dec-2026). What a paper is left like, sums where some pay half and somebody already paid, claims of a job, and what is not shown under an
 * answer. No model is asked: the readers get what it answered.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {rutaLocal} from './_ruta-local.mjs';
Object.assign(process.env,{NEXT_PUBLIC_DIR_ENABLED:'true',DIR_ENABLED:'true',PRO_ENABLED:'true',ASISTENTE_COTIZACIONES:'on',ASISTENTE_FLUJOS:'',ASISTENTE_ORDEN:'1',ASISTENTE_PRIMERO_POR_MINUTO:'20'});
let contesta=null;const ruta=await rutaLocal({guiada:true,ia:async(m)=>{if(contesta&&/deepseek/.test(m))return {choices:[{message:{content:contesta}}]};throw Error('sin cupo');}});
const L='../../src/lib/asistente/';
const {revisar,delModelo}=await import(L+'modelo-primero.ts'),{repartoConMedias}=await import(L+'reparto-medias.ts'),{institucionesQueNoTocan}=await import(L+'instituciones.ts'),{derechoLaboral,esLaboral}=await import(L+'laboral.ts');
const P=await import(L+'papel-final.ts'),{seOfrece}=await import(L+'correccion.ts'),{pideElPapel}=await import(L+'sin-cupo.ts');
const suyos=(...xs)=>xs.map(content=>({role:'user',content})),charla=(...xs)=>xs.map((content,i)=>({role:i%2?'assistant':'user',content}));
const fallas=(texto,ch,l='es')=>revisar(texto,ch,l).fallos.map(f=>f.que).join(' ## ');
const pide=async(ms,text,locale='es',lista)=>{const j=await(await ruta.pedir({action:'propose',text,locale,platform:'web',...(lista?{lista}:{}),context:{surface:'asistente',contexto:'publico',path:'/asistente'},charla:ms,history:ms.slice(-8).map(m=>({...m,serviceId:null}))})).json();return j.replies??[];};
const conModelo=async(t,f)=>{contesta=t;try{return await f();}finally{contesta=null;}};

test('how long it lasted is not how old they are',()=>{
 const ch=suyos('recomendación para una niñera','Daniela, cuidó a mis gemelas 2 años');
 assert.match(revisar('A quien corresponda:\n\nRecomiendo a Daniela, quien cuidó a mis gemelas de 2 años.\n\n[Su nombre]',ch,'es').texto,/mis gemelas durante 2 años/);
 assert.equal(P.sinEdadInventada('Cuidó a mis gemelas de 2 años durante [tiempo].',['cuidó a mis gemelas 2 años']),'Cuidó a mis gemelas durante 2 años.');
 assert.match(revisar('Dear family,\n\nXinia took care of my 3-year-old boys.\n\n[your name]',suyos('reference letter for our nanny','Xinia, 3 years, my boys'),'en').texto,/my boys for 3 years/);
 assert.match(P.sinEdadInventada('Cuidó a mi hijo de 2 años.',['cuidó a mi hijo de 2 años']),/hijo de 2 años/);
 assert.match(P.sinEdadInventada('Cuidó a mi hijo de 2 años.',['cuidó a mi hijo, tiene 2 años']),/hijo de 2 años/);
});
test('the town of a job is not where they live',()=>{
 const t='[Your name]\n[Phone] · [Email] · Nosara\n\nI taught at a camp in Nosara.';
 assert.match(P.sinCasaInventada(t,['i taught at a camp in Nosara for 2 summers']),/\[Phone\] · \[Email\]\n/);
 assert.equal(P.sinCasaInventada(t,['i live in Nosara']),t);assert.equal(P.sinCasaInventada(t,['trabajo en mi casa en Nosara']),t);
});
test('no sentence is left cut in half',()=>{
 assert.equal(P.sinCojas('"Llego a las 10. Cualquier cosa que necesite antes de esa hora. Gracias."'),'"Llego a las 10. Gracias."');
 for(const x of ['Cualquier consulta, con gusto le atiendo.','Si necesita algo me avisa.','If you need anything let me know.'])assert.equal(P.sinCojas(x),x);
 assert.equal(fallas('"Buenas noches, [nombre del jefe]. Mañana llego tarde. Cualquier cosa que necesite, me avisa. Gracias."',suyos('un mensaje para mi jefe, mañana llego tarde')),'');
});
test('a blank with a comma inside is not cut in two',async()=>{
 const {sinClausulas}=await import(L+'papel-del-modelo.ts');
 assert.equal(sinClausulas('Durante ese período cumplió con el pago [detalle, si lo desea] y [cuidado del inmueble, si lo desea].',['cumplio']),null);
 assert.equal(sinClausulas('Vivió en el apartamento [cuál, si quiere], y cumplió con todo.',['cumplio']),'Vivió en el apartamento [cuál, si quiere].');
});
test('an endorsement that nobody gave is not theirs for one word of theirs',()=>{
 const ch=suyos('carta de recomendación para mi inquilina que se va','Priscila, 3 años','siempre pagó a tiempo');
 assert.match(fallas('A quien corresponda:\n\nPriscila fue mi inquilina 3 años. Siempre pagó a tiempo y no tengo nada que objetar sobre su comportamiento como inquilina.\n\n[su nombre]',ch),/objetar|comportamiento/);
 assert.equal(fallas('A quien corresponda:\n\nPriscila fue mi inquilina durante 3 años. Siempre pagó a tiempo.\n\n[su nombre]',ch),'');
});
test('a finished resume keeps only the blanks of how to find them',()=>{
 const ch=suyos('currículum para salonero','dos restaurantes de Escazú, 5 años en total','Randall Vindas','ya, eso es todo');
 const {texto}=revisar('Randall Vindas\n[Su teléfono] · [Su correo]\n\nPerfil\nSalonero con 5 años de experiencia en dos restaurantes de Escazú.\n\nExperiencia\nSalonero — [nombre del primer restaurante], Escazú\n[mes y año de inicio] a [mes y año de fin]\n- [Tareas que hacía]\n\nSalonero — [nombre del segundo restaurante], Escazú\n[mes y año de inicio] a [mes y año de fin]\n\nOtros datos\n[Licencia, si tiene]\n\nReferencias\n[Persona de referencia] — [Teléfono]',ch,'es');
 assert.deepEqual(texto.match(/\[[^\]]*\]/g),['[Su teléfono]','[Su correo]']);assert.doesNotMatch(texto,/Otros datos|Referencias/);assert.equal(texto.match(/Salonero, Escazú/g)?.length,1);assert.match(texto,/^Randall Vindas/);
 const en=revisar('Currículum:\n\nRandall Vindas\n[Teléfono]\n\nPerfil\nSalonero con 5 años de experiencia en dos restaurantes. Inglés: [nivel].\n\nExperiencia\nSalonero — [nombre del restaurante], Escazú. [Fecha de inicio] a [fecha de fin].\n- [Tareas que hacía]\n\nReferencias\n[Una o dos personas, con teléfono]',suyos('currículum para salonero','dos restaurantes de Escazú, 5 años','me defiendo en inglés','Randall Vindas','eso es todo'),'es').texto;
 assert.match(en,/Inglés\./);assert.match(en,/Experiencia\nSalonero, Escazú/);assert.doesNotMatch(en,/Referencias/);
 assert.equal(P.sinHuecosDeMas('Yoga teacher. Also does massage, offering [type of massage].',()=>true,true,['i also do massage']),'Yoga teacher. Also does massage.');
 const uno=revisar('Hannah Weiss, yoga teacher. Four years teaching yoga in Nosara. Classes: [what you teach]. Languages: [languages you speak]. Contact: [your phone] [your email].',suyos('help me with a cv, im a yoga teacher','4 years teaching in Nosara','Hannah Weiss','thats it'),'en').texto;
 assert.equal(uno,'Hannah Weiss, yoga teacher. Four years teaching yoga in Nosara. Contact: [your phone] [your email].');
 assert.match(P.sinHuecosDeMas('Tengo [número] años de experiencia.',()=>true,true),/\[número\]/);
});
test('«póngala completa», «final version please»: they ask for the paper',()=>{
 for(const x of ['póngala completa','póngalo final','send me the final one','final version please','démela lista'])assert.ok(pideElPapel(x),x);
 for(const x of ['ponga que soy completa','the final price is 20','ponga mi nombre'])assert.ok(!pideElPapel(x),x);
});
test('a blank taken out does not join the first two lines',()=>{
 const d='[Lugar y fecha]\nSeñor [nombre del jefe]\n[Empresa]\n\nEstimado señor [apellido]:\n\nLe solicito permiso el jueves 14.\n\nAtentamente,\nMauren [apellidos]';
 assert.match(revisar(d,charla('necesito una carta para pedir permiso el jueves 14, soy Mauren',d,'póngala completa'),'es').texto,/* Since round 97, finished, the blank heading goes. */ /^Estimado señor:\n\nLe solicito/);
});
test('what only led to a blank goes with it',()=>{
 const f=(x,...s)=>P.sinHuecosDeMas(x,()=>true,true,s);
 assert.equal(f('Mucama con 3 años de experiencia. Mis tareas han incluido [limpieza, baños].'),'Mucama con 3 años de experiencia.');
 assert.equal(f('Recibí clases con él durante año y medio y [lo que hizo bien].'),'Recibí clases con él durante año y medio.');
 assert.equal(f('Pintor de casas\nUbicación: [su zona]','pintor de casas'),'Pintor de casas');assert.match(f('Cocinera — [soda], [lugar]. [Fechas aproximadas], 5 años.'),/5 años/);assert.match(f('Inglés: [nivel]','me defiendo en inglés'),/Inglés/);
});
test('a reference with no greeting is read too',()=>{
 const ch=suyos('reference for my babysitter Fiorella','2 years, picks up the kids from school'),bien='I am pleased to recommend Fiorella for babysitting work. She has cared for my kids for two years and picks them up from school. For any questions, contact me at [your phone].';
 assert.match(fallas(bien.replace(' For any',' I always felt at ease leaving them in her care. For any'),ch,'en'),/ease/);assert.equal(fallas(bien,ch,'en'),'');
});
test('200 more, of a sale in thousands, is 200 thousand; and half up front is no split',()=>{
 const ch=suyos('vendí una moto en 900 mil, me dieron 350','después me depositaron 200 más');
 assert.equal(fallas('Con los ₡200.000 que le depositaron, le faltan ₡{{900000-350000-200000}}.',ch),'');
 assert.equal(fallas('Quote: 5 doors at 65 each, plus sanding at 80, total {{5*65+80}}. Half up front: {{(5*65+80)/2}}.',suyos('estimate for a customer: 5 doors at 65 each','sanding is 80 extra','total and half up front'),'en'),'');
});
test('asked if it is ready, the letter comes whole',()=>{
 const carta='A quien corresponda:\n\nRecomiendo a Priscila, quien fue mi inquilina 3 años.\n\nAtentamente,\n[su nombre]';
 assert.equal(revisar('Sí, ya está lista. Solo complete los corchetes.',charla('carta de recomendación para mi inquilina Priscila, 3 años',carta+'\n\n¿Agrego algo?','ya está'),'es').texto,carta);
});
test('a question they left aside is not asked again, nor the language',()=>{
 assert.equal(P.sinRepreguntar('Carta.\n\n¿Cómo se llama el lugar?','Otra.\n\n¿Cómo se llama el lugar?'),'Carta.');
 assert.equal(P.sinRepreguntar('Yoga teacher.\n\nDo you want it in English or Spanish?',''),'Yoga teacher.');
 assert.match(P.sinRepreguntar('Carta.\n\n¿Agrego la fecha?','Otra.\n\n¿Cómo se llama?'),/fecha/);
});
test('9 is not 9 a.m. until they say it',()=>{
 assert.equal(P.sinMeridiano('¿Le sirve mañana a las 9:00 a.m.? Gracias.',['puedo ir mañana a las 9']),'¿Le sirve mañana a las 9? Gracias.');
 assert.equal(P.sinMeridiano('Llego a las 9 a. m.',['a las 9 am']),'Llego a las 9 a. m.');
});
test('some pay half and one already paid: the code does it',()=>{
 const t=repartoConMedias(['6 people, the boat tour is 540','two kids go half price','one adult already paid 100'],'en');
 assert.match(t,/440/);assert.match(t,/110/);assert.match(t,/55/);assert.doesNotMatch(t,/\$|₡/);
 assert.equal(repartoConMedias(['6 people, the boat tour is 540','two kids go half price','one adult already paid 100','how much is left'],'en'),t);
 const e=repartoConMedias(['vamos 4 adultos y 2 niños, la entrada de todos son 100 mil','los niños pagan la mitad'],'es');assert.match(e,/₡20\.000/);assert.match(e,/₡10\.000/);
 const c=repartoConMedias(['somos 7 y la cena salió en 91 mil','2 son niños y pagan la mitad','uno de los adultos ya puso 20 mil'],'es');assert.match(c,/₡14\.200/);assert.match(c,/₡7\.100/);
 for(const x of [['somos 6, son 60 mil','uno paga la mitad del total'],['6 people, 540','two kids go half price','two adults paid 100'],['3 couples, 540','two kids go half price'],['quote for a client, 6 people, 540','kids half price']])assert.equal(repartoConMedias(x,'es'),null,x.join('/'));
});
test('a share where somebody is missing does not pass, although it adds up',()=>{
 const ch=suyos('6 people, the boat tour is 540','two kids go half price','one adult already paid 100');
 assert.match(fallas('Each adult pays {{(540-100)/(2+2*0.5)}} and each kid {{(540-100)/(2+2*0.5)/2}}.\n\n[[suma: 100+2*((540-100)/(2+2*0.5))+2*((540-100)/(2+2*0.5)/2) = 540]]',ch,'en'),/5 personas y son 6/);
 assert.equal(fallas('Each adult pays {{(540-100)/(3+2*0.5)}} and each kid {{(540-100)/(3+2*0.5)/2}}.\n\n[[suma: 100+3*((540-100)/(3+2*0.5))+2*((540-100)/(3+2*0.5)/2) = 540]]',ch,'en'),'');
 assert.equal(P.cuantosPonen(['somos 7','dos parejas pagan 40 cada una']),null);assert.equal(P.cuantosPonen(['8 of us rented a van','one more joined, now 9 of us']),null);
});
test('unpaid vacation: the right and the Ministry first, and no lawyer until they ask',async()=>{
 for(const [x,l,si] of [['mi patrón no me ha pagado las vacaciones','es',/vacaciones pagadas son un derecho[\s\S]*Ministerio de Trabajo/],['my boss hasnt paid my overtime','en',/Overtime is paid[\s\S]*Ministry of Labor/]]){const r=await pide([],x,l);assert.match(r[0].text,si);assert.doesNotMatch(r[0].text,/abogad|lawyer/i);assert.ok(!r[0].items?.length);}
 assert.match(derechoLaboral('me despidieron','es'),/preaviso y la cesantía dependen/);assert.ok(!esLaboral('mi vecino me debe plata'));
 const r=await conModelo('Pídalo por escrito y, si no responde, vaya a la Casa de Justicia.\n\n[[buscar: abogado]]',()=>pide(charla('la vecina hizo una pared en mi terreno','Hable con ella.'),'y si no quiere'));
 assert.match(r[0].text,/Casa de Justicia/);assert.ok(!r[0].items?.length);assert.ok(r[0].followUps.some(f=>/abogad/i.test(f.label)));
});
test('each office for its own thing',()=>{
 const no=(x,d)=>institucionesQueNoTocan(x,d).length>0;
 assert.ok(no('For taxes or social charges, confirm with the MTSS.','is it ok to pay a gardener in cash'));
 assert.ok(no('Puede acudir al Ministerio de Trabajo.','hice un trabajo en 340 mil, me dieron 120 mil'));
 assert.ok(!no('Vaya al Ministerio de Trabajo.','atiendo clientes en una tienda y mi jefe no me paga'));
});
test('who offers their work does not get a list of their competition',async()=>{
 assert.equal(seOfrece('quiero que me lleguen trabajos de pintura','es')?.tipo,'oficio');assert.equal(seOfrece('how do i get more clients for my plumbing work','en')?.tipo,'oficio');
 for(const x of ['busco trabajo de pintor','quiero que me pinten la casa','ocupo un pintor'])assert.equal(seOfrece(x,'es'),null,x);
 const r=await pide([],'quiero que me lleguen trabajos de pintura');assert.ok(!r[0].items?.length);assert.match(r[0].href,/registro/);
 assert.match((await pide(charla('quiero que me lleguen trabajos de pintura',r[0].text),'tengo que pagar algo?'))[0].text,/gratis/);
});
test('a recommendation for a nanny is a paper, not a list of nannies',async()=>{
 const r=await conModelo('"Recomiendo a [nombre] como niñera." Dígame qué hizo bien.\n\n[[buscar: niñera]]',()=>pide([],'recomendación para una niñera'));
 assert.match(r[0].text,/Recomiendo a/);assert.ok(!r[0].items?.length);
});
test('the custom goes and the advice stays',()=>{
 const {texto,fallos}=revisar("It's common, but protect yourself: ask for a signed receipt for each payment.",suyos('is it ok to pay a gardener in cash'),'en');
 assert.equal(texto,'Protect yourself: ask for a signed receipt for each payment.');assert.deepEqual(fallos,[]);
});
test('the correction did not come in time: what can go goes, and the answer is not lost',async()=>{
 let n=0;const r=await delModelo(suyos('necesito una carta para pedir permiso en el trabajo'),'es',async()=>{if(n++)throw Error('tarde');return {response:'[Lugar y fecha]\n\nEstimado(a) [nombre]:\n\nLe escribo para solicitar permiso el [fecha], por [motivo]. Para que la producción no se vea afectada, un compañero cubrirá las entregas.\n\nAtentamente,\n[su nombre]'};},{hasta:Date.now()+9000,primero:async()=>true,apoyo:false});
 assert.ok(r&&'texto' in r);assert.match(r.texto,/solicitar permiso/);assert.doesNotMatch(r.texto,/producci|compañero/);
});
test('how much is each one, after a split, goes on with that sum',async()=>{
 const r=await conModelo('The six pay 57.14 each and the two pay 28.57 each.',()=>pide(charla('8 of us rented a van for 400','Each one puts in 50.','three of us use it less','A whole share is 57.14 and a half share 28.57.'),'how much does each pay','en'));
 assert.match(r[0].text,/57\.14/);
});
test('me dieron 5, of 12 million, is 5 million',async()=>{
 const {comoLoDijo}=await import(L+'como-lo-dijo.ts');
 assert.deepEqual(comoLoDijo(['vendí un terreno en 12 millones, me dieron 5','luego 3 más']),['vendí un terreno en 12 millones, me dieron 5 millones','luego 3 millones más']);
 assert.deepEqual(comoLoDijo(['vale 12 millones','me dieron 5 días para pagar']),['vale 12 millones','me dieron 5 días para pagar']);
 assert.equal(fallas('Le faltan ₡{{12000000-5000000}}.',suyos('vendí un terreno en 12 millones, me dieron 5')),'');
});
test('how much they owe me, with the sum on screen, is that sum and not a lawyer',async()=>{
 const r=await conModelo('Le deben ₡350.000.',()=>pide(charla('vendí una moto en 900 mil, me dieron 350','Le faltan ₡550.000 por cobrar.','después me depositaron 200 más','Le faltan ₡350.000 por cobrar.'),'cuánto me deben'));
 assert.match(r[0].text,/350\.000/);
});
test('it is cheap: under 60 ms of processor with long texts',()=>{
 const xs=Array.from({length:12},(_,i)=>'trabajé en una bodega de Heredia y cuidé perros 2 años '.repeat(15)+i),largo=('Estimado equipo:\nCuidé a mis gemelas de 2 años en [lugar], de [fecha] a [fecha] y [x]. '.repeat(9)+'\n').repeat(4);
 for(const f of [()=>P.sinHuecosDeMas(largo,()=>true,true),()=>P.sinHuecosDeMas('['.repeat(2000),()=>true,true),()=>P.sinHuecosDeMas(' - en de a'.repeat(400)+'[x]',()=>true,true),()=>P.sinEdadInventada(largo,xs),()=>P.cuantosPonen(xs),()=>P.sinCasaInventada(largo,xs),()=>repartoConMedias([...xs,'los niños pagan la mitad'],'es')]){
  let ms=Infinity;for(let i=0;i<4;i++){const a=process.cpuUsage();f();const d=process.cpuUsage(a);ms=Math.min(ms,(d.user+d.system)/1000);}assert.ok(ms<60,`${ms} ms ${f}`);}
});
