// Design (register rows 60, 61, 63, 64, 65, 66, 67). Same writers as the /api/pro routes:
//  · 61 mood-boards / mood-board-templates: idea boards (text, colour swatches, notes, arrows, catalogue items; no
//    photos), the p1 board published to the linked client with an owner comment and, when the client view shows
//    boards (pro_client_dashboards.show_mood_boards), a client comment as the client (p_actor = client, requestId).
//    One layout template of the owner.
//  · 63 floor-plans / floor-object-library: p1 kitchen+bathroom plan with objects (one from the owner's library),
//    p5 house drawn as two levels (Primer nivel / Segundo nivel), library of custom 3D objects.
//  · 65 floor-plans import_scan: a RoomPlan «CapturedRoom» JSON of p6's living room, parsed by the route's own
//    parser (parseScanJson); stores the plan and the immutable scan record (hash only, no file). No hardware.
//  · 66 takeoffs: a generated line-drawing plan (white background, black walls, room labels, dimension lines; SVG →
//    JPG with sharp, no photo) uploaded to p3 through the work-files flow (reserve → bucket pro-work-files → verify →
//    ready), plan_create with the size read from the stored image, scale, area/length/count measurements and
//    send_estimate (writes a DRAFT private estimate of p3; nothing is shared or sent).
//  · 60 catalog-clipper «import»: clips with data authored here (as the bookmarklet sends it); nothing is fetched,
//    reserved .example hosts only, no images; one saved as an existing catalogue item, one in review, one discarded.
//  · 64 walkthrough / render / AR: nothing stored (computed in the browser from the 63 plans); AR needs native code.
//  · 67 AI plan reading: NOT seeded. A review record needs a «ready» AI suggestion (pro_ai_begin/finish after the
//    owner's AI consent and usage cap), i.e. an AI provider call; the brief allows no AI calls or fabricated output.
// Nothing here notifies anyone (writers insert only their own rows, receipts and history).
import {createHash} from 'node:crypto';
import sharp from 'sharp';
import {uuid,tid,must,appModules} from '../lib.mjs';

