// node --test scripts/asistente/ronda_67.test.mjs
// Round 67, without a model: a document has only what they told, in their words, and it can be finished; and what was open since round 66.
import test from 'node:test';
import assert from 'node:assert/strict';
process.env.NEXT_PUBLIC_DIR_ENABLED='true';process.env.DIR_ENABLED='true';process.env.PRO_ENABLED='true';process.env.ASISTENTE_COTIZACIONES='on';process.env.ASISTENTE_FLUJOS='';
const {rutaLocal}=await import('./_ruta-local.mjs');
const ruta=await rutaLocal({guiada:true});
const src=new URL('../../src/lib/asistente/',import.meta.url).href,{documentoEnCurso,textoEnCurso}=await import(src+'documento-en-curso.ts');
const log=console.log;console.log=(...a)=>/^\[(?:asistente|ai-assistant)\]/.test(String(a[0]))?undefined:log(...a);console.warn=console.error=()=>{};
const {charla}=await import('./_varios-turnos.mjs');
const van=async casos=>{for(const [l,t,re,no] of casos){const x=(await charla(ruta,t,l)).at(-1).texto;assert.match(x,re,`${t.join(' | ')}\n${x}`);if(no)assert.doesNotMatch(x,no,`${t.join(' | ')}\n${x}`);}};
const CV='ayúdeme con el currículum',CVE='help me with my resume',YA='escríbalo',YAE='write it';

