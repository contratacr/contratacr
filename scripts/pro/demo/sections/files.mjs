// Files (rows 25-31): company library and per-project folders, real generated documents (PDF plans drawn as lines,
// quote, contract, permit file summary, progress report, data sheets; CSV and XLSX lists; never photos), versions,
// team and customer comments, tags, favourites, trash/restore, per-folder access for team members, a copy from the
// library to a job, and files delivered to the linked client of p1. Same writers as /api/pro/work-files (reserve ->
// upload to bucket pro-work-files -> ready, publish), /company-files (upload/copy -> pro-company-files -> ready,
// folder_save, file_update), /file-versions, /company-file-versions, /work-file-organizer, /company-file-tags,
// /company-file-trash and /company-folder-access. None of these writers enqueues a notification or message.
// The file-sniff module (sharp) cannot be bundled here: sniff() mirrors its PDF/OOXML/CSV branches for these bytes.
import {Buffer} from 'node:buffer';
import {createHash} from 'node:crypto';
import zlib from 'node:zlib';
import {uuid,tid,must,crDate,appModules,DEMO_NAME,DEMO_OWNER_NAME,COMPANY_CONTACT,COMPANY_DOC_LINE} from '../lib.mjs';
import {loadTeam} from './team.mjs';
import {loadClientLinks} from './client.mjs';

