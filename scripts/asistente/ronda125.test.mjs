// Round 125: another request leaves the letter, the contract and the letter to quit by code, sums that used what was not said, and the client of an invoice. No model;
// where the real failure was in what a model answered, the model is simulated here with a saved kind of answer.
import test from 'node:test';
import assert from 'node:assert/strict';
Object.assign(process.env,{NEXT_PUBLIC_DIR_ENABLED:'true',DIR_ENABLED:'true',PRO_ENABLED:'true',ASISTENTE_COTIZACIONES:'on',ASISTENTE_FLUJOS:'',ASISTENTE_PRIMERO_POR_MINUTO:'20'});
delete process.env.ASISTENTE_ORDEN;
const {cargar}=await import('./_carga.mjs'),raiz=new URL('../../',import.meta.url),c=f=>cargar(raiz,{})(`lib/asistente/${f}`);
const {pedidoAparte}=await c('pedido-aparte.ts'),{renuncia,recibo}=await c('recado-y-carta.ts'),{contratoDeAlquiler}=await c('otra-carta.ts'),{loQueQueda,ivaSoloEnLaObra,deLaCasa}=await c('de-la-casa.ts'),{cobroComoSeDijo,aQuienSeFactura}=await c('nada-se-pierde.ts'),{pideFactura}=await c('limites.ts'),{cuentaCorta}=await c('cuentas-cortas.ts');
const {rutaLocal}=await import('./_ruta-local.mjs'),{charlaLocal}=await import('./_charla-local.mjs');
/** What the model gave in the real failure: the same letter, whatever the last message was; and that it does not write contracts. */
const CARTA={tipo:'otro',nombre:'carta de renuncia',idioma:'es',texto:['Por este medio presento mi renuncia a mi puesto.','Atentamente, Ana Mora'],falta:[]};
const LETTER={...CARTA,nombre:'resignation letter',idioma:'en',texto:['I am writing to formally resign from my position.','Sincerely, Ana Mora']};
const modelo=async(_m,x)=>{const s=JSON.stringify(x);if(/ESCRITO o DOCUMENTO/.test(s))return {response:JSON.stringify(/escribe en inglés/.test(s)?LETTER:CARTA)};if(/contrato/i.test(s)&&/alquil/i.test(s))return {response:'No redacto contratos de alquiler. Eso lo hace un abogado.'};throw Error('sin cupo');};
const ruta=await rutaLocal({guiada:true,ia:modelo});
const enLosDos=async f=>{for(const orden of ['','1']){if(orden)process.env.ASISTENTE_ORDEN=orden;else delete process.env.ASISTENTE_ORDEN;try{await f(async(t,l='es')=>(await charlaLocal(ruta,t,l)).at(-1),orden?'on':'off');}finally{delete process.env.ASISTENTE_ORDEN;}}};
const HOJAS={es:['escríbame una carta de renuncia, soy Ana Mora','hágame un currículum, soy Luis Prueba, trabajé 3 años de cajero','cotización para pintar una casa, mano de obra 180 mil y pintura 95 mil','hágame un recibo de 45 mil de Carlos Prueba por pintar la sala','cuánto es 185 mil más iva'],en:['write me a resignation letter, my name is Ana Mora','make me a resume, i am Luis Sample, i was a cashier for 3 years','quote for painting a house, labor $180 and paint $95','write a receipt for $80 from Ana Sample for cleaning','how much is $50 plus $20']};

