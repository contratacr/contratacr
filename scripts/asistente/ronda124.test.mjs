// Round 124: how the app is used with the order off too, what is left of a salary, a quantity put right, and a resume with the name they told. No model.
import test from 'node:test';
import assert from 'node:assert/strict';
Object.assign(process.env,{NEXT_PUBLIC_DIR_ENABLED:'true',DIR_ENABLED:'true',PRO_ENABLED:'true',ASISTENTE_COTIZACIONES:'on',ASISTENTE_FLUJOS:'',ASISTENTE_PRIMERO_POR_MINUTO:'20'});
delete process.env.ASISTENTE_ORDEN;
const {cargar}=await import('./_carga.mjs'),raiz=new URL('../../',import.meta.url),c=f=>cargar(raiz,{})(`lib/asistente/${f}`);
const {loQueQueda,deLaCasa,notaEscolar,conCantidadCorregida}=await c('de-la-casa.ts'),{conSuNombre}=await c('nada-se-pierde.ts'),{sinAndamio}=await c('sin-andamio.ts'),{YA_SIN_MAS}=await c('sin-cupo.ts'),{facturaConMontos}=await c('limites.ts'),{pideDecirle}=await c('otra-carta.ts');
const {rutaSinModelo,charlaLocal}=await import('./_charla-local.mjs'),ruta=await rutaSinModelo();

