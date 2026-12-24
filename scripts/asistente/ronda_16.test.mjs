// node --test scripts/asistente/ronda_16.test.mjs — what the review of rounds 13 to 15 found (no model).
import test from 'node:test';
import assert from 'node:assert/strict';
process.env.NEXT_PUBLIC_DIR_ENABLED='true';process.env.DIR_ENABLED='true';
const {ctxDe,pro}=await import('./_crear-helpers.mjs');
import {conversar} from './_flujos.mjs';
const src='../../src/lib/asistente/',doc=src+'flujos/documentos/';
const motor=await import(src+'flujos/motor.ts'),cotizacion=(await import(doc+'cotizacion.ts')).default;
const {quienDijoSer,regaladas}=await import(doc+'de-quien.ts'),{ivaDicho,lineasDichas,precioDicho}=await import(doc+'lineas.ts'),{conFechas}=await import(doc+'fechas.ts'),{periodoEn}=await import(doc+'historia.ts');
const {servidorDeDocumentos}=await import(doc+'servidor.ts');
Object.assign(servidorDeDocumentos,{cuenta:async()=>({nombre:'Karla Jiménez',correo:'karla@example.com',telefono:'88887777',ubicacion:'',enlace:''}),ultimoCv:async()=>null});
const con=(respuestas,o={})=>{let i=0;return {...ctxDe(pro),...o,ia:async(_p,_n,validar)=>validar(respuestas[Math.min(i++,respuestas.length-1)])};};
const campo=(c,l)=>c.ultima.card?.fields.find(f=>f.label===l)?.value??'';
const Q=(o={})=>({accion:'seguir',lineas:[],cliente:'',quien_cotiza:'',negocio:'',telefono_propio:'',iva:'',dias:0,notas:[],descuento:{porcentaje:0,monto:0,solo_en:'',solo_nota:false},pregunta:'',...o});
const linea=(trabajo,precio=null,cantidad=1)=>({trabajo,cantidad,precio,es_por_unidad:true});