test('a whole request for something else leaves the paper or the sum, in both orders',async()=>enLosDos(async(di,orden)=>{
 for(const h of HOJAS.es)for(const [q,re] of [['busco una ferretería en Cartago',/^(?:Ferreterías|Ferretería) en Cartago:/],['necesito un plomero en Heredia',/^(?:Fontanería|Plomería)[^\n]* en Heredia:/]]){const r=await di([h,q]);assert.match(r,re,`${orden}: ${h} // ${q}`);assert.doesNotMatch(r,/No puse|renuncia/,h);}
 for(const h of HOJAS.en){const r=await di([h,'looking for a hardware store in Cartago'],'en');assert.match(r,/^Hardware stores in Cartago:/,`${orden}: ${h}`);assert.doesNotMatch(r,/did not put|resign/,h);}
}));
test('what is of the letter stays in the letter',async()=>enLosDos(async(di,orden)=>{
 for(const q of ['agréguele que busco otro trabajo','el motivo es que me mudo a Cartago']){const r=await di([HOJAS.es[0],q]);assert.match(r,/renuncia/,`${orden}: ${q}`);assert.doesNotMatch(r,/ en Cartago:|\/profesionales|\/ferreterias/,q);}
 const r=await di([HOJAS.en[0],'the reason is that i am moving to Cartago'],'en');assert.match(r,/resign/);assert.doesNotMatch(r,/ in Cartago:/);
 // After the search, a fact of the letter goes on with the letter.
 assert.match(await di([HOJAS.es[0],'busco una ferretería en Cartago','mi último día es el 20 de enero']),/renuncia[\s\S]*20 de enero[\s\S]*Ana Mora/);
}));
test('what is another request, and what is not',()=>{
 for(const [t,l] of [['busco una ferretería en Cartago','es'],['necesito un plomero en Heredia','es'],['ahora ocupo un electricista en Grecia','es'],['i need a plumber in Heredia','en'],['looking for a hardware store','en']])assert.equal(pedidoAparte(t,l,true),true,t);
 for(const [t,l] of [['agréguele que busco otro trabajo','es'],['el motivo es que me mudo a Cartago','es'],['busco otro trabajo más cerca de mi casa','es'],['necesito que diga que soy cajera','es'],['necesito viajar a Cartago','es'],['necesito un plomero','es'],['add that i need more time','en'],['the reason is that i found another job','en']])assert.equal(pedidoAparte(t,l,true),false,t);
});
test('the letter to quit has the name of the first message, and only what they told',async()=>{
 assert.match(renuncia([HOJAS.es[0]],'es'),/presento mi renuncia a mi puesto\.[\s\S]*Atentamente,\nAna Mora$/);assert.match(renuncia([HOJAS.en[0]],'en'),/Sincerely,\nAna Mora$/);
 const x=renuncia([HOJAS.es[0],'trabajo en la soda La Prueba, soy cajera','mi último día es el 15 de enero','mejor el 31'],'es');assert.match(x,/en la soda La Prueba:/);assert.match(x,/puesto de cajera/);assert.match(x,/el 31 de enero\./);assert.doesNotMatch(x,/\b15\b/);
 assert.match(renuncia([HOJAS.en[0],'the reason is that i am moving to Cartago'],'en'),/The reason is that I am moving to Cartago\./);assert.equal(renuncia([HOJAS.es[0],'y que me paguen las vacaciones'],'es'),null);assert.equal(renuncia(['escríbame una carta de renuncia'],'es'),null);
 for(const [xs,l,re] of [[['carta de renuncia, trabajo en una bodega','me voy el 15 de enero','no ponga por qué me voy'],'es',/será el 15 de enero\.\nAtentamente/],[['carta de renuncia','quiero irme en 2 semanas'],'es',/será dentro de 2 semanas\./],[['write me a resignation letter','my boss is Mr. Oswin Prueba','i want to leave in 2 weeks','wait no, make it end of january. and dont say why'],'en',/To Mr\. Oswin Prueba:[\s\S]*will be the end of January\.\nSincerely/]])assert.match(renuncia(xs,l),re,xs[0]);
 // A date is not a place, what a factory makes is not the position, and a person is not where they work.
 assert.match(renuncia(['carta de renuncia para el 30 de abril'],'es'),/A quien corresponda:[\s\S]*a mi puesto\.[\s\S]*será el 30 de abril\./);assert.match(renuncia(['carta de renuncia, trabajo en una fábrica de químicos, me llamo Luis Mora'],'es'),/\[nombre de la fábrica de químicos\]:[\s\S]*a mi puesto\./);
 assert.match(renuncia(['carta de renuncia','soy Luis Prueba, trabajo de bodeguero en Almacén Prueba desde marzo del 2022','a doña Irma'],'es'),/Para doña Irma, en Almacén Prueba:[\s\S]*puesto de bodeguero\. He trabajado aquí desde marzo del 2022\./);assert.equal(renuncia(['carta de renuncia','busco otra cosa desde hace 2 meses'],'es'),null);
 await enLosDos(async(di,orden)=>{const r=await di([HOJAS.es[0]]);assert.match(r,/Ana Mora/,orden);assert.doesNotMatch(r,/lo que pide o avisa/,orden);});
});
test('the contract to rent is the draft, whatever the model says and after a sum',async()=>{
 await enLosDos(async(di,orden)=>{for(const antes of [[],[HOJAS.es[4]],[HOJAS.es[0]]]){const r=await di([...antes,'hágame un contrato de alquiler para un apartamento']);assert.match(r,/Se alquila un apartamento en \[dirección\][\s\S]*abogado o notario/,`${orden}: ${antes}`);assert.doesNotMatch(r,/No redacto/);}});
 const x=contratoDeAlquiler(['hágame un contrato de alquiler de un cuarto, 130 mil por mes, el inquilino es Kevin Prueba','el depósito es un mes','cambie a 145 mil y que no se permiten mascotas'],'es');assert.match(x,/Kevin Prueba[\s\S]*₡145\.000 al mes[\s\S]*un mes, ₡145\.000[\s\S]*no se permiten mascotas/);assert.doesNotMatch(x,/130/);
 const y=contratoDeAlquiler(['necesito un contrato sencillo para alquilar un cuarto','lo alquilo yo, me llamo Evaristo Prueba','a una estudiante, 110 mil al mes'],'es');assert.match(contratoDeAlquiler(['contrato para alquilar un cuarto, 110 mil al mes, necesito uno','el depósito es medio mes'],'es'),/medio mes, ₡55\.000/);assert.match(y,/Entre Evaristo Prueba,[\s\S]*₡110\.000[\s\S]*No puse esto: "a una estudiante"/);
 for(const q of ['quién me hace un contrato de alquiler','quiero romper el contrato de alquiler','me revisan un contrato de alquiler'])assert.equal(contratoDeAlquiler([q],'es'),null,q);
});
test('a receipt with the colón sign',()=>assert.match(recibo(['necesito un recibo de dinero por ¢75.000 que me dio don Carlos Prueba por pintar el portón'],'es'),/Recibí de don Carlos Prueba la suma de ₡75\.000 por pintar el portón/));
test('what is left of a salary: whose money, what is monthly, and what was put right',()=>{
 const q=(xs,l='es')=>loQueQueda(xs.at(-1),xs.slice(0,-1),l);
 assert.match(q(['gano 600 mil, mi esposa gana 400 mil y pagamos 250 mil de alquiler. cuánto nos queda?']),/₡600\.000 \+ ₡400\.000 − ₡250\.000 = ₡750\.000/);
 assert.match(q(['gano 450 mil y el alquiler subió de 150 mil a 180 mil, cuánto me queda']),/= ₡270\.000/);
 assert.match(q(['I earn $900. I pay $350 rent','actually rent is $400, not $350','how much do i have left'],'en'),/^\$900 − \$400 = \$500\./);
 assert.match(q(['i make 1200 a month, rent is 500, food is 250 and i spend 80 on gas. how much is left'],'en'),/^1,200 − 500 − 250 − 80 = 370\./);
 assert.match(q(['gano 520 mil, pago 200 de alquiler y me quiero comprar una moto de 900 mil, me alcanza?']),/= ₡320\.000[\s\S]*No conté ₡900\.000/);
 assert.match(q(['gano 520 mil al mes','me rebajan la caja que es como 10.67 y pago 165mil de alquiler, 45 de luz y agua y 22k de internet','cuánto me queda','no, el alquiler subió, ahora son 180']),/10,67 %: ₡55\.484[\s\S]*= ₡217\.516/);
 // No percentage of ours, no rate of ours, and no loan as an expense or as part of a quote.
 const caja=q(['mi salario es de 700 mil bruto, cuánto me queda después de la caja?']);assert.match(caja,/Falta saber cuánto le rebajan/);assert.doesNotMatch(caja,/%/);
 assert.match(q(['i make $1200 a month but rent is 275k colones and food like 160k. whats left'],'en'),/^Some amounts are in dollars/);
 const cuota=q(['gano 500 mil y quiero pedir un préstamo de 2 millones, cuánto pagaría']);assert.match(cuota,/^La cuota depende/);assert.doesNotMatch(cuota,/\d/);
 for(const x of [['gano 2 mil la hora, cuánto me queda'],['me pagan 45 mil por pintar, cuánto me queda de vuelto'],['busco trabajo donde me paguen 500 mil al mes']])assert.equal(q(x),null,x[0]);
});
test('VAT only on the labor, in one message too; a question about the tax gets no rule from memory',()=>{
 assert.match(ivaSoloEnLaObra(['cobro 80 mil de mano de obra y 45 mil de materiales, el iva solo en la mano de obra, cuánto es'],'es'),/₡10\.400[\s\S]*Total: ₡135\.400\./);
 assert.match(ivaSoloEnLaObra(['labor 300 and parts 120, tax only on labor, 13%'],'en'),/Total: 459\./);
 assert.match(ivaSoloEnLaObra(['materiales 240.000 y mano de obra 160.000, el iva solo va en la mano de obra','y si le doy 40% de adelanto cuánto queda pendiente'],'es'),/Quedan ₡252\.480/);
 assert.match(ivaSoloEnLaObra(['cobra 12 mil la hora, duró 3 horas y media y fueron 18500 de materiales','le di 70 mil cuánto me da de vuelto','y si el iva era solo de la mano de obra?'],'es'),/^El IVA va solo/);
 assert.equal(ivaSoloEnLaObra(['el iva se cobra solo en la mano de obra o también en los materiales?'],'es'),null);
});
test('measures are not fractions to add, and two currencies wait for their rate',()=>{
 assert.equal(deLaCasa('ocupo dos varillas de 1/2 y 3/8, cuánto pesan sumadas','','es'),null);assert.match(deLaCasa('cuánto es 2/3 + 1/6','','es'),/= 5\/6\./);
 assert.match(cuentaCorta(['el técnico cobra $50 y los repuestos 30 mil colones, cuánto es todo'],'es'),/tipo de cambio\?/);
 assert.match(cuentaCorta(['el técnico cobra $50 y los repuestos 30 mil colones, cuánto es todo','el dólar está a 500'],'es'),/= ₡55\.000\.$/);assert.match(cuentaCorta(['i owe 25 dollars and 10,000 colones, how much is that','use 500'],'en'),/= ₡22,500\.$/);
 assert.equal(cuentaCorta(['cobro 30 mil colones, cuánto es','500'],'es')?.includes('× 500')??false,false);
});
test('an invoice for somebody: that is who pays',()=>{
 for(const [t,n] of [['factura para Ferretería El Tornillo','Ferretería El Tornillo'],['hacer una factura a nombre de Constructora Ejemplo, 2 puertas a 85 mil','Constructora Ejemplo'],['need an invoice for a client, Green Valley Cafe','Green Valley Cafe'],['factura para mi cliente',null],['factura por 6 horas',null]])assert.equal(aQuienSeFactura([t]),n,t);
 for(const t of ['need an invoice for a client, Green Valley Cafe','factura para Marta Ejemplo por 3 horas de jardinería a 7 mil'])assert.ok(pideFactura(t),t);for(const t of ['me dieron la factura para Marta','quién hace facturas para Hacienda'])assert.ok(!pideFactura(t),t);
 const mal='FACTURA\nFerretería El Tornillo\n[cédula jurídica] · [teléfono]\nCliente: [su nombre o el de la empresa] · [cédula]\nTotal: ₡78.000',x=cobroComoSeDijo(mal,['factura para Ferreteria El Tornillo','12 horas a 6500'],'','es');
 assert.equal(x,'FACTURA\n[Su nombre o el de su negocio]\n[cédula jurídica] · [teléfono]\nCliente: Ferreteria El Tornillo · [cédula]\nTotal: ₡78.000');
 for(const bien of ['Factura\n[Su nombre]\nCliente: Ferretería El Tornillo\nTotal: ₡78.000','Factura\nCliente:\nFerretería El Tornillo\nTotal: ₡78.000'])assert.equal(cobroComoSeDijo(bien,['factura para Ferretería El Tornillo'],'','es'),bien);
});
test('a line of a quote does not get work that nobody named, and a deposit says that it lacks the VAT',()=>{
 const r='Cotización\nColocación de cerámica, 14 metros a ₡8.500 — ₡119.000',s=['hágame una cotización','son 14 metros de cerámica a 8500 el metro'];
 assert.match(cobroComoSeDijo(r,s,'','es'),/\nCerámica, 14 metros/);assert.equal(cobroComoSeDijo(r,[...s,'yo la pongo, ya la coloco yo'],'','es'),r);assert.equal(cobroComoSeDijo('Installation of lamps: $90',['quote to install 3 lamps at $30'],'','en'),'Installation of lamps: $90');
 assert.match(cobroComoSeDijo('The 50% deposit is 50,350 colones.',['5% discount then iva','how much would the 50% deposit be'],'Price: 100,700 colones, plus IVA.','en'),/without the VAT\.$/);
 for(const y of ['The 50% deposit is 50,350 colones, plus IVA.','You can paint on Monday.'])assert.equal(cobroComoSeDijo(y,['x'],'Price: 100,700 colones, plus IVA.','en'),y);
 assert.equal(cobroComoSeDijo('El adelanto es ₡50.000.',['x'],'Total: ₡100.000.','es'),'El adelanto es ₡50.000.');
});
test('no rule answers about something else',async()=>{
 const di=async t=>(await charlaLocal(ruta,[t],'es')).at(-1);
 assert.doesNotMatch(await di('salimos a comer 6 y la cuenta fue 87 600 ya con el 10 de servicio'),/18 años/);assert.match(await di('tengo 16, puedo abrir una cuenta?'),/18 años/);
 assert.doesNotMatch(await di('una refri de 450 000 tiene 20% de descuento y aparte 10% más pagando de contado, entonces es 30% verdad?'),/promociones/);assert.match(await di('promociones de pintura con 20% de descuento'),/promociones/);
 assert.doesNotMatch(await di('cómo cambio el horario de mi hijo en la escuela'),/Mi perfil|Mi negocio/);assert.match(await di('cambiar mi horario de trabajo'),/Mi perfil/);assert.match(await di('cómo cambio el horario de mi soda'),/negocio/);
 assert.match(await di('cómo publico que ocupo un electricista'),/^Publique una solicitud/);
});
test.after(()=>ruta.cerrar());