const S='design',k=(...p)=>uuid([S,...p].join(':'));
const box=(x,y,w,h)=>({x,y,w,h,rotation:0});
const sw=(id,x,y,color,label)=>({kind:'swatch',id,...box(x,y,1300,1300),color,label});
const txt=(id,x,y,w,text,color='#162543')=>({kind:'text',id,...box(x,y,w,600),text,color});
const note=(id,x,y,w,h,text)=>({kind:'note',id,...box(x,y,w,h),text});
const arrow=(id,x,y,w,h,color='#00a3c4')=>({kind:'arrow',id,...box(x,y,w,h),color,points:[[0,500],[1000,500]]});
const prod=(id,x,y,productId)=>({kind:'product',id,...box(x,y,2200,2200),productId:tid(productId),fileId:null,showPrice:true});
// Elements get deterministic ids from board/page keys.
const BOARDS=[
 {key:'p1-acabados',work:'p1',name:'Cocina y baño principal: acabados',room:'Cocina',format:'wide',publish:true,
  comment:'Le dejamos la propuesta de acabados. Los colores son de referencia; las muestras físicas se revisan en la próxima visita.',
  clientComment:'Me gusta mucho la combinación del cuarzo con la madera. ¿Los tiradores pueden ser en negro mate como la grifería?',
  pages:[
  {name:'Cocina',background:'#f7f4ef',elements:i=>[
   txt(i('t'),400,300,7000,'Cocina cálida: cuarzo claro, madera y detalles oscuros'),
   sw(i('s1'),400,1300,'#f2efe9','Sobre: cuarzo blanco nube'),sw(i('s2'),1900,1300,'#c8a27a','Muebles: melamina roble claro'),
   sw(i('s3'),3400,1300,'#3f4a55','Tiradores: gris grafito'),sw(i('s4'),4900,1300,'#e6e2da','Paredes: blanco hueso'),
   arrow(i('a1'),6300,1700,900,500),prod(i('p1'),7300,1100,'prod-luminaria'),
   note(i('n1'),400,3000,6200,1300,'Iluminación bajo los muebles altos con paneles LED de luz cálida. Salpicadero de 10 cm en el mismo cuarzo del sobre.'),
   note(i('n2'),7000,3600,2600,1300,'Fregadero bajo cubierta, centrado con la ventana.'),
  ]},
  {name:'Baño principal',background:'#ffffff',elements:i=>[
   txt(i('t'),400,300,7000,'Baño principal: tonos neutros y grifería negra'),
   sw(i('s1'),400,1300,'#ffffff','Paredes: porcelanato 30×60 blanco'),sw(i('s2'),1900,1300,'#9aa3a8','Juntas: gris cemento'),
   sw(i('s3'),3400,1300,'#1f1f1f','Grifería: negro mate'),sw(i('s4'),4900,1300,'#b9a58c','Mueble: roble natural'),
   arrow(i('a1'),6300,1700,900,500),prod(i('p1'),7300,1100,'prod-porcelanato'),
   note(i('n1'),400,3000,6200,1300,'Piso de ducha antideslizante en el mismo tono de las paredes. Nicho empotrado de 30×60 cm en la ducha.'),
  ]},
  {name:'Resumen para aprobar',background:'#f4f7fa',elements:i=>[
   txt(i('t'),400,300,8000,'Decisiones pendientes antes de pedir materiales'),
   note(i('n1'),400,1200,4300,1500,'1. Color de los tiradores de la cocina (grafito o negro mate).'),
   note(i('n2'),5000,1200,4300,1500,'2. Fregadero: acero inoxidable doble o granito negro.'),
   note(i('n3'),400,3000,4300,1500,'3. Junta del enchape del baño: gris cemento o blanco.'),
   sw(i('s1'),5000,3000,'#1f1f1f','Opción negro mate'),sw(i('s2'),6500,3000,'#3f4a55','Opción grafito'),
  ]},
 ]},
 {key:'p3-local',work:'p3',name:'Local comercial: identidad del café',room:'Salón de clientes',format:'a4',pages:[
  {name:'Materiales y colores',background:'#fbf8f3',elements:i=>[
   txt(i('t'),500,400,9000,'Salón cálido con madera de teca y cielo claro'),
   sw(i('s1'),500,1500,'#6b4a2f','Barra: teca natural'),sw(i('s2'),2100,1500,'#efe6d8','Paredes: crema'),
   sw(i('s3'),3700,1500,'#2f3b33','Acento: verde café'),sw(i('s4'),5300,1500,'#ffffff','Cielo: gypsum blanco'),
   prod(i('p1'),7000,1400,'prod-luminaria'),
   note(i('n1'),500,3300,6000,1500,'Iluminación general con paneles LED y luz puntual sobre la barra. Trabajos después de las 6 p. m.'),
  ]},
 ]},
 {key:'p6-pintura',work:'p6',name:'Paleta de pintura interior',room:'Sala y pasillos',format:'a4',pages:[
  {name:'Paleta principal',background:'#fbfaf8',elements:i=>[
   txt(i('t'),500,400,9000,'Paleta propuesta para sala, pasillo y dormitorios'),
   sw(i('s1'),500,1500,'#efe9df','Sala: arena suave'),sw(i('s2'),2100,1500,'#d9dfd6','Pasillo: verde salvia claro'),
   sw(i('s3'),3700,1500,'#e3e7ee','Dormitorios: gris azulado'),sw(i('s4'),5300,1500,'#ffffff','Cielos: blanco mate'),
   prod(i('p1'),7000,1400,'prod-pintura'),
   note(i('n1'),500,3400,6000,1500,'Acabado lavable en áreas de paso. Le recomendamos aprobar una muestra en pared antes de comprar toda la pintura.'),
  ]},
 ]},
];
const TEMPLATE={key:'tpl-acabados',name:'Paleta de acabados (4 colores y notas)',format:'wide',background:'#f7f4ef',elements:i=>[
 txt(i('t'),400,300,7000,'Espacio: título de la propuesta'),
 sw(i('s1'),400,1300,'#f2efe9','Superficie principal'),sw(i('s2'),1900,1300,'#c8a27a','Madera'),sw(i('s3'),3400,1300,'#3f4a55','Acento'),sw(i('s4'),4900,1300,'#e6e2da','Paredes'),
 note(i('n1'),400,3000,6200,1300,'Notas para el cliente: materiales, mantenimiento y plazos de pedido.'),
]};
// Library of custom 3D objects (metres).
const LIBRARY=[
 {key:'isla',name:'Isla de cocina 1,8 m',w:1.8,d:0.9,h:0.9,color:'#c8a27a'},
 {key:'lavamanos',name:'Mueble de lavamanos flotante',w:0.8,d:0.45,h:0.55,color:'#b9a58c'},
 {key:'barra',name:'Barra de atención en teca',w:3.2,d:0.6,h:1.05,color:'#6b4a2f'},
];
const W=(id,a,b,t=0.15)=>({id,a,b,thickness:t});
const R=(id,name,x1,y1,x2,y2)=>({id,name,points:[[x1,y1],[x2,y1],[x2,y2],[x1,y2]]});
const O=(id,kind,x,y,w,d,rotation=0)=>({id,kind,x,y,w,d,rotation});
const C=(id,lib,x,y,rotation=0)=>{const l=LIBRARY.find(v=>v.key===lib);return {id,kind:'custom',x,y,w:l.w,d:l.d,rotation,h:l.h,label:l.name,libraryId:k('lib',lib),color:l.color};};
const PLANS=[
 {key:'p1-plano',work:'p1',name:'Planta de cocina y baño principal',unit:'m',content:{
  walls:[W('w1',[0,0],[4,0]),W('w2',[4,0],[4,3.5]),W('w3',[4,3.5],[0,3.5]),W('w4',[0,3.5],[0,0]),W('w5',[4,0],[6.4,0]),W('w6',[6.4,0],[6.4,2]),W('w7',[6.4,2],[4,2])],
  openings:[{id:'o1',wallId:'w3',kind:'door',offset:1.5,width:0.9},{id:'o2',wallId:'w1',kind:'window',offset:1,width:1.5},{id:'o3',wallId:'w7',kind:'door',offset:0.8,width:0.8},{id:'o4',wallId:'w6',kind:'window',offset:0.7,width:0.6}],
  rooms:[R('r1','Cocina',0,0,4,3.5),R('r2','Baño principal',4,0,6.4,2)],
  dimensions:[{id:'d1',a:[0,-0.4],b:[4,-0.4]},{id:'d2',a:[-0.4,0],b:[-0.4,3.5]},{id:'d3',a:[4,-0.4],b:[6.4,-0.4]},{id:'d4',a:[6.8,0],b:[6.8,2]}],
  wallHeight:2.6,level:{name:'Primer nivel',order:1},
  objects:[O('f1','stove',0.5,0.4,0.76,0.65),O('f2','fridge',3.5,0.45,0.8,0.75),O('f3','sink',2,0.35,0.6,0.5),C('f4','isla',2,2.2),
   O('f5','toilet',5.9,0.45,0.4,0.7),O('f6','shower',4.55,0.55,0.9,0.9),C('f7','lavamanos',5.4,1.7,180)],
 }},
 {key:'p5-nivel1',work:'p5',name:'Casa en Grecia: primer nivel',unit:'m',content:{
  walls:[W('w1',[0,0],[8,0],0.2),W('w2',[8,0],[8,10],0.2),W('w3',[8,10],[0,10],0.2),W('w4',[0,10],[0,0],0.2),
   W('w5',[5,0],[5,6],0.12),W('w6',[5,4],[8,4],0.12),W('w7',[0,6],[8,6],0.12),W('w8',[2.5,6],[2.5,10],0.12),W('w9',[0,8],[2.5,8],0.12)],
  openings:[{id:'o1',wallId:'w1',kind:'door',offset:1.5,width:1},{id:'o2',wallId:'w1',kind:'window',offset:3,width:1.6},{id:'o3',wallId:'w2',kind:'window',offset:1.2,width:1.2},
   {id:'o4',wallId:'w5',kind:'door',offset:4.5,width:0.9},{id:'o5',wallId:'w7',kind:'door',offset:3.5,width:0.8},{id:'o6',wallId:'w8',kind:'door',offset:2.8,width:0.7},
   {id:'o7',wallId:'w3',kind:'window',offset:2.5,width:1.5},{id:'o8',wallId:'w4',kind:'window',offset:0.6,width:0.6}],
  rooms:[R('r1','Sala y comedor',0,0,5,6),R('r2','Cocina',5,0,8,4),R('r3','Escalera',5,4,8,6),R('r4','Cuarto de pilas',0,6,2.5,8),R('r5','Baño de visitas',0,8,2.5,10),R('r6','Dormitorio de visitas',2.5,6,8,10)],
  dimensions:[{id:'d1',a:[0,-0.6],b:[8,-0.6]},{id:'d2',a:[-0.6,0],b:[-0.6,10]},{id:'d3',a:[0,-0.3],b:[5,-0.3]}],
  wallHeight:2.7,level:{name:'Primer nivel',order:1},
  objects:[O('f1','sofa',1.5,1,2,0.9),O('f2','table',2.5,4.2,1.6,0.9),O('f3','stove',6,0.4,0.76,0.65),O('f4','fridge',7.5,0.45,0.8,0.75),O('f5','sink',6.9,3.6,0.6,0.5,180),
   O('f6','stairs',6.5,5,1,3,90),O('f7','washer',0.4,7.6,0.6,0.6),O('f8','toilet',0.4,9.5,0.4,0.7,180),O('f9','sink',1.8,9.6,0.6,0.5,180),O('f10','bed',5.2,8.8,1.6,2),O('f11','wardrobe',7.3,7,1.2,0.6,90)],
 }},
 {key:'p5-nivel2',work:'p5',name:'Casa en Grecia: segundo nivel',unit:'m',content:{
  walls:[W('w1',[0,0],[8,0],0.2),W('w2',[8,0],[8,7.5],0.2),W('w3',[8,7.5],[0,7.5],0.2),W('w4',[0,7.5],[0,0],0.2),
   W('w5',[5,0],[5,4.5],0.12),W('w6',[5,2.5],[8,2.5],0.12),W('w7',[0,4.5],[8,4.5],0.12),W('w8',[4,4.5],[4,7.5],0.12)],
  openings:[{id:'o1',wallId:'w1',kind:'window',offset:1.5,width:1.8},{id:'o2',wallId:'w2',kind:'window',offset:0.8,width:0.8},{id:'o3',wallId:'w5',kind:'door',offset:3.3,width:0.9},
   {id:'o4',wallId:'w6',kind:'door',offset:0.4,width:0.8},{id:'o5',wallId:'w7',kind:'door',offset:2.6,width:0.8},{id:'o6',wallId:'w7',kind:'door',offset:5.2,width:0.8},
   {id:'o7',wallId:'w3',kind:'window',offset:1.2,width:1.5},{id:'o8',wallId:'w3',kind:'window',offset:5,width:1.5}],
  rooms:[R('r1','Dormitorio principal',0,0,5,4.5),R('r2','Baño principal',5,0,8,2.5),R('r3','Escalera',5,2.5,8,4.5),R('r4','Dormitorio 2',0,4.5,4,7.5),R('r5','Estudio',4,4.5,8,7.5)],
  dimensions:[{id:'d1',a:[0,-0.6],b:[8,-0.6]},{id:'d2',a:[-0.6,0],b:[-0.6,7.5]}],
  wallHeight:2.5,level:{name:'Segundo nivel',order:2},
  objects:[O('f1','bed',2,2,1.6,2),O('f2','wardrobe',4.3,1,1.2,0.6,90),O('f3','shower',5.6,0.6,0.9,0.9),O('f4','toilet',7.6,0.5,0.4,0.7),O('f5','sink',6.8,2.1,0.6,0.5,180),
   O('f6','stairs',6.5,3.5,1,3,90),O('f7','bed',2,6.2,1.6,2),O('f8','desk',6,7,1.2,0.6,180),O('f9','chair',6,6.4,0.5,0.5)],
 }},
];
// Apple RoomPlan «CapturedRoom» export of p6's living/dining room (5,2 × 4,1 m), as the scanner app writes it.
const surface=(cx,cz,dx,dz,len,h)=>({dimensions:[len,h,0],transform:[dx,0,dz,0,0,1,0,0,-dz,0,dx,0,cx,h/2,cz,1]});
const SCAN={key:'p6-scan',work:'p6',name:'Sala y comedor (escaneo de la visita)',fileName:'sala-comedor-roomplan.json',data:JSON.stringify({version:2,
 walls:[surface(2.6,0,1,0,5.2,2.5),surface(5.2,2.05,0,1,4.1,2.5),surface(2.6,4.1,1,0,5.2,2.5),surface(0,2.05,0,1,4.1,2.5)],
 doors:[surface(1.2,4.1,1,0,0.9,2.1)],windows:[surface(3.4,0,1,0,1.6,1.2),surface(5.2,1.6,0,1,1.2,1.2)],openings:[],objects:[]})};