test('a work is free only when that work is what goes free, and with no condition',()=>{
 for(const [l,t,s] of [
  // Words of the work itself, or something else that is free: the price is asked.
  [['Limpieza de la casa'],'limpieza de la casa',[0]],[['Canasta de regalo','Entrega'],'canasta de regalo y entrega 3 mil',[0,0]],[['Tarjetas de regalo'],'100 tarjetas de regalo',[0]],
  [['Pintar la casa'],'pintar la casa, la visita fue gratis',[0]],[['Pintar la casa'],'pintar la casa, el transporte no se lo cobro',[0]],[['Pintar la casa'],'¿esto es gratis? pintar la casa',[0]],[['Pintar la casa','Lavar canoas'],'lavar canoas 20 mil, pintar la casa, la visita es gratis',[0,0]],
  [['Paint the house'],'paint the house, feel free to change the wording',[0]],[['Gluten free cake','Delivery'],'gluten free cake and delivery $10',[0,0]],[['Paint the house'],'paint the house, free touch ups for a year',[0]],
  // It depends on something.
  [['Pulido','Traslado'],'pulido 90 mil, si paga de contado el traslado es gratis',[0,0]],[['Pulido','Traslado'],'pulido 90 mil, el traslado gratis solo dentro de Heredia',[0,0]],[['Corte de zacate','Poda'],'corte de zacate gratis la primera vez, poda 20 mil',[0,0]],
  // And these do go free.
  [['Pulido','Traslado'],'pulido 90 mil, sí, el traslado se lo regalo',[0,1]],[['Torta','Topper'],'torta 25 mil, el topper va por cuenta de la casa',[0,1]],[['Paint','Cleanup'],'paint $300, cleanup is free',[0,1]],
 ])assert.deepEqual(regaladas(l,[t]).map(Number),s,t);
 assert.equal(lineasDichas('20 canastas de regalo').lineas[0].precio,null);assert.deepEqual(lineasDichas('pintar 2 cuartos 90 mil, no cobro el desplazamiento').lineas.map(x=>[x.descripcion,x.precio]),[['Pintar 2 cuartos',90000],['Desplazamiento',0]]);
 const x={descripcion:'Traslado',cantidad:1,precio:null};assert.equal(precioDicho('gratis si contrata todo',x),'!falta');assert.equal(precioDicho('ese va gratis',x),'0');
});
test('a quote with one work and something else free still asks its price',async()=>{
 const c=conversar(motor,cotizacion,con([Q({lineas:[linea('Limpieza de la casa')],cliente:'Rosa Mora'})]));await c.abre('cotización para Rosa Mora de limpieza de la casa, la visita es gratis');
 assert.match(c.ultima.text,/Cuánto cobra por "Limpieza de la casa"/);
});
test('VAT already in the price, however it is said, is not «no VAT» nor VAT on top',()=>{
 for(const t of ["No IVA line, it's included",'el IVA va incluido','no le sume el IVA porque ya va incluido','dont add VAT, it is included','no agregue el IVA, ya está','price includes tax','all prices are inclusive of VAT','VAT is already in the price','iva incluido','ya incluye materiales e IVA','ya con IVA'])assert.equal(ivaDicho(t),'incluido',t);
 for(const t of ['materiales incluidos, IVA aparte','materiales incluidos más IVA','the tax isnt included','el IVA no viene incluido','sin IVA incluido','not including VAT','IVA no incluido','VAT hasn’t been included'])assert.equal(ivaDicho(t),'mas_iva',t);
 for(const t of ['incluye materiales, sin IVA','no cobro IVA, ya va incluido el transporte','materials included, no tax','no le cobro el IVA'])assert.equal(ivaDicho(t),'exento',t);
 for(const t of ['todo incluido menos el IVA','incluya el IVA','con IVA'])assert.equal(ivaDicho(t),null,t);
});
test('VAT included: the summary shows one total, with no smaller subtotal',async()=>{
 const l=[linea('Pulido de piso',100000)];
 const c=conversar(motor,cotizacion,con([Q({lineas:l,cliente:'Rosa Mora',iva:'incluido'})]));await c.abre("cotización para Rosa Mora: pulido de piso 100 mil, el IVA va incluido");
 assert.equal(c.ultima.kind,'confirm',c.ultima.text);assert.equal(campo(c,'Subtotal'),'');assert.match(campo(c,'Total'),/100.000/);assert.match(campo(c,'IVA'),/incluido/);
 const m=conversar(motor,cotizacion,con([Q({lineas:l,cliente:'Rosa Mora',iva:'aparte'})]));await m.abre('cotización para Rosa Mora: pulido de piso 100 mil más IVA');
 assert.match(campo(m,'Subtotal'),/100.000/);assert.match(campo(m,'Total'),/113.000/);
});
test('the document: a free line says so, and the lines add up to what is above the total',async()=>{
 const {montoDeRenglon,notaDelTotal,quoteTotals}=await import('../../src/lib/quotes.ts'),items=[{description:'Pulido',quantity:1,unit_price:100000},{description:'Traslado',quantity:1,unit_price:0}],t=(k,v)=>`${k}${v?` ${v.amount}`:''}`;
 assert.equal(montoDeRenglon({items},items[1]),null);assert.match(montoDeRenglon({items},items[0]),/100.000/);assert.equal(montoDeRenglon({items:[{currency:'USD'}]},{quantity:3,unit_price:1.35}),'$4.05');
 const q=m=>({items,tax_mode:m,...quoteTotals(items,m)});
 assert.match(notaDelTotal(q('incluido'),t),/^totalTaxIncluded .11.504$/);assert.equal(notaDelTotal(q('mas_iva'),t),'');assert.equal(notaDelTotal(q('exento'),t),'totalNoTax');
 for(const [l,a,b] of [['es','Sin costo',/IVA incluido/],['en','No charge',/VAT included/]]){const x=(await import(`../../messages/${l}.json`,{with:{type:'json'}})).default.quotes;assert.equal(x.itemFree,a);assert.match(x.totalTaxIncluded,b);}
});
test('the person and the business both sign the quote',async()=>{
 for(const [m,s,r] of [['soy Luis Mora, de Pisos Barva',['','Pisos Barva','Rosa Mora'],''],['soy Luis Soto, de Pisos Barva',['','Pisos Barva','Rosa Mora'],'Luis Soto'],["I'm Dave Hill from Ace Paint",['Ace Paint','Ace Paint',''],'Dave Hill'],['soy Pisos Barva',['','Pisos Barva',''],''],['soy pintor de Heredia',['','',''],''],['soy Luis Soto pero no ponga mi nombre',['','Pisos Barva',''],''],['me llamo María del Carmen Vega',['','Pisos Barva',''],'María del Carmen Vega']])assert.equal(quienDijoSer([m],s),r,m);
 const c=conversar(motor,cotizacion,con([Q({lineas:[linea('Pulido de piso',90000)],cliente:'Rosa Mora',negocio:'Pisos Barva'})]));await c.abre('soy Luis Soto, de Pisos Barva, 8888 1202. Cotización de pulido de piso 90 mil para Rosa Mora');
 assert.equal(c.ultima.kind,'confirm',c.ultima.text);assert.equal(campo(c,'Quien cotiza'),'Luis Soto, Pisos Barva, tel. 8888-1202');assert.equal(campo(c,'Cliente'),'Rosa Mora');
});
test('dates around the new year',()=>{
 const f=(t,h)=>periodoEn(conFechas(t,h)).fechas;
 for(const [t,r] of [['desde diciembre','12/2025 – Present'],['since last december','12/2025 – Present'],['desde el mes pasado','12/2025 – Present'],['de diciembre a enero de 2026','12/2025 – 01/2026'],['de diciembre a enero del año pasado','12/2024 – 01/2025'],['entre junio y agosto del año pasado','06/2025 – 08/2025'],['salí hace un año y medio','hasta 2024'],['salí hace 2 años y 3 meses','hasta 10/2023']])assert.equal(f(t,'2026-01-05'),r,t);
 for(const [t,r] of [['since last december','12/2025 – Present'],['desde enero','01/2026 – Present'],['salí hace 11 meses','hasta 01/2026']])assert.equal(f(t,'2026-12-31'),r,t);
 assert.equal(conFechas('desde enero próximo','2026-12-31'),'desde enero próximo');
});

