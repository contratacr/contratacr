// Round 77 (27-Dec-2026): the trade that is named is the one that is looked for, the safety texts say what their sources say, and three sums need no model.
import test from 'node:test';
import assert from 'node:assert/strict';
Object.assign(process.env,{NEXT_PUBLIC_DIR_ENABLED:'true',DIR_ENABLED:'true',PRO_ENABLED:'true',ASISTENTE_COTIZACIONES:'on',ASISTENTE_FLUJOS:''});
const {rutaLocal}=await import('./_ruta-local.mjs');
const ruta=await rutaLocal({guiada:true,ia:async()=>{throw Error('sin modelo');}});
const log=console.log;console.log=(...a)=>/^\[(?:asistente|ai-assistant)\]/.test(String(a[0]))?undefined:log(...a);
const {charla}=await import('./_varios-turnos.mjs');
const {avisoSeguro}=await import('../../src/lib/asistente/aviso-seguro.ts');
const {cuentaEnElTexto}=await import('../../src/lib/asistente/cuenta-en-el-texto.ts');
const dice=async(t,l='es')=>(await charla(ruta,t,l)).at(-1).texto;
const van=async(xs)=>{for(const [l,t,si,no] of xs){const r=await dice(t,l);assert.match(r,si,t.join(' / '));if(no)assert.doesNotMatch(r,no,t.join(' / '));}};

test('the trade they name is the one that is looked for, not the thing it works on',()=>van([
 ['es',['busco electricista para cambiar la ducha eléctrica'],/^Electricidad en/],['es',['ocupo un electricista que me instale la ducha electrica'],/^Electricidad en/],
 ['en',['electrician to replace the electric shower'],/^Electrical[^\n]* in/i],['en',['need a plumber to fix my water heater'],/^Plumbing in/],
 ['es',['ocupo carpintero para arreglar la cocina'],/^Carpintería en/],
 ['es',['plomero que me arregle el calentador de agua'],/^Fontanería[^\n]* en/],
]));
test('a gas technician is of gas; the stove, the washing machine and the air conditioning keep theirs',()=>van([
 ['es',['busco técnico de gas'],/^Instalación de redes de GLP en/],['es',['busco tecnico de gas','en Heredia'],/^Instalación de redes de GLP en Heredia/],['es',['instalador de gas'],/^Instalación de redes de GLP en/],
 ['en',['gas technician'],/^LP gas piping installation in/],['en',['i need a gas fitter'],/^LP gas piping installation in/],
 ['es',['ocupo tecnico para la cocina de gas'],/^Reparación de electrodomésticos en/],['es',['busco tecnico de lavadoras'],/^Reparación de electrodomésticos en/],
 ['es',['tecnico de aire acondicionado que revise el gas'],/^Aire acondicionado en/],/* Round 79: it is in the catalogue of the site. */['es',['busco tecnico de ascensores'],/^Ascensores y escaleras eléctricas en/],
]));
test('brakes: the ones that fail are not driven, the ones that warn go to a mechanic soon',async()=>{
 const caso=(t,l='es')=>avisoSeguro(t,[],[],l)?.caso??null;
 for(const [t,l] of [['los frenos no me responden'],['el pedal del freno se va al fondo'],['los frenos raspan'],['los frenos botan liquido'],['my brakes are grinding','en'],['my brakes failed','en']])assert.equal(caso(t,l),'frenos',t);
 for(const [t,l] of [['los frenos chillan'],['siento los frenos muy largos'],['my brakes squeal','en'],['my brakes went soft','en']])assert.equal(caso(t,l),'frenos_ruido',t);
 assert.match(await dice(['los frenos chillan','lo puedo manejar al taller?']),/directo al taller más cercano.*no lo maneje/s);
 assert.match(await dice(['los frenos chillan','ahora no me responden']),/No lo maneje hasta/);
 assert.match(await dice(['my brakes squeal','can i drive it to the shop'],'en'),/straight to the nearest shop.*do not drive it/s);
});
test('the electric shower that smells, smokes or leaks: the power goes off; and who buys a cylinder gets no warning',async()=>{
 assert.match(await dice(['como limpio la ducha electrica']),/huele raro, echa humo o bota agua por donde no debe, corte la corriente/);
 await van([['es',['donde venden cilindros de gas'],/gas/,/de pie/],['en',['where can i buy a gas cylinder'],/gas/,/upright/]]);
});
test('the change, the tip between people and what one already put, without the model',()=>van([
 ['es',['compre 4 pollos a 3800 y un saco de arroz en 14500','di un billete de 20 mil y uno de 10 mil... ah no, dos de 20'],/Vuelto: ₡40\.000 − ₡29\.700 = ₡10\.300/],
 ['es',['gaste 18500 y pague con 15 mil'],/no alcanza: faltan ₡3\.500/],['en',['3 tickets at 8 dollars, i paid with a 50'],/Change: \$50 − \$24 = \$26/],
 ['es',['cuanto es 15% de propina en 38400','y dividido entre 3'],/Total: ₡38\.400 \+ ₡5\.760 = ₡44\.160\.\nEntre 3: ₡44\.160 ÷ 3 = ₡14\.720/],
 ['es',['la cuenta salio en 36 mil, somos 3','y con el 10 de propina'],/= ₡13\.200 cada persona/],['en',['split 120 dollars plus 18% tip between 5'],/= \$28\.32 each/],
 ['en',['bbq cost 210 dollars, 7 of us','dave already put in 60','how much for everyone else'],/the other 6: \$150 ÷ 6 = \$25 each/,/\$30/],
 ['es',['la cena salio en 62 mil y eramos 5','mi suegra solo puso 6 mil'],/Entre los otros 4: ₡56\.000 ÷ 4 = ₡14\.000/],['en',['rent is 900, my mom gives 300, 3 of us split the rest'],/Between 3: 600 ÷ 3 = 200 each/],
]));
test('with a number that has no place there is no sum here',()=>{
 for(const t of [['le di 20 mil al jardinero'],['somos 5 y ocupo catering'],['un cliente me debe 90 mil, ya me dio 30 mil'],['mi jefe me pago 200 mil, somos 4 trabajando'],['la cuenta es 48 mil con la propina incluida, somos 4'],['pague con sinpe 20 mil'],
  ['la cena fue 54 mil, somos 6, dos ya pusieron 9 mil'],['son 3 puertas a 20 mil mas iva, pago con 100 mil'],['ocupo pintor, son 3 cuartos a 40 mil, le di 20 mil de adelanto'],['la cuenta es 40 mil y 12 mil del parqueo con 10% de propina, somos 4']])assert.equal(cuentaEnElTexto(t,'es'),null,t.join(' / '));
 for(const t of [['i paid 60 dollars for a haircut'],['the bill was 80 dollars and 20 for parking, 4 of us']])assert.equal(cuentaEnElTexto(t,'en'),null,t.join(' / '));
});