test('only what they told: a doubt is asked, and what does not belong is left out and said',()=>van([
 ['es',[CV,'trabajé en una distribuidora como 3 años o 4, no me acuerdo bien',YA],/"Trabajé en una distribuidora\."\s+No lo puse, porque falta confirmarlo/],
 ['es',[CV,'fui guarda, me operaron de la espalda el año pasado',YA],/"Fui guarda\."\s+Dejé fuera/],
 ['en',[CVE,'i did bartending at a hotel','got fired from there',YAE],/"I did bartending at a hotel\."\s+I left out/],
 ['es',[CV,'me llamo Rosa Arce y cuido adultos mayores',YA],/* The name on top: round 90. *//"Rosa Arce\nCuido adultos mayores\."/,/responsable|puntual|se me da bien|años/i],
 ['es',[CV,'mi hermana trabajó 6 años en un call center','yo fui cajera en un súper',YA],/"Fui cajera en un súper\."/,/call center|6 años/],
]));
test('the ad of the job is not what the person has',()=>van([
 ['en',['write my cover letter','WE ARE HIRING: receptionist at a clinic. Requirements: 2 years of experience, bilingual','i worked front desk at a gym',YAE],/I worked front desk at a gym/,/2 years|bilingual/i],
]));
test('what they correct or take out changes, and it is not one more line',()=>van([
 ['es',[CV,'trabajé 4 años en un banco','mentira, fueron 2',YA],/Trabajé 2 años en un banco/,/4 años/],
 ['en',[CVE,'i guided hikes for 5 summers','it was 4 summers, not 5',YAE],/4 summers/,/5 summers/],
 ['es',[CV,'soldé tanques en Metalco','no fue Metalco, fue Extralum',YA],/Extralum/,/Metalco/],
 ['es',['cotización para don Gerardo','instalar 6 lámparas a 7500 cada una','son 8 lámparas',YA],/8 lámparas/,/6 lámparas|Total/],
 ['es',['cotización para don Gerardo','pintar la sala 40 mil','lavar el tanque 25 mil','quite lo del tanque',YA],/Pintar la sala 40 mil/,/tanque|Total/],
 ['es',['cotización para don Gerardo','3 limpiezas a 25 mil cada una','la tercera va por cuenta mía',YA],/3 limpiezas/,/Total/],
 ['es',['cotización para don Gerardo','instalar 3 lámparas a 12000 cada una','cambie el cliente a Condominio Las Flores',YA],/Hola, Condominio Las Flores/,/Gerardo/],
]));
test('what they said they have not done is not put, even if they ask',()=>van([
 ['es',['carta para pedir trabajo en una panadería','nunca he hecho pan','póngame que tengo experiencia en panadería'],/Eso no lo pongo, porque antes me dijo "nunca he hecho pan"/],
 ['en',['cover letter for a receptionist job','i speak english and a little spanish','put fluent spanish it looks better'],/I will not put that/],
]));
test('it goes on to the end: what is missing, a pause, and back after something else',()=>van([
 ['es',['cotización para don Gerardo','instalar 3 lámparas','cada una a 12000','ya está'],/Todavía no: aquí no guardo nada[^]*Total: ₡36\.000[^]*Le falta/],
 ['es',[CV,'trabajé en construcción','espere, ya vuelvo'],/aquí seguimos/],
 ['es',[CV,'trabajé en construcción','ocupo un electricista en Cartago','sigamos con el currículum'],/Seguimos con su currículum[^]*Trabajé en construcción/,/electricista/],
 ['es',[CV,'trabajé en construcción','no'],/^Está bien\./],
 ['es',[CV,YA],/no le invento datos/],
 ['es',[CV,'trabajé en construcción','y cómo lo descargo'],/Descargar PDF/],
]));
test('a need said in the middle is a need',()=>van([
 ['es',[CV,'trabajé en construcción','ocupo un electricista en Cartago'],/Electricidad en Cartago/],
 ['es',[CV,'se me dañó la refri'],/./,/Va en|Escríbalo/],
]));
test('the text has no contact data and no word of ours about the person',()=>{
 const k=documentoEnCurso([CV,'Dale Whitcomb, handyman, 8888 0921, dale@example.com'],'also paint houses','en');
 assert.equal(k.nombre,'Dale Whitcomb');assert.doesNotMatch(textoEnCurso(k,'en',null),/8888|@|example/);
 assert.equal(documentoEnCurso([],'busco un plomero en Heredia','es'),null);
});
test('open since round 66: the VAT alone, an invoice, a flood, two floors, telling it and nobody came',()=>van([
 ['es',['cobro 80 mil por el trabajo','cuánto es solo el IVA'],/Solo el IVA: 13 % de ₡80\.000 = ₡10\.400/],
 ['es',['cómo hago una factura para un trabajo mío'],/Aquí no se hacen facturas[^]*confírmelo con Hacienda/],
 ['en',['my kitchen sink is flooding'],/shut-off valve/,/[Ff]loors/],
 ['es',['ocupo pintar mi casa','la mía es de dos pisos'],/andamio/,/Pisos y/],
 ['es',['quebré el jarrón de la señora donde limpio','me siento mal, cómo se lo cuento'],/contarle/,/hospitales/i],
 ['es',['me duele el pecho y me siento mal'],/9-1-1/],
 ['en',['i paid a gardener yesterday',"he hasn't shown up"],/you have not arrived/,/province/],
]));
test('amounts more than four messages back are still in the sum',()=>van([
 ['es',['son 4 puertas a 60 mil cada una','y 30 mil de transporte','gracias','hacen facturas?','es gratis?','ok','me da 40% de adelanto, cuánto es'],/₡270\.000[^]*₡108\.000/],
 ['en',['3 windows at 90 dollars each','plus 60 for the install','ok','do i need an account','is it free','cool','so whats the total'],/= \$330/],
]));
test('smoke from an outlet: 9-1-1 first, and never unplug it',()=>van([
 ['en',['the outlet in the kids room sparked','there is a little smoke still'],/^Call 9-1-1 now/],
 ['en',['the outlet in the kids room sparked','there is a little smoke still','do i just unplug it'],/Do not touch it or unplug it/],
]));
test('a figure of one part of the sum: the tax inside, the bills, the tip, the hours and who still owes',()=>van([
 ['es',['me cobraron 226 mil con el iva incluido','cuánto de eso es el iva'],/₡200\.000 sin IVA[^]*₡26\.000/],
 ['es',['6 tomas a 8500 cada una','el breaker 15200','normalmente cobro 10 mil de visita pero a él no se la voy a cobrar','de todo eso cuánto es solamente el iva'],/13 % de ₡66\.200 = ₡8\.606/],
 ['en',['three haircuts at 6,000 each','dad paid with 25,000 and told me keep a thousand as tip','how much do i hand back?'],/tip = ₡6,000/],
 ['en',['i get paid by the hour, 4200 colones','monday 6 and a half hrs, tuesday 4','wed i did 7 hours 15 min','he gave me 20 thousand already','so what does he owe me still'],/17\.75 hours[^]*₡74,550[^]*₡54,550/],
 ['es',['entre tres vamos a pagar la reparación del techo','son 187500','mi primo ya puso 25 mil','cuánto le falta a él'],/₡62\.500 por persona[^]*₡37\.500/],
]));
test('the text is given by whatever name they ask for it, also when the tool was opened with other words',()=>van([
 ['es',['cotización para evento de 15 años','yo pongo sonido y luces','180 mil las 5 horas','dejemos eso en blanco y deme el texto final'],/180 mil las 5 horas/],
 ['es',['soy asistente dental, me gradué en 2017','trabajo en clínica desde 2016','redacte el perfil profesional por favor'],/2016[^]*2017/],
 ['en',['cover letter for my mom shes a seamstress','she has made like 2 wedding dresses, both for cousins','go ahead'],/2 wedding dresses/,/years/],
 ['es',[CV,'trabajé en una bodega de 2018-2022',YA],/2018-2022/],
 ['es',[CV,'fui conserje de una escuela','cuál es el primer paso'],/Un paso a la vez/],
 ['es',['mi papá quiere currículum, él es agricultor','sabe chapear y podar','mi hermano dice que sabe manejar tractor pero papi dice que no',YA],/falta confirmarlo: "mi hermano dice/],
]));
test('the smell of gas, whatever they compare it with, is a danger first',()=>van([
 ['es',['huele raro en la cocina, como a huevo podrido'],/salgan todos[^]*9-1-1/],
 ['en',['my kitchen smells like rotten eggs'],/9-1-1/],
]));
test('what was corrected is not put when they ask with other words, and a bill is not one more line',()=>van([
 ['es',[CV,'trabajé con orquídeas en una finca como 2 años','perdón, no 2, fueron 3 años. y el curso de viveros lo empecé pero no lo terminé, mejor ni lo ponga','páseme cómo quedaría el perfil'],/3 años/,/2 años|curso/],
 ['en',['cover letter for a bookbinding workshop','i fix old books at home, done around 40','wait no, more like 14 lol typo','what would the middle paragraph say'],/14/,/40/],
 ['es',['vendí un queque en 18500 y 3 docenas de empanaditas a 6750 la docena','la muchacha me va a pagar con billetes, creo que trae 40 mil','dice que trae 50 mil mejor. cuánto le devuelvo?'],/Vuelto: ₡50\.000 − ₡38\.750 = ₡11\.250/],
 ['en',['5 small dings at 22,000 and 2 snapped boards at 35,000 each','the small ones get 15% off'],/₡93,500[^]*₡163,500/,/153,000/],
]));
