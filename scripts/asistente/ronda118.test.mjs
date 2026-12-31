// Round 118: a place added to a resume, a loan that is collected, the order to collect in English, what a driver's license asks for, and the prices of that round.
import test from 'node:test';
import assert from 'node:assert/strict';
import {cargar} from './_carga.mjs';
// As production runs: the assistant only guides.
Object.assign(process.env,{NEXT_PUBLIC_DIR_ENABLED:'true',DIR_ENABLED:'true',PRO_ENABLED:'true',ASISTENTE_COTIZACIONES:'on',ASISTENTE_FLUJOS:''});
const carga=cargar(new URL('../../',import.meta.url));
const {documentoEnCurso,textoEnCurso}=await carga('lib/asistente/documento-en-curso.ts');
const {mensajeParaAlguien}=await carga('lib/asistente/texto-para-copiar.ts');
const {arancel,requisitos}=await carga('lib/asistente/arancel.ts');
const {default:precios}=await carga('lib/asistente/tools/general/ver_precios.ts');
const cv=(l,...x)=>documentoEnCurso(x.slice(0,-1),x.at(-1),l,x.slice(1).map(()=>null));
const cobro=(t,l='es')=>mensajeParaAlguien(t,{antes:[],dichos:[],lista:false,libro:()=>null,l})??'';