const S='files',k=(...p)=>uuid([S,...p].join(':')),sha=b=>createHash('sha256').update(b).digest('hex');
// ---------- documents ----------
const MONTHS=['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
const fecha=(anchor,d)=>{const [y,m,day]=crDate(anchor,d).split('-').map(Number);return `${day} de ${MONTHS[m-1]} de ${y}`;};
const money=n=>'CRC '+Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g,'.');
const esc=s=>String(s).replace(/₡/g,'CRC ').replace(/[–—]/g,'-').replace(/[“”]/g,'"').replace(/[^\x00-\xff]/g,'?').replace(/([\\()])/g,'\\$1');
/** Minimal deterministic PDF (A4, Helvetica/Helvetica-Bold, WinAnsi): text, lines, rectangles. y grows downwards. */
function pdf(title,draw){
 const pages=[];let cur;const H=842,f=n=>+n.toFixed(2);
 const P={y:0,page(){cur=[];pages.push(cur);P.y=60;return P;},
  text(x,y,s,o={}){cur.push(`BT /${o.bold?'F2':'F1'} ${o.size||10} Tf ${o.gray??0} g ${f(x)} ${f(H-y)} Td (${esc(s)}) Tj ET`);return P;},
  line(x1,y1,x2,y2,w=1,g=0){cur.push(`${g} G ${w} w ${f(x1)} ${f(H-y1)} m ${f(x2)} ${f(H-y2)} l S`);return P;},
  rect(x,y,w,h,o={}){cur.push(`${o.fill??1} g ${o.stroke??0} G ${o.lw??1} w ${f(x)} ${f(H-y-h)} ${f(w)} ${f(h)} re ${o.fill!==undefined?(o.lw===0?'f':'B'):'S'}`);return P;},
  wrap(s,width,size=10){const out=[];let line='';for(const w of String(s).split(' ')){const t=line?line+' '+w:w;if(t.length*size*0.5>width&&line){out.push(line);line=w;}else line=t;}if(line)out.push(line);return out;}};
 draw(P);
 const objs=['<< /Type /Catalog /Pages 2 0 R >>',null,'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',`<< /Title (${esc(title)}) /Producer (${esc(DEMO_NAME)}) >>`];
 const kids=[];
 for(const ops of pages){const body=ops.join('\n');objs.push(`<< /Length ${Buffer.byteLength(body,'latin1')} >>\nstream\n${body}\nendstream`);objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${objs.length} 0 R >>`);kids.push(objs.length);}
 objs[1]=`<< /Type /Pages /Kids [${kids.map(n=>`${n} 0 R`).join(' ')}] /Count ${kids.length} >>`;
 let out='%PDF-1.4\n',offsets=[];objs.forEach((o,i)=>{offsets.push(Buffer.byteLength(out,'latin1'));out+=`${i+1} 0 obj\n${o}\nendobj\n`;});
 const xref=Buffer.byteLength(out,'latin1');
 out+=`xref\n0 ${objs.length+1}\n0000000000 65535 f \n${offsets.map(o=>String(o).padStart(10,'0')+' 00000 n \n').join('')}trailer\n<< /Size ${objs.length+1} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
 return Buffer.from(out,'latin1');
}
/** Business letterhead + flowing blocks: {h}, {p}, {kv:[[k,v]]}, {table:{cols:[[label,width,align]],rows}}, {sign:[a,b]}. */
function report(title,subtitle,blocks){
 return pdf(title,P=>{
  const head=()=>{P.page();P.rect(0,0,595,8,{fill:0.09,lw:0});P.text(50,42,DEMO_NAME,{bold:true,size:13});P.text(50,57,`${COMPANY_DOC_LINE} · ${COMPANY_CONTACT}`,{size:8,gray:0.35});P.line(50,66,545,66,0.6,0.6);P.y=98;};
  const need=h=>{if(P.y+h>790)head();};
  head();P.text(50,P.y,title,{bold:true,size:16});P.y+=18;if(subtitle){P.text(50,P.y,subtitle,{size:10,gray:0.3});P.y+=14;}P.y+=10;
  for(const b of blocks){
   if(b.h){need(40);P.y+=6;P.text(50,P.y,b.h,{bold:true,size:11.5});P.y+=16;}
   if(b.p)for(const l of P.wrap(b.p,495)){need(14);P.text(50,P.y,l);P.y+=14;}
   if(b.p)P.y+=4;
   if(b.kv)for(const [key,v] of b.kv){need(15);P.text(50,P.y,key,{bold:true,size:9.5});P.text(200,P.y,v,{size:9.5});P.y+=15;}
   if(b.table){const {cols,rows}=b.table,row=(cells,bold)=>{need(16);let x=50;cells.forEach((c,i)=>{const [,w,al]=cols[i],t=String(c);P.text(al==='r'?x+w-6-t.length*(bold?5:4.7):x+4,P.y,t,{size:9,bold});x+=w;});P.y+=6;P.line(50,P.y,545,P.y,0.4,0.75);P.y+=10;};
    need(30);P.rect(50,P.y-11,495,16,{fill:0.93,lw:0});row(cols.map(c=>c[0]),true);for(const r of rows)row(r,r.bold);P.y+=4;}
   if(b.sign){need(70);P.y+=40;b.sign.forEach((s,i)=>{const x=50+i*260;P.line(x,P.y,x+210,P.y,0.6);P.text(x,P.y+13,s,{size:9});});P.y+=30;}
  }
  P.text(50,815,'Documento generado desde el sistema de gestión de la empresa.',{size:7,gray:0.5});
 });
}
/** Line-drawing floor plan (white background, black walls, room labels, dimension lines). rooms in metres. */
function plan(title,sub,{w,h,rooms,doors=[],windows=[],openings=[],notes=[]}){
 return pdf(title,P=>{
  P.page();P.text(50,50,title,{bold:true,size:15});P.text(50,66,sub,{size:9.5,gray:0.3});
  const s=Math.min(470/w,520/h),ox=70,oy=110,X=x=>ox+x*s,Y=y=>oy+y*s;
  for(const r of rooms){P.rect(X(r.x),Y(r.y),r.w*s,r.h*s,{lw:2.4});P.text(X(r.x+r.w/2)-r.name.length*2.6,Y(r.y+r.h/2),r.name,{size:9,bold:true});P.text(X(r.x+r.w/2)-14,Y(r.y+r.h/2)+12,`${(r.w*r.h).toFixed(1).replace('.',',')} m²`,{size:8,gray:0.35});}
  P.rect(X(0),Y(0),w*s,h*s,{lw:4});
  // Door: opening in the wall plus the leaf drawn open at 90 degrees.
  for(const [x1,y1,x2,y2,dir] of doors){P.line(X(x1),Y(y1),X(x2),Y(y2),5,1);const L=Math.hypot(X(x2)-X(x1),Y(y2)-Y(y1));
   if(y1===y2)P.line(X(x1),Y(y1),X(x1),Y(y1)+(dir??(y1===0?1:-1))*L,0.7);else P.line(X(x1),Y(y1),X(x1)+(x1===0?L:-L),Y(y1),0.7);}
  for(const [x1,y1,x2,y2] of openings)P.line(X(x1),Y(y1),X(x2),Y(y2),5,1);
  for(const v of windows){const [x1,y1,x2,y2]=v;P.line(X(x1),Y(y1),X(x2),Y(y2),5,1);P.line(X(x1),Y(y1),X(x2),Y(y2),0.8);}
  const dim=(x1,y1,x2,y2,label)=>{P.line(x1,y1,x2,y2,0.5);const t=4;if(y1===y2){P.line(x1,y1-t,x1,y1+t,0.5);P.line(x2,y2-t,x2,y2+t,0.5);P.text((x1+x2)/2-label.length*2.2,y1-4,label,{size:8});}else{P.line(x1-t,y1,x1+t,y1,0.5);P.line(x2-t,y2,x2+t,y2,0.5);P.text(x1-34,(y1+y2)/2+3,label,{size:8});}};
  const m=v=>`${v.toFixed(2).replace('.',',')} m`;
  dim(X(0),Y(0)-18,X(w),Y(0)-18,m(w));dim(X(0)-14,Y(0),X(0)-14,Y(h),m(h));
  let x=0;for(const r of rooms.filter(r=>Math.abs(r.y+r.h-h)<1e-9)){if(r.x!==x)continue;dim(X(r.x),Y(h)+18,X(r.x+r.w),Y(h)+18,m(r.w));x=r.x+r.w;}
  let y=Y(h)+50;P.text(50,y,`Escala aproximada 1:${Math.round(1000*2.835/s/5)*5} en A4 · Medidas a ejes, en metros · Verificar en sitio antes de fabricar.`,{size:8,gray:0.35});
  for(const n of notes){y+=13;P.text(50,y,'· '+n,{size:8.5});}
  const tb=P.wrap(sub,200,6.5);P.rect(325,790-tb.length*9-14,220,tb.length*9+38,{lw:0.8});let ty=790-tb.length*9;P.text(331,ty,DEMO_NAME,{size:7,bold:true});
  for(const l of tb){ty+=9;P.text(331,ty,l,{size:6.5});}P.text(331,ty+11,'Lámina 1 de 1',{size:6.5});
 });
}
const csv=rows=>Buffer.from(rows.map(r=>r.map(c=>/[;"\n]/.test(String(c))?`"${String(c).replace(/"/g,'""')}"`:c).join(';')).join('\n')+'\n','utf8');
/** Minimal real XLSX (stored ZIP, fixed timestamps): one sheet, inline strings and numbers. */
function xlsx(sheet,rows){
 const x=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'),col=i=>String.fromCharCode(65+i);
 const data=rows.map((r,ri)=>`<row r="${ri+1}">${r.map((c,ci)=>typeof c==='number'?`<c r="${col(ci)}${ri+1}"><v>${c}</v></c>`:`<c r="${col(ci)}${ri+1}" t="inlineStr"><is><t>${x(c)}</t></is></c>`).join('')}</row>`).join('');
 const files=[['[Content_Types].xml','<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>'],
  ['_rels/.rels','<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
  ['xl/workbook.xml',`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${x(sheet)}" sheetId="1" r:id="rId1"/></sheets></workbook>`],
  ['xl/_rels/workbook.xml.rels','<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>'],
  ['xl/worksheets/sheet1.xml',`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${data}</sheetData></worksheet>`]];
 const local=[],central=[];let off=0;const T=0x6000,D=((2026-1980)<<9)|(11<<5)|1;
 for(const [n,body] of files){const name=Buffer.from(n),buf=Buffer.from(body,'utf8'),crc=zlib.crc32(buf);
  const h=Buffer.alloc(30);h.writeUInt32LE(0x04034b50,0);h.writeUInt16LE(20,4);h.writeUInt16LE(0x0800,6);h.writeUInt16LE(0,8);h.writeUInt16LE(T,10);h.writeUInt16LE(D,12);h.writeUInt32LE(crc,14);h.writeUInt32LE(buf.length,18);h.writeUInt32LE(buf.length,22);h.writeUInt16LE(name.length,26);h.writeUInt16LE(0,28);
  const c=Buffer.alloc(46);c.writeUInt32LE(0x02014b50,0);c.writeUInt16LE(20,4);c.writeUInt16LE(20,6);c.writeUInt16LE(0x0800,8);c.writeUInt16LE(0,10);c.writeUInt16LE(T,12);c.writeUInt16LE(D,14);c.writeUInt32LE(crc,16);c.writeUInt32LE(buf.length,20);c.writeUInt32LE(buf.length,24);c.writeUInt16LE(name.length,28);c.writeUInt32LE(off,42);
  local.push(h,name,buf);central.push(c,name);off+=30+name.length+buf.length;}
 const cd=Buffer.concat(central),e=Buffer.alloc(22);e.writeUInt32LE(0x06054b50,0);e.writeUInt16LE(files.length,8);e.writeUInt16LE(files.length,10);e.writeUInt32LE(cd.length,12);e.writeUInt32LE(off,16);
 return Buffer.concat([...local,cd,e]);
}
/** Mirrors file-sniff.ts for the formats generated here. */
function sniff(raw,name){
 const head=raw.subarray(0,16).toString('latin1'),ext=name.split('.').pop().toLowerCase();
 if(/^%PDF-[12]\.[0-9]/.test(head)&&/%%EOF[\t\r\n ]*$/.test(raw.subarray(-1024).toString('latin1')))return 'application/pdf';
 const all=raw.toString('latin1');
 if(head.startsWith('PK\u0003\u0004')&&all.includes('[Content_Types].xml')&&all.includes('xl/workbook.xml')&&ext==='xlsx')return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
 if(ext==='csv'){new TextDecoder('utf-8',{fatal:true}).decode(raw);return 'text/csv';}
 throw new Error(`files: unsupported generated file ${name}`);
}
const EXT={'application/pdf':'.pdf','text/csv':'.csv','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':'.xlsx'};

// ---------- folders ----------
const COMPANY=[
 {key:'contratos',name:'Contratos y garantías',favorite:true},
 {key:'plantillas',parent:'contratos',name:'Plantillas de contrato'},
 {key:'permisos',name:'Permisos municipales'},
 {key:'fichas',name:'Fichas técnicas de proveedores'},
 {key:'seguros',name:'Pólizas y seguros'},
 {key:'borradores',name:'Borradores 2025'},
];
const WORK=[
 {work:'p1',key:'planos',name:'Planos'},{work:'p1',key:'permisos',name:'Permisos'},{work:'p1',key:'facturas',name:'Compras y materiales'},
 {work:'p1',key:'cocina',parent:'planos',name:'Cocina y baño'},{work:'p1',key:'contrato',name:'Contrato y cotización'},
 {work:'p2',key:'planos',name:'Planos de la terraza'},
 {work:'p5',key:'estructurales',name:'Planos constructivos'},{work:'p5',key:'cfia',name:'Bitácora y trámites CFIA'},{work:'p5',key:'avance',name:'Informes de avance'},
];
// Team access to library folders (default: owner only).
const ACCESS=[['contratos','gerencia','edit'],['seguros','administracion','edit'],['fichas','supervisor','view'],['fichas','diseno','view']];

// ---------- document set ----------
function documents(anchor,q1){
 const F=d=>fecha(anchor,d);
 const kitchen=rev=>plan(`Plano de distribución: cocina y baño principal (revisión ${rev})`,`Gabriela Rojas Vargas · San Rafael de Escazú · ${F(rev==='A'?-58:-40)}`,{w:6.4,h:3.5,
  rooms:[{name:'Cocina',x:0,y:0,w:4,h:3.5},{name:'Baño principal',x:4,y:0,w:2.4,h:2},{name:'Pasillo',x:4,y:2,w:2.4,h:1.5}],
  doors:rev==='A'?[[1.5,3.5,2.4,3.5],[4,0.6,4,1.4]]:[[1.5,3.5,2.4,3.5],[4.8,2,5.6,2]],windows:[[1,0,2.5,0],[6.4,0.7,6.4,1.3]],
  notes:rev==='A'?['Puerta del baño hacia la cocina (propuesta inicial).','Sobre de cocina de 3,20 m lineales en la pared norte.']
   :['Revisión B: la puerta del baño se trasladó al pasillo, según lo conversado con la clienta.','Sobre de cocina de 3,20 m lineales en la pared norte.','Ducha de 0,90 × 0,90 m con piso antideslizante.']});
 const lines=(q1?.lines||[]).map(l=>[l.description,String(l.quantity),money(l.price),money(l.quantity*l.price)]);
 const sub=(q1?.lines||[]).reduce((s,l)=>s+l.quantity*l.price,0),iva=Math.round(sub*0.13),total=sub+iva;
 const quote=report('Cotización: remodelación de cocina y baño principal',`Preparada para Gabriela Rojas Vargas · ${F(-55)} · válida por 30 días`,[
  {kv:[['Cliente','Gabriela Rojas Vargas'],['Ubicación','Barrio Los Ángeles, San Rafael de Escazú, San José'],['Plazo estimado','75 días naturales']]},
  {h:'Detalle'},{table:{cols:[['Descripción',265],['Cant.',45,'r'],['Precio unitario',90,'r'],['Total',95,'r']],rows:[...lines,
   Object.assign(['','','Subtotal',money(sub)],{bold:true}),['','','IVA 13 %',money(iva)],Object.assign(['','','Total',money(total)],{bold:true})]}},
  {h:'Condiciones'},{p:'Forma de pago: 30 % al firmar el contrato, 40 % al terminar la obra gris y la fontanería, 30 % contra entrega. Los materiales de acabado se compran con la aprobación de la clienta. Precios en colones, IVA incluido en el total.'},
 ]);
 const contract=report('Contrato de obra: remodelación de cocina y baño principal',`Firmado en San José el ${F(-50)}`,[
  {p:`Entre ${DEMO_NAME}, en adelante "el contratista", representada por ${DEMO_OWNER_NAME}, y Gabriela Rojas Vargas, en adelante "la clienta", se conviene el presente contrato de obra para la remodelación de la cocina y el baño principal de la vivienda ubicada en Barrio Los Ángeles, San Rafael de Escazú.`},
  {h:'Primera: objeto'},{p:'El contratista ejecutará los trabajos descritos en la cotización aceptada por la clienta, que forma parte de este contrato: demolición, muebles de cocina, sobre de cuarzo, enchape del baño, fontanería e instalación eléctrica de la cocina.'},
  {h:'Segunda: precio y forma de pago'},{p:`El precio total es de ${money(total)}, IVA incluido, pagadero así: 30 % (${money(total*0.3)}) a la firma, 40 % (${money(total*0.4)}) al terminar la obra gris y la fontanería, y 30 % (${money(total*0.3)}) contra la entrega y el recibido conforme.`},
  {h:'Tercera: plazo'},{p:`La obra inicia el ${F(-45)} y tiene un plazo de 75 días naturales. Los cambios solicitados por la clienta se tramitan por escrito como órdenes de cambio y pueden ajustar el precio y el plazo.`},
  {h:'Cuarta: garantía'},{p:'El contratista garantiza la mano de obra por doce meses a partir de la entrega. La garantía de los equipos y materiales es la que otorga cada fabricante.'},
  {h:'Quinta: obligaciones de la clienta'},{p:'Dar acceso a la vivienda de lunes a viernes de 7 a. m. a 5 p. m., aprobar las selecciones de acabados en las fechas acordadas y realizar los pagos en los plazos indicados.'},
  {sign:[`${DEMO_OWNER_NAME}, por el contratista`,'Gabriela Rojas Vargas, la clienta']},
 ]);
 const permit=report('Trámite de permiso municipal de remodelación','Expediente interno · vivienda de la familia Rojas Vargas, San Rafael de Escazú',[
  {kv:[['Tipo de trámite','Permiso de remodelación interna sin cambio estructural'],['Presentado',F(-48)],['Estado','Aprobado'],['Responsable','Daniela Araya Castro']]},
  {h:'Requisitos presentados'},{table:{cols:[['Requisito',330],['Estado',80],['Fecha',85]],rows:[['Formulario de solicitud firmado por la propietaria','Entregado',crDate(anchor,-48)],['Plano de distribución (revisión A)','Entregado',crDate(anchor,-48)],['Presupuesto de la obra','Entregado',crDate(anchor,-48)],['Certificación de uso de suelo','Entregado',crDate(anchor,-49)],['Pago de impuesto de construcción','Pagado',crDate(anchor,-47)]]}},
  {h:'Observaciones'},{p:'La remodelación no modifica muros de carga ni la fachada. El permiso debe permanecer visible en la obra durante los trabajos.'},
 ]);
 const progress=report('Informe de avance de obra: casa de 140 m²',`Andrés Mora Jiménez · San Isidro de Grecia · corte al ${F(-2)}`,[
  {kv:[['Inicio de obra',F(-120)],['Avance general','46 %'],['Supervisor','Esteban Vargas Solano']]},
  {h:'Avance por etapa'},{table:{cols:[['Etapa',240],['Plan',85,'r'],['Real',85,'r'],['Estado',85]],rows:[['Cimientos y placa','100 %','100 %','Terminado'],['Paredes de block y columnas','100 %','100 %','Terminado'],['Vigas y entrepiso','90 %','85 %','En curso'],['Techo con estructura metálica','40 %','30 %','En curso'],['Electricidad y fontanería','25 %','20 %','En curso'],['Acabados','0 %','0 %','Pendiente']]}},
  {h:'Notas'},{p:'Las lluvias de la última semana atrasaron dos días el colado de la viga corona. Se programó la entrega de la estructura del techo para la próxima semana. El segundo desembolso del banco se solicitará al completar el techo.'},
 ]);
 const house=plan('Planta arquitectónica: casa de 140 m²',`Andrés Mora Jiménez · San Isidro de Grecia · ${F(-130)}`,{w:14,h:10,
  rooms:[{name:'Sala y comedor',x:0,y:0,w:7,h:5},{name:'Cocina',x:7,y:0,w:4,h:5},{name:'Pilas',x:11,y:0,w:3,h:2.5},{name:'Baño 2',x:11,y:2.5,w:3,h:2.5},{name:'Pasillo',x:0,y:5,w:14,h:1.2},
   {name:'Dormitorio principal',x:0,y:6.2,w:5,h:3.8},{name:'Baño principal',x:5,y:6.2,w:2.5,h:3.8},{name:'Dormitorio 2',x:7.5,y:6.2,w:3.3,h:3.8},{name:'Dormitorio 3',x:10.8,y:6.2,w:3.2,h:3.8}],
  doors:[[3,0,4,0],[3.8,6.2,4.6,6.2,1],[5.6,6.2,6.3,6.2,1],[8,6.2,8.8,6.2,1],[11.5,6.2,12.3,6.2,1],[11.8,5,12.6,5,-1]],windows:[[1,0,2.6,0],[8,0,9.5,0],[1.5,10,3.5,10],[8.4,10,9.9,10],[11.6,10,13.2,10]],openings:[[2,5,5,5]],notes:['Área de construcción: 140 m². Altura de piso a cielo: 2,60 m.','Paredes de block de 15 cm; columnas según planos estructurales.']});
 const terrace=draft=>plan(`Plano de la terraza techada de 32 m²${draft?' (borrador)':''}`,`Mariana Solís Chaves · Lomas de Ayarco, Curridabat · ${F(draft?-34:-28)}`,{w:8,h:4,rooms:[{name:'Terraza techada',x:0,y:0,w:8,h:4}],doors:[[3.2,0,4.8,0]],
  notes:draft?['Propuesta inicial con cuatro columnas.']:['Seis columnas de tubo galvanizado de 100 × 100 mm.','Cubierta de policarbonato de 8 mm con pendiente de 10 %.','Piso de concreto lujado con caída hacia el jardín.']});
 const p1Materials=[['Material','Cantidad','Unidad','Proveedor','Estado'],['Porcelanato 30x60 blanco','20','m²','Distribuidora de Acabados del Oeste','Entregado'],['Adhesivo para porcelanato','12','saco','Ferretería Los Ángeles de Escazú','Entregado'],['Tubo PVC 1/2" SDR 13,5','14','unidad','Ferretería Los Ángeles de Escazú','Entregado'],['Cable THHN #12','2','rollo','Ferretería Los Ángeles de Escazú','Entregado'],['Grifería monomando negro mate','1','juego','Distribuidora de Acabados del Oeste','Pedido'],['Sobre de cuarzo blanco 3,2 m','1','unidad','Mármoles y Cuarzos del Valle','Pedido']];
 const purchases=[['Fecha','Proveedor','Detalle','Monto (CRC)'],[crDate(anchor,-42),'Ferretería Los Ángeles de Escazú','Materiales de demolición y fontanería',186500],[crDate(anchor,-35),'Distribuidora de Acabados del Oeste','Porcelanato y adhesivo',512400],[crDate(anchor,-28),'Ferretería Los Ángeles de Escazú','Material eléctrico',98750],[crDate(anchor,-12),'Mármoles y Cuarzos del Valle','Adelanto del sobre de cuarzo',420000]];
 const grey=[['Material','Cantidad','Unidad','Usado a la fecha'],['Cemento gris 50 kg','420','saco','262'],['Varilla corrugada #3','780','unidad','610'],['Block 15x20x40','3600','unidad','3600'],['Arena de tajo','38','m³','27'],['Piedra quintilla','30','m³','22']];
 const visits=[['Fecha','Ingeniero','Motivo','Observaciones'],[crDate(anchor,-112),'Ing. Rodrigo Salas Mena','Revisión de armaduras de cimientos','Conforme'],[crDate(anchor,-80),'Ing. Rodrigo Salas Mena','Columnas y vigas de amarre','Ajustar recubrimiento en dos columnas'],[crDate(anchor,-30),'Ing. Rodrigo Salas Mena','Viga corona y entrepiso','Conforme']];
 const tplContract=v=>report(`Plantilla de contrato de obra${v===2?' (versión 2026)':''}`,'Modelo interno: completar los datos del cliente y de la obra',[
  {p:'Entre [empresa], en adelante "el contratista", y [nombre del cliente], en adelante "el cliente", se conviene el presente contrato de obra para [descripción de la obra] en [ubicación].'},
  {h:'Cláusulas'},{p:'Primera: objeto y alcance según la cotización aceptada. Segunda: precio y forma de pago (30 % / 40 % / 30 %). Tercera: plazo y órdenes de cambio por escrito. Cuarta: garantía de mano de obra de doce meses.'+(v===2?' Quinta: entrega con constancia y recibido conforme del cliente. Sexta: comunicación por el portal del cliente.':'')},
  {sign:['Por el contratista','El cliente']},
 ]);
 return {
  work:[
   {key:'p1-plano-a',work:'p1',folder:'cocina',name:'Plano de distribución cocina y baño.pdf',bytes:kitchen('A'),favorite:true},
   {key:'p1-plano-b',work:'p1',folder:'cocina',name:'Plano de distribución cocina y baño (revisión B).pdf',bytes:kitchen('B'),versionOf:'p1-plano-a',note:'Revisión B: la puerta del baño pasa al pasillo.',publish:true},
   {key:'p1-cotizacion',work:'p1',folder:'contrato',name:'Cotización remodelación de cocina y baño.pdf',bytes:quote},
   {key:'p1-contrato',work:'p1',folder:'contrato',name:'Contrato de obra cocina y baño.pdf',bytes:contract,publish:true,favorite:true},
   {key:'p1-permiso',work:'p1',folder:'permisos',name:'Trámite de permiso municipal.pdf',bytes:permit},
   {key:'p1-materiales',work:'p1',folder:'facturas',name:'Lista de materiales cocina y baño.csv',bytes:csv(p1Materials),trashRestore:true},
   {key:'p1-compras',work:'p1',folder:'facturas',name:'Control de compras de materiales.xlsx',bytes:xlsx('Compras',purchases)},
   {key:'p2-terraza',work:'p2',folder:'planos',name:'Plano de la terraza.pdf',bytes:terrace(false)},
   {key:'p2-borrador',work:'p2',folder:'planos',name:'Plano de la terraza borrador.pdf',bytes:terrace(true),trash:true},
   {key:'p5-planta',work:'p5',folder:'estructurales',name:'Planta arquitectónica casa 140 m2.pdf',bytes:house},
   {key:'p5-avance',work:'p5',folder:'avance',name:'Informe de avance de obra.pdf',bytes:progress},
   {key:'p5-materiales',work:'p5',folder:null,name:'Materiales de obra gris.csv',bytes:csv(grey)},
   {key:'p5-visitas',work:'p5',folder:'cfia',name:'Registro de visitas del ingeniero.csv',bytes:csv(visits)},
  ],
  company:[
   {key:'plantilla',folder:'plantillas',name:'Plantilla de contrato de obra.pdf',bytes:tplContract(1),tags:['template']},
   {key:'plantilla-v2',folder:'plantillas',name:'Plantilla de contrato de obra 2026.pdf',bytes:tplContract(2),versionOf:'plantilla',note:'Se agregan la constancia de entrega y el portal del cliente.'},
   {key:'garantia',folder:'contratos',name:'Condiciones de garantía de trabajos.pdf',bytes:report('Condiciones de garantía de trabajos','Aplica a todas las obras entregadas por la empresa',[{p:'La mano de obra tiene garantía de doce meses a partir de la fecha del recibido conforme. Cubre filtraciones, desprendimientos de enchapes y fallas de instalación. No cubre el desgaste normal, el mal uso ni los daños causados por terceros.'},{h:'Cómo solicitarla'},{p:'El cliente reporta el problema por el portal o por correo, con la descripción y la ubicación. La empresa agenda una visita en un máximo de cinco días hábiles.'}]),tags:['manual','garantía']},
   {key:'requisitos',folder:'permisos',name:'Requisitos para permiso de construcción.pdf',bytes:report('Requisitos para permiso de construcción','Lista de verificación interna antes de presentar un trámite municipal',[{table:{cols:[['Requisito',360],['Aplica a',135]],rows:[['Formulario de solicitud firmado por el propietario','Todas las obras'],['Certificación de uso de suelo','Obra nueva y ampliaciones'],['Planos firmados por el profesional responsable','Obra nueva y estructural'],['Presupuesto de la obra','Todas las obras'],['Póliza de riesgos del trabajo vigente','Todas las obras'],['Alineamiento (si colinda con vía pública)','Obra nueva']]}}]),tags:['permit']},
   {key:'ficha',folder:'fichas',name:'Ficha técnica porcelanato 60x60.pdf',bytes:report('Ficha técnica: porcelanato 60 × 60 beige mate','Distribuidora de Acabados del Oeste',[{kv:[['Formato','60 × 60 cm, espesor 9 mm'],['Acabado','Mate, rectificado'],['Absorción de agua','Menor a 0,5 %'],['Uso','Pisos y paredes interiores'],['Rendimiento','1,44 m² por caja (4 piezas)'],['Junta recomendada','2 mm']]},{h:'Instalación'},{p:'Usar adhesivo para porcelanato con llana dentada de 10 mm y doble encolado. Respetar juntas de dilatación cada 25 m² en interiores.'}]),tags:['ficha técnica'],favorite:true,copyTo:'p1'},
   {key:'precios',folder:null,name:'Lista de precios de materiales 2026.csv',bytes:csv([['Código','Material','Unidad','Precio (CRC)'],['CEM-50','Cemento gris 50 kg','saco','7200'],['VAR-38','Varilla corrugada #3','unidad','3400'],['BLK-15','Block 15x20x40','unidad','690'],['POR-6060','Porcelanato 60x60 beige mate','m²','19800'],['PIN-GAL','Pintura acrílica blanca','galón','15900']]),tags:['precios']},
   {key:'polizas',folder:'seguros',name:'Control de pólizas vigentes.csv',bytes:csv([['Póliza','Cobertura','Vence','Responsable'],['Riesgos del trabajo','Personal de planta y de obra',crDate(anchor,140),'Pablo Jiménez Rojas'],['Responsabilidad civil','Daños a terceros en obra',crDate(anchor,85),'Pablo Jiménez Rojas'],['Equipo y herramienta','Robo e incendio',crDate(anchor,40),'Pablo Jiménez Rojas']])},
   {key:'borrador',folder:'borradores',name:'Plantilla de contrato 2025.pdf',bytes:tplContract(1)},
  ],
 };
}
// Comments on the p1 plan (team thread as the owner: the route maps a member working in the company to the owner).
const TEAM_COMMENTS=[
 {key:'t1',versionNo:1,body:'Revisé medidas en sitio: la pared norte mide 3,22 m, el sobre de 3,20 m entra sin problema.'},
 {key:'t2',versionNo:2,body:'Revisión B aprobada internamente. Esteban: coordinar con el fontanero el cambio de la salida del lavamanos.'},
];
const CLIENT_COMMENT={key:'c1',body:'Gracias por el cambio. ¿La puerta del baño queda de 80 cm o de 90 cm?'};
const OWNER_REPLY={key:'o1',versionNo:2,body:'Queda de 80 cm, con marco de madera y la misma altura de las demás puertas de la casa.'};

export async function seed(ctx){
 const {db,apply,anchor,owner,log}=ctx;
 const ws=await must('workspace',db.from('pro_workspaces').select('document').eq('user_id',owner).maybeSingle());
 const docs=documents(anchor,(ws?.document?.quotes||[]).find(q=>q.id===tid('q1')));
 const planned={files_company_folders:COMPANY.length,files_work_folders:WORK.length,files_work_files:docs.work.length+docs.company.filter(c=>c.copyTo).length,files_company_files:docs.company.length,
  files_work_versions:docs.work.filter(f=>f.versionOf).length+1,files_company_versions:docs.company.filter(f=>f.versionOf).length+1,files_comments:TEAM_COMMENTS.length+2,
  files_shared_client:docs.work.filter(f=>f.publish).length,files_client_folders:1,files_tags:docs.company.reduce((n,f)=>n+(f.tags?.length||0),0),files_folder_access:ACCESS.length,files_work_trashed:1,files_company_trash:1};
 if(!apply){Object.assign(ctx.counts,planned);log(S,'dry run: folders, generated documents, versions, comments, tags, access, trash and client delivery');return;}
 const app=appModules("export {companyFileMutationSchema,canonicalCompanyFileInput,companyFileResultSchema} from './src/lib/pro/company-files';export {organizerInputSchema} from './src/lib/pro/round8';export {canonicalWorkFileName,workFileMutationSchema} from './src/lib/pro/work-files';export {fileVersionMutationSchema} from './src/lib/pro/file-versions';export {companyFileVersionMutationSchema} from './src/lib/pro/company-file-versions';export {companyFileTagsInputSchema} from './src/lib/pro/company-file-tags';export {companyTrashInputSchema} from './src/lib/pro/round9';export {folderAccessMutationSchema} from './src/lib/pro/company-folder-access-schemas';export {verifyStoredObject} from './src/lib/pro/storage-verify';");
 const one=(table,f)=>must(table,f(db.from(table).select('*')).maybeSingle());
 const rpc=async(name,args)=>{for(let i=0;;i++){const {data,error}=await db.rpc(name,args);if(!error)return data;if(['40001','PT409'].includes(error.code)&&i<3)continue;throw new Error(`${name}: ${error.message}`);}};
 const receipt=(table,col,id)=>one(table,q=>q.eq(col,owner).eq('action_id',id));
 let writes=0;
 const companyMutate=async input=>{const parsed=app.companyFileMutationSchema.parse(input);return rpc('pro_company_files_mutate',{p_actor:owner,p_input:parsed,p_input_hash:sha(app.canonicalCompanyFileInput(parsed))});};
 // 1. Company folders (parents first); renames realign earlier seed names.
 for(const f of COMPANY){
  const folderId=k('company',f.key),cur=await one('pro_company_folders',q=>q.eq('owner_id',owner).eq('id',folderId));
  if(cur&&cur.name===f.name&&cur.favorite===!!f.favorite)continue;
  await companyMutate({action:'folder_save',actionId:k('company',f.key,'save',cur?.revision??0,f.name),folderId,revision:cur?.revision??0,parentId:f.parent?k('company',f.parent):null,name:f.name,favorite:!!f.favorite});writes++;
 }
 // 2. Job folders.
 for(const f of WORK){
  const folderId=k('work',f.work,f.key),cur=await one('pro_work_file_folders',q=>q.eq('owner_id',owner).eq('id',folderId));
  const org=input=>rpc('pro_work_file_organizer_mutate',{p_actor:owner,p_input:app.organizerInputSchema.parse(input)});
  if(!cur){await org({action:'create_folder',actionId:k('work',f.work,f.key,'create'),workId:tid(f.work),folderId,parentId:f.parent?k('work',f.work,f.parent):null,name:f.name});writes++;}
  else if(cur.name!==f.name){await org({action:'rename_folder',actionId:k('work',f.work,f.key,'rename',f.name),workId:tid(f.work),subjectId:folderId,revision:cur.revision,name:f.name});writes++;}
 }
 const org=input=>rpc('pro_work_file_organizer_mutate',{p_actor:owner,p_input:app.organizerInputSchema.parse(input)});
 // 3. Job files: reserve -> upload (pro-work-files/<owner>/<fileId><ext>, never overwritten) -> verify -> ready.
 const bucketWork=db.storage.from('pro-work-files'),bucketCompany=db.storage.from('pro-company-files');
 const store=async(bucket,path,bytes,mime)=>{const up=await bucket.upload(path,bytes,{contentType:mime,upsert:false,cacheControl:'0'});
  if(up.error&&!['409','400'].includes(String(up.error.statusCode)))throw new Error(`upload ${path}: ${up.error.message}`);
  const v=await app.verifyStoredObject(bucket,path,bytes.length,sha(bytes));if(v!=='ok')throw new Error(`stored object ${path}: ${v}`);};
 const fileId=f=>k('wf',f.key);
 for(const f of docs.work){
  const id=fileId(f),cur=await one('pro_work_files',q=>q.eq('owner_id',owner).eq('id',id));if(cur?.ready)continue;
  const input=app.workFileMutationSchema.parse({action:'upload',workId:tid(f.work),fileId:id,name:f.name,data:f.bytes.toString('base64')});
  const mime=sniff(f.bytes,input.name),name=app.canonicalWorkFileName(input.name,mime),digest=sha(f.bytes);
  const res=await rpc('pro_work_file_reserve',{p_actor:owner,p_input:{fileId:id,workId:input.workId,sourceName:input.name,name,mimeType:mime,rawSha256:digest,sha256:digest,sizeBytes:f.bytes.length}});
  const path=`${owner}/${id}${EXT[mime]}`;if(res.objectPath!==path||res.file.sha256!==digest)throw new Error(`reserve ${f.key}: unexpected reservation`);
  await store(bucketWork,path,f.bytes,mime);await rpc('pro_work_file_ready',{p_actor:owner,p_file:id,p_sha256:digest});writes++;
 }
 // 4. Company library files: upload (reserve + bytes + ready by action id), favourite, tags.
 const cfId=f=>k('cf',f.key);
 for(const f of docs.company){
  const id=cfId(f),cur=await one('pro_company_files',q=>q.eq('owner_id',owner).eq('id',id));if(cur?.ready)continue;
  const actionId=k('cf',f.key,'upload'),input={action:'upload',actionId,fileId:id,folderId:f.folder?k('company',f.folder):null,name:f.name,data:f.bytes.toString('base64')};
  const parsed=app.companyFileMutationSchema.parse(input),mime=sniff(f.bytes,parsed.name),digest=sha(f.bytes);
  const internal={action:'upload',actionId,fileId:id,folderId:parsed.folderId,sourceName:parsed.name,name:app.canonicalWorkFileName(parsed.name,mime),mimeType:mime,rawSha256:digest,sha256:digest,sizeBytes:f.bytes.length};
  const state=await rpc('pro_company_files_mutate',{p_actor:owner,p_input:internal,p_input_hash:sha(app.canonicalCompanyFileInput(parsed))});
  if(!state.result){const path=`${owner}/${id}${EXT[mime]}`;if(state.upload?.objectPath!==path)throw new Error(`company reserve ${f.key}: unexpected path`);
   await rpc('pro_company_action_state',{p_actor:owner,p_action:actionId});await store(bucketCompany,path,f.bytes,mime);await rpc('pro_company_file_ready',{p_actor:owner,p_action:actionId});}
  writes++;
 }
 for(const f of docs.company.filter(f=>f.favorite)){
  const cur=await one('pro_company_files',q=>q.eq('owner_id',owner).eq('id',cfId(f)));if(cur.favorite)continue;
  await companyMutate({action:'file_update',actionId:k('cf',f.key,'favorite'),fileId:cur.id,revision:cur.revision,folderId:cur.folder_id,name:cur.name,favorite:true});writes++;
 }
 for(const f of docs.company.filter(f=>f.tags)){
  const have=(await must('tags',db.from('pro_company_file_tags').select('tag').eq('owner_id',owner).eq('file_id',cfId(f)))).map(r=>r.tag).sort();
  const want=app.companyFileTagsInputSchema.parse({action:'set_tags',actionId:k('cf',f.key,'tags',f.tags.join(',')),fileId:cfId(f),tags:f.tags});
  if(JSON.stringify(have)===JSON.stringify([...want.tags].sort()))continue;
  await rpc('pro_company_file_tags_mutate',{p_actor:owner,p_input:want});writes++;
 }
 // 5. Library versions (the newer upload becomes version 2 of the template).
 for(const f of docs.company.filter(f=>f.versionOf)){
  if(await one('pro_company_file_family_members',q=>q.eq('owner_id',owner).eq('file_id',cfId(f))))continue;
  const fam=await one('pro_company_file_families',q=>q.eq('owner_id',owner).eq('root_id',cfId({key:f.versionOf})));
  await rpc('pro_company_file_versions_mutate',{p_actor:owner,p_input:app.companyFileVersionMutationSchema.parse({action:'add_version',actionId:k('cf',f.key,'version'),fileId:cfId({key:f.versionOf}),newFileId:cfId(f),note:f.note,revision:fam?.revision??0})});writes++;
 }
 // 6. "Usar en trabajo": copy a library data sheet into the job (bytes copied to pro-work-files, then ready).
 for(const f of docs.company.filter(f=>f.copyTo)){
  const targetFileId=k('copy',f.key,f.copyTo),cur=await one('pro_work_files',q=>q.eq('owner_id',owner).eq('id',targetFileId));if(cur?.ready)continue;
  const src=await one('pro_company_files',q=>q.eq('owner_id',owner).eq('id',cfId(f))),actionId=k('copy',f.key,f.copyTo,'action');
  const state=await companyMutate({action:'copy',actionId,fileId:src.id,revision:src.revision,workId:tid(f.copyTo),targetFileId});
  if(!state.result){const path=`${owner}/${targetFileId}${EXT[src.mime_type]}`;if(state.copy?.target?.objectPath!==path)throw new Error('copy: unexpected path');
   await rpc('pro_company_action_state',{p_actor:owner,p_action:actionId});await store(bucketWork,path,f.bytes,src.mime_type);await rpc('pro_company_file_ready',{p_actor:owner,p_action:actionId});}
  writes++;
 }
 // 7. Job file versions (revision B of the p1 plan).
 const ver=input=>rpc('pro_work_file_versions_mutate',{p_actor:owner,p_input:app.fileVersionMutationSchema.parse(input)});
 for(const f of docs.work.filter(f=>f.versionOf)){
  if(await one('pro_work_file_family_members',q=>q.eq('owner_id',owner).eq('file_id',fileId(f))))continue;
  const root=fileId({key:f.versionOf}),fam=await one('pro_work_file_families',q=>q.eq('owner_id',owner).eq('id',root));
  await ver({action:'add_version',actionId:k('wf',f.key,'version'),workId:tid(f.work),fileId:root,newFileId:fileId(f),note:f.note,revision:fam?.revision??0});writes++;
 }
 // 8. Organizer: place each file in its folder, favourites, trash (one restored, one kept in the trash).
 const meta=id=>one('pro_work_file_meta',q=>q.eq('owner_id',owner).eq('file_id',id));
 const copyFile={key:'copy',work:'p1',folder:'facturas'};
 for(const f of [...docs.work.filter(f=>f.folder),{...copyFile,id:k('copy','ficha','p1')}]){
  const id=f.id||fileId(f),target=k('work',f.work,f.folder),m=await meta(id);if(m?.folder_id===target)continue;
  await org({action:'move_file',actionId:k('wf',f.key,'move',target),workId:tid(f.work),subjectId:id,revision:m?.revision??0,targetId:target});writes++;
 }
 for(const f of docs.work.filter(f=>f.favorite)){const m=await meta(fileId(f));if(m?.favorite)continue;
  await org({action:'favorite_file',actionId:k('wf',f.key,'favorite'),workId:tid(f.work),subjectId:fileId(f),revision:m?.revision??0,on:true});writes++;}
 const orgDone=id=>receipt('pro_work_file_organizer_actions','owner_id',id);
 for(const f of docs.work.filter(f=>f.trash||f.trashRestore)){
  const id=fileId(f),t=k('wf',f.key,'trash'),r=k('wf',f.key,'restore');
  if(!await orgDone(t)){const m=await meta(id);await org({action:'trash_file',actionId:t,workId:tid(f.work),subjectId:id,revision:m?.revision??0});writes++;}
  if(f.trashRestore&&!await orgDone(r)){const m=await meta(id);await org({action:'restore_file',actionId:r,workId:tid(f.work),subjectId:id,revision:m.revision});writes++;}
 }
 // 9. Library trash: the 2025 drafts folder stays in the trash (restorable for 30 days).
 const draftFolder=k('company','borradores'),df=await one('pro_company_folders',q=>q.eq('owner_id',owner).eq('id',draftFolder));
 if(df&&!df.archived&&!await receipt('pro_company_trash_actions','owner_id',k('company','borradores','trash'))){
  await rpc('pro_company_trash_mutate',{p_actor:owner,p_input:app.companyTrashInputSchema.parse({action:'trash',actionId:k('company','borradores','trash'),folderId:draftFolder,revision:df.revision})});writes++;}
 // 10. Folder access for team members.
 const team=ctx.team&&Object.keys(ctx.team).length?ctx.team:await loadTeam(ctx);
 for(const [folder,member,level] of ACCESS){
  const m=team[member];if(!m?.memberId)continue;
  const folderId=k('company',folder),cur=await one('pro_company_folder_access',q=>q.eq('owner_id',owner).eq('folder_id',folderId).eq('member_user_id',m.userId));if(cur?.level===level)continue;
  await rpc('pro_company_folder_access_mutate',{p_actor:owner,p_input:app.folderAccessMutationSchema.parse({action:'grant',actionId:k('access',folder,member,level),folderId,memberUserId:m.userId,level})});writes++;
 }
 // 11. Team discussion on the p1 plan (versions 1 and 2).
 const planRoot=fileId({key:'p1-plano-a'}),p1=tid('p1');
 const commentExists=id=>one('pro_work_file_comments',q=>q.eq('owner_id',owner).eq('id',id));
 for(const c of TEAM_COMMENTS){const id=k('comment',c.key);if(await commentExists(id))continue;
  await ver({action:'comment_create',actionId:k('comment',c.key,'create'),workId:p1,fileId:planRoot,commentId:id,thread:'team',versionNo:c.versionNo,body:c.body});writes++;}
 // 12. Delivery to the linked client of p1 (row 26): explicit publish of the plan (rev. B) and the contract, the
 // "Planos" folder shared, then the customer thread (client asks as her own account, owner answers).
 const links=ctx.clientLinks&&Object.keys(ctx.clientLinks).length?ctx.clientLinks:await loadClientLinks(ctx),requestId=links[p1],client=ctx.accounts?.cliente;
 let shared=0;
 if(requestId&&client){
  for(const f of docs.work.filter(f=>f.publish)){
   const cur=await one('pro_work_files',q=>q.eq('owner_id',owner).eq('id',fileId(f)));if(cur.revision===2){shared++;continue;}
   await rpc('pro_work_file_publish',{p_actor:owner,p_input:app.workFileMutationSchema.parse({action:'publish',workId:tid(f.work),fileId:fileId(f),actionId:k('wf',f.key,'publish'),revision:1,recipientId:client.id})});writes++;shared++;
  }
  // The customer sees the direct files of a shared folder: "Planos > Cocina y baño" is shared, its parent is not.
  for(const [key,on] of [['planos',false],['cocina',true]]){
   const folder=await one('pro_work_file_folders',q=>q.eq('owner_id',owner).eq('id',k('work','p1',key)));if(folder.client_visible===on)continue;
   await org({action:'share_folder',actionId:k('work','p1',key,'share',on,folder.revision),workId:p1,subjectId:folder.id,revision:folder.revision,on});writes++;}
  const visible=await rpc('pro_wfv_client_files_visible',{p_owner:owner,p_work:p1});
  const cid=k('comment',CLIENT_COMMENT.key);
  if(visible&&!await commentExists(cid)){await rpc('pro_work_file_client_comments_mutate',{p_actor:client.id,p_input:app.fileVersionMutationSchema.parse({action:'create',actionId:k('comment',CLIENT_COMMENT.key,'create'),requestId,fileId:fileId({key:'p1-plano-b'}),commentId:cid,body:CLIENT_COMMENT.body})});writes++;}
  const oid=k('comment',OWNER_REPLY.key);
  if(await commentExists(cid)&&!await commentExists(oid)){await ver({action:'comment_create',actionId:k('comment',OWNER_REPLY.key,'create'),workId:p1,fileId:planRoot,commentId:oid,thread:'client',versionNo:OWNER_REPLY.versionNo,body:OWNER_REPLY.body});writes++;}
 }else log(S,'no linked client on p1: files are not delivered');
 // Counts (read back).
 const n=async(table,f)=>{const {count,error}=await f(db.from(table).select('*',{count:'exact',head:true}).eq('owner_id',owner));if(error)throw new Error(`${table}: ${error.message}`);return count;};
 const workIds=[...docs.work.map(fileId),k('copy','ficha','p1')],companyIds=docs.company.map(cfId);
 Object.assign(ctx.counts,{
  files_company_folders:await n('pro_company_folders',q=>q.in('id',COMPANY.map(f=>k('company',f.key)))),files_work_folders:await n('pro_work_file_folders',q=>q.in('id',WORK.map(f=>k('work',f.work,f.key)))),
  files_work_files:await n('pro_work_files',q=>q.in('id',workIds).eq('ready',true)),files_company_files:await n('pro_company_files',q=>q.in('id',companyIds).eq('ready',true)),
  files_work_versions:await n('pro_work_file_versions',q=>q.eq('family_id',planRoot)),files_company_versions:await n('pro_company_file_versions',q=>q.eq('root_id',cfId({key:'plantilla'}))),
  files_comments:await n('pro_work_file_comments',q=>q.eq('family_id',planRoot)),files_shared_client:shared,files_client_folders:await n('pro_work_file_folders',q=>q.eq('work_id',p1).eq('client_visible',true)),
  files_tags:await n('pro_company_file_tags',q=>q.in('file_id',companyIds)),files_folder_access:await n('pro_company_folder_access',q=>q.in('folder_id',COMPANY.map(f=>k('company',f.key)))),
  files_work_trashed:await n('pro_work_file_meta',q=>q.in('file_id',workIds).not('trashed_at','is',null)),files_company_trash:await n('pro_company_trash',q=>q.eq('folder_id',draftFolder).is('restored_at',null)),
 });
 log(S,`${writes} writes`);
}
