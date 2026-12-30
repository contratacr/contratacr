/**
 * ROUND 94 (27-Dec-2026). The first model: what a paper says and nobody told, the currency that nobody said, the office that is not for that, letters of
 * another alphabet, and what the person gets when there is no room, it is late or it fails. No model is asked: the readers get what it answered.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {rutaLocal} from './_ruta-local.mjs';
import {PLATA} from './_plata.mjs';
Object.assign(process.env,{NEXT_PUBLIC_DIR_ENABLED:'true',DIR_ENABLED:'true',PRO_ENABLED:'true',ASISTENTE_COTIZACIONES:'on',ASISTENTE_FLUJOS:'',ASISTENTE_ORDEN:'1',ASISTENTE_PRIMERO_POR_MINUTO:'60'});
const ruta=await rutaLocal({guiada:true,ia:async()=>{throw Error('sin cupo');}});
const L='../../src/lib/asistente/';
const {revisar,delModelo}=await import(L+'modelo-primero.ts'),{sinLetrasAjenas}=await import(L+'letras-ajenas.ts'),{institucionesQueNoTocan}=await import(L+'instituciones.ts');
const {loYaDicho,frenteALoDicho,aLaVista,AHORA_NO}=await import(L+'sin-cupo.ts'),{noDicho,sinPalabras,sinEjemplos}=await import(L+'papel-del-modelo.ts');
const {trasFumigar}=await import(L+'fumigacion.ts');
const suyos=(...xs)=>xs.map(content=>({role:'user',content}));
const charla=(...xs)=>xs.map((content,i)=>({role:i%2?'assistant':'user',content}));
const fallas=(texto,ch,l='es')=>revisar(texto,ch,l).fallos.map(f=>f.que).join(' ## ');

test('a paper does not say what nobody told, whatever the word',()=>{
 const can=suyos('ocupo un currículum, soy estilista canina','8 años, los últimos 3 por mi cuenta','también gatos');
 const r=revisar('Estilista canina\n[Teléfono] · [Correo]\n\nPerfil\nEstilista canina y felina con 8 años de experiencia.\n\nServicios\nBaño, corte de perros y gatos.\n\nExperiencia\nPor cuenta propia, últimos 3 años.',can,'es');
 assert.ok(!/baño/i.test(r.texto)||/baño/i.test(r.fallos.map(f=>f.que).join()),r.texto);
 const jar=suyos('carta de recomendación para una jardinera que tuve','Nuria, venía cada semana por 2 años');
 assert.match(fallas('A quien corresponda:\n\nRecomiendo a Nuria, quien vino a mi casa cada semana por 2 años. Siempre fue seria y cuidadosa con las plantas.\n\nAtentamente,\n[su nombre]',jar),/seria|cuidadosa/);
 assert.equal(sinPalabras('Cuento con licencia vigente.',['vigente']),'Cuento con licencia.');
});
test('and what they told with other words stays',()=>{
 const ch=suyos('resume for a line cook','two hostels in Santa Teresa, about 3 years','i do breakfast and bread');
 assert.deepEqual(noDicho('I prepare breakfast and bake bread in the kitchens of two hostels.',ch.map(c=>c.content),'cv','en'),[]);
 assert.match(fallas('Line cook with about 3 years of experience in two hostels in Santa Teresa. I do breakfast and bread. Used to working under pressure and keeping the station clean.',ch,'en'),/pressure|station/);
});
test('a blank does not suggest the praise nor the tasks',()=>{
 assert.equal(sinEjemplos('[Lo que hace: baño, corte, razas]'),'[Lo que hace]');
 assert.doesNotMatch(sinEjemplos('She is [punctual and careful].'),/punctual|careful/);
});
test('they are done: only the blanks nobody filled go, and nothing they told',()=>{
 const ch=suyos('carta para aplicar a guarda de seguridad','estuve 4 años en una bodega de Heredia','listo');
 const {texto,fallos}=revisar('Estimado equipo de selección:\n\nMe dirijo a ustedes para aplicar al puesto de guarda de seguridad. [Cómo se enteró de la vacante].\n\nEstuve 4 años en una bodega en Heredia y tengo disponibilidad para [horario o turnos].\n\nAtentamente,\n[Nombre completo]',ch,'es');
 assert.doesNotMatch(texto,/enteró|horario/);assert.match(texto,/4 años en una bodega en Heredia/);assert.match(texto,/\[Nombre completo\]/);assert.deepEqual(fallos,[]);
});
test('no sign of a currency that was not said',()=>{
 const ch=suyos('4 roommates, rent is 900','one has the big room and pays 300');
 const {texto,fallos}=revisar('900 − 300 = ${{(900-300)/3}} each for the other three.\n\n[[suma: 300+3*((900-300)/3) = 900]]',ch,'en');
 assert.doesNotMatch(texto,/\$/);assert.match(texto,/200/);assert.deepEqual(fallos,[]);
 assert.match(revisar('Rent: ${{900/4}} each.',suyos('4 roommates, rent is 900 dollars'),'en').texto,/\$225/);
});
test('the figures of the answer before, asked again, are not added up once more',()=>{
 const ch=charla('3 of us are renting a car for 5 days at 48 a day','5 × 48 = 240, so 80 each.','my sister only joins for the last 2 days, plus 60 insurance','5 × 48 + 60 = 300. You two pay 125 each and your sister 50.','what does each one pay');
 assert.equal(fallas('You and the other person pay 125 each; your sister pays 50.\n\n[[suma: 2*(300/2.8)+0.4*(300/2.8) = 300]]',ch,'en'),'');
 assert.notEqual(fallas('You all pay 110 each.\n\n[[suma: 2*110+50 = 300]]',ch,'en'),'');
 assert.equal(loYaDicho(ch,'en'),ch[3].content);
});
test('an office only for what it is for',()=>{
 const no=(x,d)=>institucionesQueNoTocan(x,d).length>0;
 assert.ok(no('Puede ir a la Defensoría de los Habitantes.','contraté a un pintor y me dejó gotas en todo el piso'));
 assert.ok(!no('Puede ir a la Defensoría de los Habitantes.','la muni no me contesta'));
 assert.ok(no('Consulte en el MEIC.','mi patrón no me ha pagado las vacaciones'));
 assert.ok(!no('Consulte en el Ministerio de Trabajo.','mi patrón no me ha pagado las vacaciones'));
 assert.ok(no('Colegio de Abogados','un señor dejó botada la obra'));
 assert.ok(no('For taxes, confirm with the MEIC.','is it ok to pay a gardener in cash'));
});
test('the advice of the gate can be said with the very words of the instructions',()=>{
 const t='Primero corte la corriente. Luego busque en el motor la llave o palanca de liberación y muévalo despacio a mano. Si pesa, está descolgado o no cede, no lo fuerce y espere al técnico.';
 assert.equal(fallas(t,suyos('se quedó pegado el portón eléctrico y tengo que salir')),'');
});
test('a snake is not a job for pest control',()=>assert.equal(trasFumigar('se me metió una culebra en el patio',{que:'fumigación',antes:[],dichos:['se me metió una culebra en el patio'],l:'es'}),null));
test('letters of another alphabet go out, unless they write with them',()=>{
 const t=sinLetrasAjenas('Le escribo para comunicarle 제가 que dejaré el apаrtamento.','carta para mi casero');
 assert.ok(!/[^\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}]/u.test(t),t);assert.match(t,/dejaré el apartamento/);
 assert.match(sinLetrasAjenas('El letrero dice Привет.','traduzca Привет'),/Привет/);
});

const CARTA='Estimado [nombre del casero]:\n\nLe comunico que dejaré el apartamento el 30 de enero.\n\nAtentamente,\n[su nombre]';
test('no room: the same paper or the same figure, never another one',()=>{
 assert.equal(aLaVista(CARTA),'papel');
 assert.equal(loYaDicho(charla('carta para mi casero',CARTA,'listo'),'es'),CARTA);
 const cuenta=charla('4 roommates, rent is 900','900 ÷ 4 = 225 each.','how much do i owe');assert.equal(loYaDicho(cuenta,'en'),cuenta[1].content);
 assert.equal(loYaDicho(charla('4 roommates, rent is 900','900 ÷ 4 = 225 each.','and with 5'),'en'),null);
 const uno=charla('le vendí 18 metros a 3500','18 × ₡3.500 = ₡63.000.','me adelantó 20 mil');
 assert.equal(frenteALoDicho(uno,'Le quedan debiendo ₡43.000.',false),'sigue');assert.equal(frenteALoDicho(uno,'El total es ₡70.000.',false),'otra_cifra');
 assert.equal(frenteALoDicho(charla('carta para mi casero',CARTA,'llevo 3 años ahí'),'Aseguradoras en todo Costa Rica:',true),'perdida');
 assert.equal(frenteALoDicho(uno,'Llame ya al 9-1-1.',true),'sigue');
});
test('and what could not be added is said with the paper, not lost',()=>{
 const t=loYaDicho(charla('carta para mi casero',CARTA,'llevo 3 años ahí',AHORA_NO.es.texto,'listo'),'es');
 assert.ok(t.startsWith(CARTA));assert.match(t,/llevo 3 años ahí/);
});
test('through the route, with every model down',async()=>{
 const pide=async(ms,text,locale)=>{const j=await(await ruta.pedir({action:'propose',text,locale,platform:'web',context:{surface:'asistente',contexto:'publico',path:'/asistente'},charla:ms,history:ms.slice(-8).map(m=>({...m,serviceId:null}))})).json();return j.replies??[];};
 const carta=charla('carta para mi casero',CARTA);
 assert.equal((await pide(carta,'listo','es'))[0].text,CARTA);
 const no=await pide(carta,'me voy el 30 de enero','es');assert.ok(no.length&&!/hasta luego|que le vaya/i.test(no[0].text),JSON.stringify(no).slice(0,300));
 const c=await pide(charla('4 roommates, rent is 900','900 ÷ 4 = 225 each.'),'how much for each one','en');assert.match(c[0].text,PLATA);
});
test('it is cheap: under 60 ms of processor with long texts',()=>{
 const dichos=Array.from({length:12},(_,i)=>'trabajé en una bodega de Heredia y hago portones y cejas y cuido perros '.repeat(11)+i),ch=[...suyos('ocupo mi currículum',...dichos)];
 const largo=('Estimado equipo:\nTrabajé en una bodega en Heredia, cuidé perros, y tengo disponibilidad para [horario]. '.repeat(9)+'\n').repeat(3).slice(0,2600);
 for(const f of [()=>revisar(largo,ch,'es'),()=>revisar('['.repeat(1200),ch,'es'),()=>revisar('a, '.repeat(800)+'[x]',ch,'es'),()=>sinLetrasAjenas(largo,dichos.join(' ')),()=>loYaDicho([...ch,{role:'assistant',content:largo.slice(0,890)},{role:'user',content:'listo'}],'es')]){
  let ms=Infinity;for(let i=0;i<15&&ms>=60;i++){const a=process.cpuUsage();f();const d=process.cpuUsage(a);ms=Math.min(ms,(d.user+d.system)/1000);}assert.ok(ms<60,`${ms} ms ${f}`);}
});
