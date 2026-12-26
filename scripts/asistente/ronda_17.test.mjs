// node --test scripts/asistente/ronda_17.test.mjs — documents looked at one by one, and what the new conversations need from the rules (no model).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
process.env.NEXT_PUBLIC_DIR_ENABLED='true';process.env.DIR_ENABLED='true';
await import('./_crear-helpers.mjs');
import {cargar} from './_carga.mjs';
const src='../../src/lib/asistente/',doc=src+'flujos/documentos/';
const {decidir}=await cargar(new URL('../../',import.meta.url))('lib/asistente/decidir.ts');
const {ivaDicho,lineasDichas,enDolares,telefonoEn,extrasDe}=await import(doc+'lineas.ts'),{cifrasDe}=await import(doc+'entero.ts'),{conFechas}=await import(doc+'fechas.ts'),{periodoEn}=await import(doc+'historia.ts');
const HOY='2026-12-24',user={id:'u',isProfessional:false,isAdminPro:false};
const charlas=JSON.parse(readFileSync(new URL('charlas/ronda17-2026-12-24.json',import.meta.url),'utf8'));

test('the new conversations: what each expects from the rules, without the model',async t=>{
 assert.ok(charlas.length>=60);
 for(const [i,c] of charlas.entries())await t.test(`${i+1}. ${c.a} ${c.l}: ${c.t[0]}`,()=>{
  assert.ok(c.e.length>20);const v=c.v??{},todo=c.t.join('\n'),d=decidir(c.t[0],{pagina:c.l,user,anterior:null});
  if(v.ir)assert.equal(d?.flujo??d?.tool,v.ir);
  if(v.no)for(let k=0,antes=null;k<c.t.length;k++){assert.doesNotMatch(JSON.stringify(decidir(c.t[k],{pagina:c.l,user,anterior:antes})??''),new RegExp(v.no,'i'),c.t[k]);antes??=c.t[k];}
  if(v.fechas)assert.equal(periodoEn(conFechas(v.fechas[0],HOY)).fechas,v.fechas[1]);
  if(v.tel)assert.equal(c.t.map(telefonoEn).find(Boolean),v.tel);
  if(v.tel2)assert.ok(cifrasDe(v.tel2[0])&&v.tel2[0].replace(/\D/g,'').includes(v.tel2[1]));
  if(v.iva)assert.equal(c.t.map(ivaDicho).findLast(Boolean),v.iva);
  if(v.dias)assert.equal(extrasDe(v.dias[0]).dias,v.dias[1]);
  if(v.usd)assert.equal(enDolares(todo),true);
  if(v.montos)for(const n of v.montos[1])assert.ok(cifrasDe(v.montos[0]).has(n)&&lineasDichas(v.montos[0]).lineas.some(l=>l.precio===n),`${n}: ${JSON.stringify(lineasDichas(v.montos[0]))}`);
 });
});

import {conversar} from './_flujos.mjs';
const motor=await import(src+'flujos/motor.ts'),charla=async(f,ctx,...t)=>{const c=conversar(motor,f,ctx);await c.abre(t[0]);for(const x of t.slice(1))await c.dice(x);return c;};
const {ctxDe,pro}=await import('./_crear-helpers.mjs');
const flujo=async n=>(await import(doc+n+'.ts')).default,cotizacion=await flujo('cotizacion'),cv=await flujo('cv');
const {servidorDeDocumentos}=await import(doc+'servidor.ts');
Object.assign(servidorDeDocumentos,{cuenta:async()=>({nombre:'Karla Jiménez',correo:'karla@example.com',telefono:'88887777',ubicacion:'',enlace:''}),ultimoCv:async()=>null});
const con=(r,o={})=>({...ctxDe(pro),...o,ia:async(_p,_n,validar)=>validar(r)}),campo=(c,l)=>c.ultima.card?.fields.find(f=>f.label===l)?.value??'';
const Q=(o={})=>({accion:'seguir',lineas:[],cliente:'',quien_cotiza:'',negocio:'',telefono_propio:'',iva:'',dias:0,notas:[],descuento:{porcentaje:0,monto:0,solo_en:'',solo_nota:false},pregunta:'',...o});
const V=(o={})=>({accion:'seguir',puesto:'',trabajos:[],estudios:[],habilidades:[],idiomas:[],nombre:'',telefono:'',correo:'',ubicacion:'',resumen:'',pregunta:'',...o});
const linea=(trabajo,precio=null,cantidad=1)=>({trabajo,cantidad,precio,es_por_unidad:true});
const quotes=await import('../../src/lib/quotes.ts');