test('a place added to a resume is where they live, and it stays in the text',()=>{
 for(const x of ['Cartago','agregue Cartago','vivo en Cartago']){const k=cv('es','haga mi currículum: cocinera, 5 años',x);assert.equal(k.nombre,null,x);assert.match(textoEnCurso(k,'es',null),/Vivo en Cartago\./,x);}
 assert.match(textoEnCurso(cv('en','resume: driver, 10 years','Cartago'),'en',null),/I live in Cartago\./);
 assert.match(textoEnCurso(cv('es','haga mi currículum: cocinera, 5 años','en san carlos'),'es',null),/Cocinera, 5 años en San Carlos\./);
 const dos=textoEnCurso(cv('es','haga mi currículum: cocinera, 5 años','Cartago','agregue Heredia'),'es',null);assert.match(dos,/Vivo en Heredia/);assert.doesNotMatch(dos,/Cartago/);
});
test('a name is still a name, and nothing else is read as a place',()=>{
 assert.equal(cv('es','haga mi currículum: cocinera, 5 años','Sofía Mora').nombre,'Sofía Mora');
 for(const x of ['inglés básico','bachillerato','cocina italiana'])assert.ok(!cv('es','haga mi currículum: cocinera, 5 años',x).datos.some(d=>/^Vivo en/.test(d.texto)),x);
 assert.ok(!cv('es','haga mi currículum: cocinera, 5 años','trabajé en Cartago').datos.some(d=>/^Vivo en/.test(d.texto)));
});
test('a place told after asking for something else is of that',()=>{
 const k=documentoEnCurso(['make my resume','need a plumber'],'in Grecia','en',undefined,[null,'trabajo',null]);assert.ok(!k?.datos.some(d=>/live in/.test(d.texto)));
});
test('a loan is not the payment of a job',()=>{
 for(const t of ['cóbrele a Pablo los 35 mil que le presté','mensaje para cobrarle a mi primo un préstamo de 35 mil'])assert.match(cobro(t),/por el préstamo que le hice\. Quedan pendientes ₡35\.000/,t);
 assert.match(cobro('cóbrele a Pablo los 35 mil que le presté'),/"Hola, Pablo\./);
 assert.match(cobro('write a message to collect the $200 I lent Mike','en'),/Hello, Mike\. I am writing about the money I lent you\. \$200 is still pending/);
 assert.match(cobro('cóbrele a Pablo los 35 mil que me debe'),/pago del trabajo de \[qué hizo\]\. Quedan pendientes ₡35\.000/);
 assert.match(cobro('mensaje para mi vecina, que me devuelva los 20 mil que le presté'),/por el préstamo que le hice\. Quedan pendientes ₡20\.000/);
 assert.match(cobro('remind Tom about the 150 dollars I loaned him','en'),/Hello, Tom\. I am writing about the money I lent you\. \$150/);
 assert.match(cobro('write to Laura to collect the $300 she owes me for painting','en'),/Hello, Laura\. .*payment for painting\. \$300/);
 assert.equal(cobro('mensaje para pedirle a mi hermano que me preste 50 mil'),'');
});
test('"text Sara to collect" writes the message, with what it is for if they said it',()=>{
 assert.match(cobro('text Sara to collect the 40 dollars she owes me','en'),/Hello, Sara\. .*\[what you did\]\. \$40 is still pending/);
 assert.match(cobro('text Sara to collect the $40 she owes me for the cleaning','en'),/payment for the cleaning\. \$40/);
 assert.equal(cobro('text me when someone answers','en'),'');
});
test('what a license asks for is of the office that gives it, and nothing is stated as verified',()=>{
 for(const [t,l] of [['what do I need to get a driver\'s license','en'],['I\'m American, can I use my license here to drive?','en'],['how do I renew my driver\'s license','en'],['qué requisitos piden para la licencia de conducir','es']]){const r=requisitos(t,'',l);assert.ok(r,t);assert.match(r.texto,/MOPT/);assert.doesNotMatch(r.texto,/\d|₡|\$/);}
 for(const l of ['es','en']){
  const antes=arancel(l==='es'?'cuánto cuesta la licencia de conducir':'how much does it cost to get a drivers license',l).texto,r=requisitos(l==='es'?'soy extranjero':'im a foreigner with a us license',antes,l);
  assert.match(r.texto,l==='es'?/licencia de su país/:/license from your country/);
  assert.ok(requisitos(l==='es'?'me piden dictamen médico?':'do i need a medical exam',r.texto,l).texto.length<160);
 }
 for(const t of ['soy extranjero','necesito quien me dé clases para la licencia de conducir','agregue licencia de conducir al currículum'])assert.equal(requisitos(t,'','es'),null,t);
 assert.equal(requisitos('soy extranjero',arancel('cuánto cuesta sacar el pasaporte','es').texto,'es'),null);
});
const dice=async(servicio,trabajo,locale)=>(await precios.propose({servicio,lugar:'',trabajo},{locale,pregunta:trabajo})).text;
test('the prices of the guides that got sources, in both languages',async()=>{
 assert.match(await dice('plomeria','cuánto cobra un plomero por hora','es'),/2 precios publicados de "Fontanero por hora"/);
 assert.match(await dice('plomeria','how much does a plumber charge per hour','en'),/"Plumber by the hour".*per hour/);
 // The service alone is not taken for the price of its hour.
 assert.match(await dice('plomeria','cuánto cuesta un plomero','es'),/Destaqueo.*el típico es/s);
 assert.match(await dice('electricidad','cuánto cobra un electricista por ir a revisar','es'),/de ₡20\.000 a ₡30\.000 por visita/);
 assert.match(await dice('electricidad','cuánto me sale que venga un electricista a ver qué pasa con la luz','es'),/de ₡20\.000 a ₡30\.000 por visita/);
 assert.match(await dice('electricidad','how much does an electrician charge just to come look','en'),/₡20,000 to ₡30,000 per visit/);
 assert.match(await dice('plomeria','how much is it to find a hidden water leak','en'),/"Leak detection/);
 // Four sources since 31 December (one closed its site to AI readers): a span, no typical price.
 assert.match(await dice('peluqueria_canina','grooming para un perro pequeño','es'),/4 precios publicados.*de ₡12\.000 a ₡18\.000/);assert.match(await dice('peluqueria_canina','dog grooming price for a small dog','en'),/₡12,000 to ₡18,000/);
});