// Catalogue clips (row 60): authored metadata as the bookmarklet would send it; reserved .example hosts; no images.
const CLIPS=[
 {key:'panel-led',url:'https://www.ferreteria-los-angeles-escazu.example/iluminacion/panel-led-18w-empotrable',decision:'saved',productId:'prod-luminaria',
  metadata:{name:'Panel LED 18 W empotrable, luz cálida 3000 K',description:'Panel redondo de 22 cm para cielo de gypsum, 1 400 lúmenes, driver incluido.',price:9800,currency:'CRC',image:null,sku:'LED-18-RD',brand:'Genérica'}},
 {key:'griferia',url:'https://tienda.acabados-del-valle.example/banos/griferia-monomando-negro-mate',decision:null,
  metadata:{name:'Grifería monomando para lavamanos, negro mate',description:'Cuerpo de latón, cartucho cerámico de 35 mm, incluye mangueras de 40 cm.',price:52500,currency:'CRC',image:null,sku:'GRF-MN-NM',brand:'Genérica'}},
 {key:'porcelanato',url:'https://tienda.acabados-del-valle.example/pisos/porcelanato-60x60-gris-cemento',decision:'discarded',
  metadata:{name:'Porcelanato 60×60 gris cemento mate',description:'Rectificado, tráfico alto, caja de 1,44 m².',price:21900,currency:'CRC',image:null,sku:'POR-6060-GC',brand:'Genérica'}},
];
// Takeoff plan of p3 (local comercial 10 × 8,5 m). Image 1600 × 1200 (already within the route's 1600 px canonical
// size), 110 px per metre, origin at (200,110), title block on the right. Ids carry «v2»: the first drawing (v1,
// title block cut off) is archived/trashed through the same writers when present (local stack only).
const TK={work:'p3',fileName:'Plano arquitectónico del local.jpg',title:'Planta arquitectónica: local comercial',img:[1600,1200],px:110,ox:200,oy:110,v:'v2'};
const X=m=>TK.ox+TK.px*m,Y=m=>TK.oy+TK.px*m,n6=v=>Math.round(v*1e6)/1e6,P=(mx,my)=>[n6(X(mx)/TK.img[0]),n6(Y(my)/TK.img[1])];
const SALON=[[0,0],[7.5,0],[7.5,3.5],[10,3.5],[10,8.5],[0,8.5]];
const MEASURES=[
 {key:'piso',kind:'area',name:'Piso de porcelanato del salón',color:'#0089bb',points:SALON.map(p=>P(...p)),wasteBps:1000,productId:'prod-porcelanato',estimate:true},
 {key:'cielo',kind:'area',name:'Cielo raso en gypsum del salón',color:'#2b8a3e',points:SALON.map(p=>P(...p)),wasteBps:500,productId:null},
 {key:'paredes',kind:'length',name:'Paredes del salón para pintura (altura 3 m)',color:'#d9480f',points:[...SALON,SALON[0]].map(p=>P(...p)),multiplierMode:'height',multiplierMilli:3000,wasteBps:500,productId:null},
 {key:'paneles',kind:'count',name:'Paneles LED de 18 W',color:'#7048e8',points:[[1.5,1.5],[4,1.5],[6.2,1.5],[1.5,4.5],[4,4.5],[6.2,4.5],[8.7,5.2],[1.5,7.2],[4,7.2],[8.7,7.4]].map(p=>P(...p)),wasteBps:0,productId:'prod-luminaria',estimate:true},
 {key:'barra',kind:'length',name:'Barra de atención en teca',color:'#e67700',points:[P(6,5.6),P(9.2,5.6)],wasteBps:0,productId:null},
];
function planSvg(){
 const [w,h]=TK.img,L=(x1,y1,x2,y2,s=6)=>`<line x1="${X(x1)}" y1="${Y(y1)}" x2="${X(x2)}" y2="${Y(y2)}" stroke="#000" stroke-width="${s}" stroke-linecap="square"/>`;
 const T=(mx,my,t,size=26,weight=600)=>`<text x="${X(mx)}" y="${Y(my)}" font-family="Helvetica, Arial, sans-serif" font-size="${size}" font-weight="${weight}" text-anchor="middle" fill="#000">${t}</text>`;
 const dim=(x1,y1,x2,y2,label,vertical)=>{const ax=X(x1),ay=Y(y1),bx=X(x2),by=Y(y2),t=8;
  return `<g stroke="#000" stroke-width="2"><line x1="${ax}" y1="${ay}" x2="${bx}" y2="${by}"/>${vertical?`<line x1="${ax-t}" y1="${ay}" x2="${ax+t}" y2="${ay}"/><line x1="${bx-t}" y1="${by}" x2="${bx+t}" y2="${by}"/>`:`<line x1="${ax}" y1="${ay-t}" x2="${ax}" y2="${ay+t}"/><line x1="${bx}" y1="${by-t}" x2="${bx}" y2="${by+t}"/>`}</g>`
   +(vertical?`<text x="${ax-14}" y="${(ay+by)/2}" font-family="Helvetica, Arial, sans-serif" font-size="24" text-anchor="middle" transform="rotate(-90 ${ax-14} ${(ay+by)/2})">${label}</text>`:`<text x="${(ax+bx)/2}" y="${ay-12}" font-family="Helvetica, Arial, sans-serif" font-size="24" text-anchor="middle">${label}</text>`);};
 const win=(x1,x2,y)=>`<rect x="${X(x1)}" y="${Y(y)-5}" width="${X(x2)-X(x1)}" height="10" fill="#fff" stroke="#000" stroke-width="2"/>`;
 return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="${w}" height="${h}" fill="#fff"/>
 ${L(0,0,10,0,10)}${L(10,0,10,8.5,10)}${L(10,8.5,5.8,8.5,10)}${L(4,8.5,0,8.5,10)}${L(0,8.5,0,0,10)}
 ${L(7.5,0,7.5,3.5)}${L(7.5,3.5,8.2,3.5)}${L(9.1,3.5,10,3.5)}${L(7.5,2,8.3,2)}${L(9.2,2,10,2)}
 ${win(0.8,3.2,8.5)}${win(6.4,9.2,8.5)}
 <path d="M ${X(4)} ${Y(8.5)} L ${X(4)} ${Y(6.7)} A ${TK.px*1.8} ${TK.px*1.8} 0 0 1 ${X(5.8)} ${Y(8.5)}" fill="none" stroke="#000" stroke-width="2"/>
 <rect x="${X(6)}" y="${Y(5.3)}" width="${TK.px*3.2}" height="${TK.px*0.6}" fill="none" stroke="#000" stroke-width="3"/>
 ${T(3.8,4.2,'SALÓN DE CLIENTES',34,700)}${T(3.8,4.6,'76,25 m²',24,400)}${T(8.75,1.1,'BODEGA',26)}${T(8.75,2.95,'BAÑO',26)}${T(7.6,5.15,'BARRA DE ATENCIÓN',22,400)}${T(4.9,8.25,'ACCESO',22,400)}
 ${dim(0,-0.45,10,-0.45,'10,00 m')}${dim(-0.7,0,-0.7,8.5,'8,50 m',true)}${dim(7.5,-0.2,10,-0.2,'2,50 m')}${dim(10.35,0,10.35,3.5,'3,50 m',true)}
 <g font-family="Helvetica, Arial, sans-serif" fill="#000"><rect x="${X(10.6)}" y="${Y(7.1)}" width="${TK.px*1.9}" height="${TK.px*1.4}" fill="none" stroke="#000" stroke-width="2"/>
 <text x="${X(10.7)}" y="${Y(7.45)}" font-size="20" font-weight="700">LOCAL COMERCIAL</text><text x="${X(10.7)}" y="${Y(7.75)}" font-size="18">Planta arquitectónica</text>
 <text x="${X(10.7)}" y="${Y(8.05)}" font-size="18">Área: 85,00 m²</text><text x="${X(10.7)}" y="${Y(8.35)}" font-size="18">Cotas en metros</text></g></svg>`;
}
const stable=v=>Array.isArray(v)?`[${v.map(stable).join(',')}]`:v&&typeof v==='object'?`{${Object.keys(v).sort().map(x=>JSON.stringify(x)+':'+stable(v[x])).join(',')}}`:JSON.stringify(v);
const sameElements=(stored,input)=>stored.length===input.length&&input.every(e=>{const s=stored.find(x=>x.id===e.id);return s&&Object.keys(e).every(key=>stable(s[key])===stable(e[key]));});

export async function seed(ctx){
 const {db,apply,owner,log}=ctx;
 const planned={design_mood_boards:BOARDS.length,design_mood_pages:BOARDS.reduce((n,b)=>n+b.pages.length,0),design_mood_published:BOARDS.filter(b=>b.publish).length,
  design_mood_comments:BOARDS.filter(b=>b.comment).length+BOARDS.filter(b=>b.clientComment).length,design_mood_templates:1,design_floor_library:LIBRARY.length,
  design_floor_plans:PLANS.length+1,design_floor_levels:new Set(PLANS.map(p=>`${p.work}:${p.content.level?.order}`)).size,design_room_scans:1,
  design_takeoff_plans:1,design_takeoff_measurements:MEASURES.length,design_takeoff_estimates:1,design_clips:CLIPS.length};
 const app=appModules(`export {moodBoardMutationSchema,moodClientMutationSchema} from './src/lib/pro/mood-boards';export {moodTemplateMutationSchema} from './src/lib/pro/mood-board-templates';
  export {floorPlanContentSchema} from './src/lib/pro/floor-plan';export {floorLibraryMutationSchema} from './src/lib/pro/floor-library';export {parseScanJson} from './src/lib/pro/room-scan';
  export {takeoffMutationSchema} from './src/lib/pro/takeoffs';export {workFileUploadSchema,canonicalWorkFileName} from './src/lib/pro/work-files';export {decodeDeliveryPhotoBase64} from './src/lib/pro/delivery-photo-base64';
  export {clipMetadataSchema,clipperUrlSchema} from './src/lib/pro/integrations/clipper/parse';export {organizerInputSchema} from './src/lib/pro/round8';`);
 const one=(table,f)=>must(table,f(db.from(table).select('*').eq('owner_id',owner)).maybeSingle());
 const rpc=(name,args)=>must(name,db.rpc(name,args));
 let writes=0;
 // Runs fn only with --apply; a dry run counts the pending write and stops the dependent chain (returns false).
 const write=async fn=>{writes++;if(!apply)return false;await fn();return true;};
 // 1. Mood boards (61).
 const mood=input=>rpc('pro_mood_boards_mutate',{p_actor:owner,p_input:app.moodBoardMutationSchema.parse(input)});
 for(const b of BOARDS){
  const id=k('board',b.key),workId=tid(b.work),pageIds=b.pages.map((_,n)=>k('board',b.key,'page',n));
  let board=await one('pro_mood_boards',q=>q.eq('id',id));
  if(!board){if(!await write(()=>mood({action:'board_create',actionId:k('board',b.key,'create'),workId,id,pageId:pageIds[0],name:b.name,room:b.room,pageFormat:b.format})))continue;board=await one('pro_mood_boards',q=>q.eq('id',id));}
  else if(board.name!==b.name||board.room!==b.room||board.page_format!==b.format){ // realign an earlier seed version
   await write(()=>mood({action:'board_update',actionId:k('board',b.key,'update',b.name,b.room,b.format),workId,id,revision:board.revision,name:b.name,room:b.room,pageFormat:b.format}));if(apply)board=await one('pro_mood_boards',q=>q.eq('id',id));}
  let ready=true;
  for(const [n,page] of b.pages.entries()){
   const pageId=pageIds[n],elements=page.elements(s=>k('board',b.key,'page',n,s));
   let cur=await one('pro_mood_board_pages',q=>q.eq('id',pageId));
   if(!cur){if(!await write(()=>mood({action:'page_add',actionId:k('board',b.key,'page',n,'add'),workId,id,revision:board.revision,pageId}))){ready=false;continue;}
    board=await one('pro_mood_boards',q=>q.eq('id',id));cur=await one('pro_mood_board_pages',q=>q.eq('id',pageId));}
   if(cur.name!==page.name||cur.background!==page.background||!sameElements(cur.elements||[],elements)){
    const sig=createHash('sha256').update(stable({name:page.name,background:page.background,elements})).digest('hex').slice(0,16);
    if(!await write(()=>mood({action:'page_save',actionId:k('board',b.key,'page',n,'save',sig),workId,id,revision:cur.revision,pageId,name:page.name,background:page.background,elements})))ready=false;
    else board=await one('pro_mood_boards',q=>q.eq('id',id));}
  }
  if(!b.publish||!ready)continue;
  // Publish to the linked client of p1 (in-app only), then the owner's and the client's comments on that version.
  if(!board.published_version){if(!await write(()=>mood({action:'publish',actionId:k('board',b.key,'publish'),workId,id,revision:board.revision})))continue;board=await one('pro_mood_boards',q=>q.eq('id',id));}
  const ownerComment=k('board',b.key,'comment-owner');
  if(!await one('pro_mood_board_comments',q=>q.eq('id',ownerComment)))await write(()=>mood({action:'comment',actionId:k('board',b.key,'comment-owner','action'),workId,id,commentId:ownerComment,body:b.comment}));
  const client=ctx.accounts?.cliente,requestId=(ctx.clientLinks||{})[workId],clientComment=k('board',b.key,'comment-client');
  if(b.clientComment&&client&&requestId&&!await one('pro_mood_board_comments',q=>q.eq('id',clientComment))){
   const view=await must('client view',db.from('pro_client_dashboards').select('show_mood_boards').eq('owner_id',owner).eq('work_id',workId).maybeSingle());
   if(!view?.show_mood_boards)log(S,`client comment on ${b.key} waits for the client view to show idea boards (client-side section)`);
   else await write(()=>rpc('pro_mood_boards_client_mutate',{p_actor:client.id,p_input:app.moodClientMutationSchema.parse({action:'comment',actionId:k('board',b.key,'comment-client','action'),requestId,boardId:id,commentId:clientComment,version:board.published_version,body:b.clientComment})}));
  }
 }
 // 2. One layout template of the owner (61).
 const tplId=k('template',TEMPLATE.key);
 if(!await one('pro_mood_board_templates',q=>q.eq('id',tplId)))await write(()=>rpc('pro_mood_template_mutate',{p_actor:owner,p_input:app.moodTemplateMutationSchema.parse({action:'create',actionId:k('template',TEMPLATE.key,'create'),id:tplId,
  name:TEMPLATE.name,pageFormat:TEMPLATE.format,background:TEMPLATE.background,elements:TEMPLATE.elements(s=>k('template',TEMPLATE.key,s))})}));
 // 3. Library of custom 3D objects, then the floor plans that place them (63).
 for(const l of LIBRARY){const id=k('lib',l.key);if(await one('pro_floor_object_library',q=>q.eq('id',id)))continue;
  await write(()=>rpc('pro_floor_library_mutate',{p_actor:owner,p_input:floorLib(app,{action:'create',id,name:l.name,w:l.w,d:l.d,h:l.h,color:l.color,source:'manual'})}));}
 for(const p of PLANS){
  const id=k('plan',p.key),content=app.floorPlanContentSchema.parse(p.content),cur=await one('pro_floor_plans',q=>q.eq('id',id));
  if(!cur)await write(()=>rpc('pro_floor_plan_mutate',{p_actor:owner,p_input:{action:'create',actionId:k('plan',p.key,'create'),id,workId:tid(p.work),name:p.name,unit:p.unit,content}}));
  else if(cur.name!==p.name||stable(cur.content)!==stable(content)){const sig=createHash('sha256').update(stable({name:p.name,content})).digest('hex').slice(0,16);
   await write(()=>rpc('pro_floor_plan_mutate',{p_actor:owner,p_input:{action:'save',actionId:k('plan',p.key,'save',sig),id,revision:cur.revision,name:p.name,unit:p.unit,content}}));}
 }
 // 4. Room-scan import (65), mirroring the route: parse here, store the plan + scan record (hash, size, parser).
 const scanPlan=k('plan',SCAN.key);
 if(!await one('pro_floor_plans',q=>q.eq('id',scanPlan))){
  const parsed=app.parseScanJson(SCAN.data,false);if(!parsed.ok)throw new Error(`scan parse: ${parsed.reason}`);
  const bytes=new TextEncoder().encode(SCAN.data),sha256=createHash('sha256').update(bytes).digest('hex');
  await write(()=>rpc('pro_floor_plan_mutate',{p_actor:owner,p_input:{action:'import_scan',actionId:k('scan',SCAN.key,'import'),id:scanPlan,workId:tid(SCAN.work),name:SCAN.name,unit:'m',content:parsed.content,
   scan:{id:k('scan',SCAN.key),format:'json',fileName:SCAN.fileName,sizeBytes:bytes.length,sha256,parser:parsed.parser}}}));
 }
 // 5. Takeoffs (66).
 await takeoffs(ctx,app,one,rpc,write);
 // 6. Catalogue clips (60): «import» as the route does it (no fetch), then the owner's review.
 for(const c of CLIPS){
  const id=k('clip',c.key),url=app.clipperUrlSchema.parse(c.url);let cur=await one('pro_catalog_clips',q=>q.eq('id',id));
  if(!cur){const metadata={...app.clipMetadataSchema.parse({...c.metadata,source:'mixed',simulated:false}),source:'mixed',simulated:false,image:null};
   if(!await write(()=>rpc('pro_clip_create',{p_actor:owner,p_input:{actionId:k('clip',c.key,'import'),id,url,host:new URL(url).hostname,source:'bookmarklet',mode:'browser',metadata}})))continue;
   cur=await one('pro_catalog_clips',q=>q.eq('id',id));}
  if(c.decision&&cur.status==='review')await write(()=>rpc('pro_clip_review',{p_actor:owner,p_input:{action:'review',id,decision:c.decision,productId:c.productId?tid(c.productId):null}}));
 }
 if(!apply){Object.assign(ctx.counts,planned);log(S,`dry run: ${writes} writes pending`);return;}
 const count=async(table,f)=>{const {count:n,error}=await f(db.from(table).select('*',{count:'exact',head:true}).eq('owner_id',owner));if(error)throw new Error(`${table}: ${error.message}`);return n;};
 const boardIds=BOARDS.map(b=>k('board',b.key)),planIds=[...PLANS.map(p=>k('plan',p.key)),scanPlan];
 const levels=await must('levels',db.from('pro_floor_plans').select('work_id,content').eq('owner_id',owner).in('id',planIds));
 Object.assign(ctx.counts,{design_mood_boards:await count('pro_mood_boards',q=>q.in('id',boardIds)),design_mood_pages:await count('pro_mood_board_pages',q=>q.in('board_id',boardIds)),
  design_mood_published:await count('pro_mood_boards',q=>q.in('id',boardIds).not('published_version','is',null)),design_mood_comments:await count('pro_mood_board_comments',q=>q.in('board_id',boardIds)),
  design_mood_templates:await count('pro_mood_board_templates',q=>q.eq('id',tplId)),design_floor_library:await count('pro_floor_object_library',q=>q.in('id',LIBRARY.map(l=>k('lib',l.key)))),
  design_floor_plans:await count('pro_floor_plans',q=>q.in('id',planIds)),design_floor_levels:new Set(levels.filter(r=>r.content?.level).map(r=>`${r.work_id}:${r.content.level.order}`)).size,
  design_room_scans:await count('pro_room_scans',q=>q.eq('id',k('scan',SCAN.key))),design_takeoff_plans:await count('pro_work_takeoff_plans',q=>q.eq('id',k('takeoff',TK.v,'plan')).eq('archived',false)),
  design_takeoff_measurements:await count('pro_work_takeoff_measurements',q=>q.in('id',MEASURES.map(m=>k('takeoff',TK.v,'m',m.key)))),
  design_takeoff_estimates:(await must('send receipt',db.from('pro_work_takeoff_actions').select('action_id').eq('actor_id',owner).eq('action_id',k('takeoff',TK.v,'send')))).length,design_clips:await count('pro_catalog_clips',q=>q.in('id',CLIPS.map(c=>k('clip',c.key))))});
 log(S,`${writes} writes`);
}
const floorLib=(app,input)=>app.floorLibraryMutationSchema.parse(input);

async function takeoffs(ctx,app,one,rpc,write){
 const {db,owner}=ctx,workId=tid(TK.work),fileId=k('takeoff',TK.v,'file'),planId=k('takeoff',TK.v,'plan');
 const take=input=>rpc('pro_work_takeoffs_mutate',{p_actor:owner,p_input:app.takeoffMutationSchema.parse(input)});
 // 5a. Plan image through the work-files upload (same steps as POST /api/pro/work-files).
 const file=await one('pro_work_files',q=>q.eq('id',fileId));
 if(!file?.ready){
  if(!await write(async()=>{
   const raw=await sharp(Buffer.from(planSvg())).flatten({background:'#ffffff'}).jpeg({quality:92}).toBuffer();
   const input=app.workFileUploadSchema.parse({action:'upload',workId,fileId,name:TK.fileName,data:raw.toString('base64')});
   const decoded=app.decodeDeliveryPhotoBase64(input.data);
   // Same canonical JPEG as file-sniff.ts (sharp cannot be bundled by appModules): rotate, fit 1600, flatten, quality 80.
   const bytes=await sharp(decoded,{limitInputPixels:24_000_000,animated:false}).rotate().resize({width:1600,height:1600,fit:'inside',withoutEnlargement:true}).flatten({background:'#ffffff'}).jpeg({quality:80}).toBuffer();
   const sha256=createHash('sha256').update(bytes).digest('hex'),name=app.canonicalWorkFileName(input.name,'image/jpeg'),path=`${owner}/${fileId}.jpg`;
   let reserved=file;
   if(!reserved){const r=await rpc('pro_work_file_reserve',{p_actor:owner,p_input:{fileId,workId,sourceName:input.name,name,mimeType:'image/jpeg',rawSha256:createHash('sha256').update(decoded).digest('hex'),sha256,sizeBytes:bytes.length}});
    if(r.objectPath!==path)throw new Error('takeoff file: unexpected object path');reserved=r.file;}
   if(reserved.sha256!==sha256)throw new Error('takeoff file: reserved digest differs from the regenerated image');
   const up=await ctx.db.storage.from('pro-work-files').upload(path,bytes,{contentType:'image/jpeg',upsert:false,cacheControl:'0'});
   if(up.error&&String(up.error.statusCode)!=='409')throw new Error(`takeoff upload: ${up.error.message}`);
   const dl=await ctx.db.storage.from('pro-work-files').download(path);
   if(dl.error||createHash('sha256').update(new Uint8Array(await dl.data.arrayBuffer())).digest('hex')!==sha256)throw new Error('takeoff upload: stored bytes differ');
   await rpc('pro_work_file_ready',{p_actor:owner,p_file:fileId,p_sha256:sha256});
  }))return;
 }
 // 5b. Plan: the page size is read from the STORED image, as the route does.
 if(!await one('pro_work_takeoff_plans',q=>q.eq('id',planId))){
  if(!await write(async()=>{
   const meta=await rpc('pro_work_takeoff_file',{p_actor:owner,p_work:workId,p_file:fileId});
   const dl=await db.storage.from('pro-work-files').download(meta.objectPath);if(dl.error)throw new Error('takeoff plan: download');
   const size=await sharp(Buffer.from(await dl.data.arrayBuffer()),{limitInputPixels:24_000_000}).metadata();
   await rpc('pro_work_takeoffs_mutate',{p_actor:owner,p_input:{...app.takeoffMutationSchema.parse({action:'plan_create',actionId:k('takeoff',TK.v,'plan','create'),workId,id:planId,fileId,title:TK.title}),widthPx:size.width,heightPx:size.height}});
  }))return;
 }
 // 5c. Scale: the 10,00 m dimension line at the top of the drawing.
 const page=await one('pro_work_takeoff_pages',q=>q.eq('plan_id',planId).eq('page_number',1));
 if(!page.cal_length_milli&&!await write(()=>take({action:'page_calibrate',actionId:k('takeoff',TK.v,'calibrate'),workId,id:planId,revision:page.revision,pageNumber:1,unit:'m',
  calibration:{points:[P(0,-0.45),P(10,-0.45)],lengthMilli:10000}})))return;
 // 5d. Measurements.
 for(const m of MEASURES){const id=k('takeoff',TK.v,'m',m.key);if(await one('pro_work_takeoff_measurements',q=>q.eq('id',id)))continue;
  await write(()=>take({action:'measurement_create',actionId:k('takeoff',TK.v,'m',m.key,'create'),workId,id,planId,pageNumber:1,kind:m.kind,name:m.name,categoryId:null,color:m.color,points:m.points,
   manualMilli:null,multiplierMode:m.multiplierMode??'none',multiplierMilli:m.multiplierMilli??null,wasteBps:m.wasteBps,productId:m.productId?tid(m.productId):null}));}
 // 5e. «Enviar a cotización»: a new DRAFT private estimate of p3 (deterministic id from the action); nothing is shared.
 const sendId=k('takeoff',TK.v,'send');
 if(!await must('send receipt',db.from('pro_work_takeoff_actions').select('action_id').eq('actor_id',owner).eq('action_id',sendId).maybeSingle()))
  await write(()=>take({action:'send_estimate',actionId:sendId,workId,measurementIds:MEASURES.filter(m=>m.estimate).map(m=>k('takeoff',TK.v,'m',m.key)),estimateId:null,estimateRevision:null,language:'es'}));
 // 5f. Retire the v1 drawing if an earlier run made it: archive its plan and draft estimate, trash its file.
 const oldPlan=await one('pro_work_takeoff_plans',q=>q.eq('id',k('takeoff','plan')));
 if(oldPlan&&!oldPlan.archived)await write(()=>take({action:'plan_archive',actionId:k('takeoff','plan','archive'),workId,id:oldPlan.id,revision:oldPlan.revision}));
 const oldSend=await must('v1 send',db.from('pro_work_takeoff_actions').select('result').eq('actor_id',owner).eq('action_id',k('takeoff','send')).maybeSingle());
 const oldEstimate=oldSend?await one('pro_private_estimates',q=>q.eq('id',oldSend.result.estimate.estimateId)):null;
 if(oldEstimate&&!oldEstimate.archived)await write(()=>rpc('pro_private_estimate_mutate',{p_actor:owner,p_input:{action:'archive',actionId:k('takeoff','estimate','archive'),estimateId:oldEstimate.id,revision:oldEstimate.revision}}));
 const oldFile=await one('pro_work_files',q=>q.eq('id',k('takeoff','file')).eq('ready',true));
 if(oldFile){const meta=await one('pro_work_file_meta',q=>q.eq('file_id',oldFile.id));
  if(!meta?.trashed_at)await write(()=>rpc('pro_work_file_organizer_mutate',{p_actor:owner,p_input:app.organizerInputSchema.parse({action:'trash_file',actionId:k('takeoff','file','trash'),workId,subjectId:oldFile.id,revision:meta?.revision??0})}));}
}