test('a quote says each amount the same way in its language, and what one costs',()=>{
 const q=(lang,quantity,unit_price,o={})=>[{items:[{description:'x',quantity,unit_price,lang,...o}]},{description:'x',quantity,unit_price,lang,...o}];
 const cola=(...a)=>quotes.cantidadDeRenglon(...q(...a)).replace(/\s/g,' ');
 assert.equal(cola('es',3,15500),'3 × ₡15.500');assert.equal(cola('en',3,15500),'3 × ₡15,500');assert.equal(cola('es',1,28000),'× 1');assert.equal(cola('es',5,0),'× 5');assert.equal(cola('en',3,12.75,{currency:'USD'}),'3 × $12.75');assert.equal(cola('es',2.5,8000),'2,5 × ₡8.000');
 assert.equal(quotes.hastaPalabra('Pintura blanca en el baño principal',22),'Pintura blanca en');
 const largo='Suministro e instalación de cielo raso en gypsum resistente a la humedad con estructura galvanizada, masilla, lijado y dos manos de pintura blanca en baño';
 assert.equal(quotes.sanitizeQuoteItems([{description:largo,quantity:1,unit_price:1000}])[0].description,largo);
});
test('the client keeps the whole name in the document',()=>{
 const imagen=readFileSync(new URL('../../src/lib/quote-image.ts',import.meta.url),'utf8');assert.doesNotMatch(imagen,/nombreQueCabe\([^)]*client/);assert.match(imagen,/cantidadDeRenglon/);
 for(const f of ['public-quote','quote-detail-modal'])assert.match(readFileSync(new URL(`../../src/components/quotes/${f}.tsx`,import.meta.url),'utf8'),/whitespace-nowrap[^>]*>\{cantidadDeRenglon/);
});
test('more than 20 lines: the ones left out are said',async()=>{
 const w=Array.from({length:23},(_,i)=>`${['Puerta','Ventana','Bisagra','Marco'][i%4]} ${'ABCDEFGHIJKLMNOPQRSTUVW'[i]}xx`),r=Q({cliente:'Rosa Mora',lineas:w.map((x,i)=>linea(x,(i+1)*1000))});
 const c=await charla(cotizacion,con(r),`cotización para Rosa Mora: ${w.map((x,i)=>`${x} ${(i+1)*1000}`).join(', ')}, sin iva`);
 assert.match(campo(c,'No cupieron'),/hasta 20 renglones\. Quedaron fuera: Puerta Uxx, Ventana Vxx, Bisagra Wxx\./);
});
test('a long message keeps its end, and languages are written as they are',async()=>{
 const t=`currículum de cajera. ${'Atendía clientes en la tienda y anotaba cada venta en el cuaderno del local. '.repeat(35)} Bachillerato en el Liceo de Poás en 2012. ingles basico y español nativo`;
 assert.ok(t.length>2500&&t.length<4000);
 const c=await charla(cv,con(V({puesto:'Cajera',estudios:['Bachillerato, Liceo de Poás, 2012'],idiomas:['ingles basico','español nativo']})),t);
 const d=c.estado.datos;assert.deepEqual(d.idiomas,['Inglés básico','Español nativo']);assert.equal(d.estudios[0].fechas,'2012');
 const {idiomaConNivel}=await import(doc+'lector.ts');assert.deepEqual(['native english','basic spanish'].flatMap(idiomaConNivel),['Native English','Basic Spanish']);
 const {saludoPorDefecto}=await import('../../src/lib/cv/documento.ts');assert.equal(saludoPorDefecto({destinatario:'Don Rolando Pérez'},'es'),'Buen día, don Rolando Pérez:');assert.equal(saludoPorDefecto({destinatario:'Donato Pérez'},'es'),'Buen día, Donato Pérez:');
});
test('a discount with a condition, said «les rebajo», is only a note',async()=>{
 const b={lineas:[linea('Cobertura',380000),linea('Álbum',75000)],cliente:'Rosa Mora'},dice='si pagan todo adelantado les rebajo 25 mil';
 const c=conversar(motor,cotizacion,con(Q({...b,notas:[dice],descuento:{porcentaje:0,monto:25000,solo_en:'',solo_nota:true}})));
 await c.abre('cotización para Rosa Mora: cobertura 380 mil y álbum 75 mil');await c.dice(dice);
 assert.match(campo(c,'Total'),/455\.000/);assert.match(campo(c,'Nota'),/rebajo 25 mil/);assert.equal(c.estado.datos.sin_aplicar,undefined);
});
test('amounts said in parts are one amount',()=>{
 const p=t=>lineasDichas(t).lineas.map(x=>[x.cantidad,x.precio]);
 for(const [t,r] of [['pintar 1 millón 250 mil',[[1,1250000]]],['pintar un millón 200 mil',[[1,1200000]]],['tubo a 6 mil 500 cada uno',[[1,6500]]],['3 rótulos de 45 mil',[[3,45000]]],['2 lonas de 28 mil quinientos',[[2,28500]]],['mano de obra 35 rojos',[[1,35000]]],['5 globos rojos a 500 cada uno',[[5,500]]],['mano de obra 40 mil, 250 blocks a 600',[[1,40000],[250,600]]]])assert.deepEqual(p(t),r,t);
 assert.equal(ivaDicho('tax is separate'),'mas_iva');assert.equal(telefonoEn('trabajé 2005-2023'),'');assert.equal(telefonoEn('2010-2015, tel 2440-1020'),'24401020');
});
test('a misspelled document is still that document, and what is near is not',()=>{
 const va=(t,l='es')=>{const d=decidir(t,{pagina:l,user,anterior:null});return d?.flujo??d?.tool??null;};
 for(const [t,f] of [['quiero mi oja de vida','hacer_cv'],['i need a resme','hacer_cv'],['haceme un curiculun','hacer_cv'],['a refrence letter for my maid please, i need a letter','hacer_carta'],['cotisacion para un cliente','hacer_cotizacion'],['i need a qoute for a client','hacer_cotizacion']])assert.equal(va(t),f,t);
 for(const [t,l] of [['i need a letter translated','en'],['i need a letter from a doctor','en'],['reparar laptop acer','es'],['busco clases extracurriculares para mi hijo','es'],['quiero una cotización de pintura','es'],['get me a quote from a plumber under $200','en'],['cotización porfa, soy de Heredia','es']])assert.doesNotMatch(va(t,l)??'',/^hacer_/,t);
});
test('without the model: closing is not a fact, and nobody is called «looks good»',async()=>{
 const sin={...ctxDe(pro),ia:async()=>null};
 let c=await charla(cotizacion,sin,'Hacer una cotización','es pa don Hernán Quesada, 8888 6417','lavado de tanque 95 mil','sin iva','ahora sí');
 assert.equal(campo(c,'Cliente').split('\n')[0],'don Hernán Quesada');assert.equal(campo(c,'Trabajos'),'Lavado de tanque: ₡95.000');assert.equal(campo(c,'Nota'),'');
 c=await charla(cotizacion,{...sin,locale:'en'},'quote for a client','roof repair 185,000','no, that is all','looks good');assert.equal(c.ultima.kind,'question');assert.match(c.ultima.text,/Who is the quote for/);
 c=await charla(cotizacion,sin,'Hacer una cotización','álbum 75 mil','si pagan todo les rebajo 25 mil');assert.doesNotMatch(JSON.stringify(c.estado),/"precio":"25000"/);
});
test('«¿y eso cuánto cuesta?» inside a document is about the document; the language of a place name is the one of the chat',async()=>{
 const {PRECIO_DEL_DOCUMENTO}=await import(doc+'_comun.ts'),{idiomaDicho}=await import(doc+'idioma.ts');
 assert.ok(PRECIO_DEL_DOCUMENTO.test('y eso cuanto cuesta?'));assert.equal(idiomaDicho('can i get it in spanish?')?.idioma,'es');
 const {idiomaDelMensaje}=await import(src+'idioma.ts');assert.equal(idiomaDelMensaje('Santa Bárbara de Heredia','en',['there is a wasp nest above the window']),'en');assert.equal(idiomaDelMensaje('Clases de guitarra en Heredia','en'),'es');
 const que=t=>decidir(t,{pagina:'es',user:null,anterior:null})?.input?.que;assert.equal(que('cambiar el teléfono fijo de la casa'),'Redes e internet');assert.equal(que('se me quebró el teléfono'),'Reparación de celulares');assert.equal(que('hay un avispero en el techo'),'Fumigación');
});