test('the screens of the app, with the order off',async()=>{
 const di=async(t,l='es')=>(await charlaLocal(ruta,t,l)).at(-1);
 assert.match(await di(['cómo comparto mi perfil']),/^En Mi panel, toque "Compartir"/);
 assert.match(await di(['cómo comparto mi perfil','y en whatsapp?']),/por WhatsApp/);
 assert.match(await di(['cuántos servicios puedo poner','y si quiero quitar uno']),/Quitar servicio|basurero/);
 assert.match(await di(['how do I add photos of my work'],'en'),/Success stories[\s\S]*tab=photos/);
 assert.match(await di(['donde cambio mi horario','los domingos no atiendo']),/Horario de atención/);
 assert.match(await di(['como cambio el horario de mi negocio','ahora los sábados abrimos de 8 a 12 nada más']),/ponga las horas de cada día/);
 assert.match(await di(['como pongo desde que precio trabajo','y las provincias donde trabajo?']),/provincia/);
 assert.match(await di(['can i hide my profile for a while','will i lose my reviews'],'en'),/^No: with "Disable account"/);
 assert.match(await di(['publique una solicitud y me equivoque, como la corrijo','y como la cierro despues']),/Cerrar solicitud/);
 assert.match(await di(['how do i leave a review for someone i hired','can they delete it'],'en'),/^No: whoever manages that profile cannot delete/);
 assert.match(await di(['cuanto me queda si gano 350 mil al mes y pago 140 mil de alquiler']),/= ₡210\.000[\s\S]*(?<!cotizar)$/);
 // Advice, a search and a paper on screen are not of the app.
 for(const q of ['cómo subo mis precios sin que se me vayan los clientes','ocupo un electricista en Heredia','cómo comparto gastos con mi pareja'])assert.doesNotMatch(await di([q]),/En Mi panel|En "Servicios"/,q);
});
test('what is left of a salary, and never the sum of all of it',()=>{
 const a='como hago un presupuesto si gano 350 mil al mes',b='pago 140 mil de alquiler y 60 mil de comida';
 assert.match(loQueQueda(a,[],'es'),/₡350\.000/);assert.match(loQueQueda(b,[a],'es'),/₡350\.000 − ₡140\.000 − ₡60\.000 = ₡150\.000/);assert.match(loQueQueda('cuanto me queda',[a,b],'es'),/= ₡150\.000/);
 assert.match(loQueQueda('i pay $900 rent and $300 food',['help me budget, i make $2000 a month'],'en'),/= \$800\./);
 assert.match(loQueQueda('pago 300 mil de alquiler y 100 mil de comida',[a],'es'),/₡50\.000 más de lo que gana/);
 for(const [q,antes] of [['cuanto me queda',['gano 2 mil la hora']],['ocupo un presupuesto para pintar la casa',[]],['gano 500 mil, cuanto me toca de aguinaldo',[]],['y si trabajo 3 dias',[a,b]],['cuanto me queda',['le cobro 80 mil a un cliente','gasto 20 mil']]])assert.equal(loQueQueda(q,antes,'es'),null,q);
});
test('cooked food, and what a fraction is',()=>{
 const s=deLaCasa('how long can cooked rice stay in the fridge','','en');assert.match(s,/3 to 4 days/);assert.match(deLaCasa('can i freeze it',s,'en'),/^Yes/);assert.match(deLaCasa('cuanto dura el arroz cocinado en la refri','','es'),/3 a 4 días/);
 for(const q of ['cuanto dura la carne cruda en la refri','quien arregla una refri','cuanto cuesta un pollo'])assert.equal(deLaCasa(q,'','es'),null,q);
 assert.match(deLaCasa('what should i ask in a job interview at the end','','en'),/next step/);for(const q of ['que me preguntan en una entrevista','que le pregunto a una niñera en la entrevista'])assert.equal(deLaCasa(q,'','es'),null,q);
 const f=deLaCasa('me ayuda a explicarle a mi hija que es una fraccion','','es');assert.match(f,/1\/4/);assert.match(deLaCasa('otro ejemplo',f,'es'),/3\/8/);assert.equal(deLaCasa('como sumo fracciones que es 1\/2 mas 1\/4','','es'),null);
 assert.equal(pideDecirle('me ayuda a explicarle a mi hijo que es un verbo'),false);assert.equal(pideDecirle('quiero explicarle que no puedo ir'),true);
});
test('the note for the school has only what they told',()=>{
 const a='hagame una constancia de que mi hijo no fue a la escuela por gripe';
 assert.match(notaEscolar([a],'es'),/mi hijo \[nombre de su hijo\] no asistió a la escuela \[días que faltó\] por gripe\./);
 const x=notaEscolar([a,'se llama Mateo Prueba, falto lunes y martes','la maestra es la niña Rosa'],'es');assert.match(x,/Para la niña Rosa:\nHago constar que mi hijo Mateo Prueba no asistió a la escuela el lunes y el martes por gripe\./);assert.match(x,/Falta: su nombre\./);
 assert.equal(notaEscolar([a,'cuanto cuesta un taxi'],'es'),null);assert.equal(notaEscolar(['busco escuela para mi hijo'],'es'),null);
});
test('a quantity put right is the one of the line',()=>{
 assert.deepEqual(conCantidadCorregida(['catering para 40 personas a 6500 por persona','son 35 personas','sumele 25 mil de meseros']),['catering para 35 personas a 6500 por persona','sumele 25 mil de meseros']);
 assert.deepEqual(conCantidadCorregida(['factura por 6 horas de tutoria a 7 mil la hora','fueron 8 horas, no 6']),['factura por 8 horas de tutoria a 7 mil la hora']);
 for(const xs of [['pintar 3 cuartos a 50 mil','son 2 personas'],['20 personas a 5 mil y 10 personas a 3 mil','son 25 personas'],['6 horas a 7 mil','y 2 horas de viaje']])assert.deepEqual(conCantidadCorregida(xs),xs);
});
test('a resume: the name they told, and the ways of asking for all of it',()=>{
 const p='[Your name]\n[your phone]\n\nExperience\nCashier, 2014-2016';
 assert.match(conSuNombre(p,['help me','my name is Daniel Sample'],''),/^Daniel Sample\n/);assert.match(conSuNombre(p,['me llamo ana prueba y vivo en Grecia'],''),/^Ana Prueba\n/);assert.match(conSuNombre(p,['i was a cashier'],''),/^\[Your name\]/);
 for(const x of ['write the whole thing','paselo otra vez completo'])assert.ok(YA_SIN_MAS.test(x),x);assert.ok(!YA_SIN_MAS.test('write my resume'));
 assert.equal(sinAndamio('cv largo por favor. Luis Prueba, Cartago').texto,'Luis Prueba, Cartago');
 assert.ok(facturaConMontos('make an invoice, 5 hours of plumbing at 15000 colones an hour plus parts 22500'));assert.ok(!facturaConMontos('hágame una factura'));
});
test.after(()=>ruta.cerrar());