const {decidir}=await import(src+'decidir.ts'),{seMarcha,temaDeContratacr,respuestaFija}=await import(src+'limites.ts'),{cotizaASuCliente}=await import(src+'interpretar.ts'),{planBusqueda}=await import(src+'tools/buscar/entender.ts');
const o={pagina:'es',user:null,anterior:null},en={...o,pagina:'en'};
test('questions about ContrataCR do not take the everyday needs that share their words',()=>{
 for(const t of ['mi celular se ve mal la pantalla, quién lo arregla','mi número de casa salió mal en el recibo del agua','can someone see my phone, it wont charge','my phone screen shows lines','busco quien vea mi celular',
  'how much do you charge to mow a lawn','take a cut of the tree branches','who can take a cut tree away','i want to get a fee estimate for a pool','free yoga this weekend','ustedes cobran por hora?','do you charge for visits','quiero publicar un trabajo gratis',
  'quiero poner una estrella en el árbol de navidad','quiero hacer una reseña histórica del barrio','me puede dar la calificación del mecánico','i want to rate a movie'])assert.equal(temaDeContratacr(t),null,t);
 for(const [t,r] of [['ustedes cobran por publicar?','ccr_costo'],['do you guys take a cut','ccr_costo'],['do you charge for posting','ccr_costo'],['is this free?','ccr_costo'],['mi número está mal en mi perfil','telefono'],['mi teléfono sale mal','telefono'],['can people see my phone number','ccr_datos'],['mi numero lo ven todos?','ccr_datos'],['le quiero poner cinco estrellas a don Luis','ccr_dejar_resena']])assert.equal(temaDeContratacr(t),r,t);
 // «¿Es gratis?» is not answered with «No.».
 for(const l of ['es','en'])assert.doesNotMatch(respuestaFija('ccr_costo',l).text,/^No\b/);
});
test('a goodbye leaves no need behind',()=>{
 for(const t of ['ok voy a ver casas en Atenas','me voy a casar en marzo','me voy de viaje el lunes','gracias, un jardinero en Heredia','thanks, a painter in Heredia','ok i’ll check hotels in Jaco','i have to run a cable through the wall'])assert.equal(seMarcha(t),false,t);
 for(const t of ['ok voy a ver qué hago','bueno, voy a llamar a uno','gracias, me voy','thanks, i’ll call him','ok gotta go','ya, voy a probar con el segundo'])assert.equal(seMarcha(t),true,t);
});
test('who has a business and needs a quote is a customer; who only says their trade is quoting',()=>{
 for(const t of ['tengo un negocio y ocupo una cotización de aire acondicionado','me dedico a la agricultura y ocupo cotización de un tractor','ocupo cotización de un trabajo que hago en mi casa','i need a quote for a party i do every year','i have a business and need a quote for signs'])assert.equal(cotizaASuCliente(t),false,t);
 for(const t of ['buenas, ocupo una cotización, hago rótulos','i need a quote, i do gardening','quiero una cotización para un cliente, hago muebles'])assert.equal(cotizaASuCliente(t),true,t);
 assert.notEqual(decidir('busco empresa para contratar personal',o).via,'herramienta');
 for(const t of ['ocupo un perfil de aluminio para una ventana','necesito hacer un perfil de empresa en facebook'])assert.notEqual(decidir(t,o).via,'guiada',t);
 assert.equal(planBusqueda('mi hijo busca trabajo de bodeguero','es').input.puesto,'bodeguero');
});

const {telefonoPropio}=await import(doc+'entero.ts'),{telefonoDictado}=await import(doc+'idioma.ts'),{experienciaDicha}=await import(doc+'cv-entero.ts'),{esCotizacionPropia}=await import(src+'interpretar.ts');
test('the phone and the years of somebody else are not theirs',()=>{
 for(const t of ['mi jefe se llama Luis, su teléfono es 8888 1111','el teléfono de mi hermana es 8888 1111','llame a doña Ana al 8888 1111','my reference is Ana, 8888 1111','referencia: Marta Solís 8888 1111'])assert.equal(telefonoPropio(t),'',t);
 for(const t of ['soy Luis, 8888 2222','me puede llamar al 8888 2222','call me at 8888 2222','you can call my phone 8888 2222','mi jefe es Ana, mi teléfono es 8888 2222','my reference is Ana, 8888 1111, and my number is 8888 2222','llame a mi celular 8888 2222'])assert.equal(telefonoPropio(t),'88882222',t);
 assert.equal(experienciaDicha(['mi hermano tiene 9 años de experiencia']),'');assert.equal(experienciaDicha(['tengo 9 años de experiencia']),'9 años');
 assert.equal(telefonoDictado('veinte, treinta, cuarenta y cincuenta'),'veinte, treinta, cuarenta y cincuenta');assert.equal(telefonoDictado('ochenta y ocho ochenta cuarenta cincuenta'),'8880 4050');
});
test('an amount in the other currency is asked again, also inside one message',async()=>{
 const abre=async(t,...l)=>{const c=conversar(motor,cotizacion,con([Q({lineas:l,cliente:'Rosa Mora'})]));await c.abre(t);return c;};
 const a=await abre('cotización para Rosa Mora: 3 puertas a 35 mil cada una y pintar $100',linea('Puertas',35000,3),linea('Pintar',100));assert.match(a.ultima.text,/una sola moneda: colones[\s\S]*Cuánto cobra por "Pintar"/);
 const b=await abre('cotización para Rosa Mora: pintar $300 y puertas 50 mil colones',linea('Pintar',300),linea('Puertas',50000));assert.match(b.ultima.text,/una sola moneda: dólares[\s\S]*"Puertas"/);
 const c=await abre('cotización para Rosa Mora: pintar $300 y puertas $200',linea('Pintar',300),linea('Puertas',200));assert.match(campo(c,'Total'),/\$500/);
 const d=await abre('cotización para Rosa Mora: pintar 300 dólares y puertas 2 mil dólares',linea('Pintar',300),linea('Puertas',2000));assert.match(campo(d,'Total'),/\$2.?300/);
});
test('a demanding client is not a quote for a client',()=>{
 for(const t of ['el cliente es muy exigente, ocupo un buen pintor','my client is moving next week'])assert.equal(esCotizacionPropia(t),false,t);
 for(const t of ['el cliente es Luis Mora','the client is Rosa'])assert.equal(esCotizacionPropia(t),true,t);
});
