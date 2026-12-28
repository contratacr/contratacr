// «Mi negocio» is offered without electronic invoicing (owner, 2026-12-27): one switch, off, and nothing a person reads
// names it. What the business prepares is a «cobro» and what it gives is a «recibo de pago».
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import ts from 'typescript';

const read=file=>fs.readFileSync(file,'utf8');
const files=dir=>fs.readdirSync(dir,{withFileTypes:true}).flatMap(entry=>entry.isDirectory()?files(path.join(dir,entry.name)):/\.tsx?$/.test(entry.name)?[path.join(dir,entry.name)]:[]);
/** Screens and code of e-invoicing itself: they open only by address and only for the internal test accounts. */
const OWN=/einvoice|hacienda|integrations\/|company-integrations|transactional-email/;
/** Files that name it only behind the switch, and what they may say. */
const BEHIND_SWITCH=/(pro-menu|help-content|work-activity|company-hub|invoice-draft|invoice-detail-editor)\.tsx?$/;
/** «factura» stays where it is somebody else's document: the one a supplier hands over. And in «No es una factura». */
const SUPPLIER=/(payables|payables-cashflow|expense|supplier|purchase|work-costs|vendor)/;

function literals(file){
 const out=[],source=ts.createSourceFile(file,read(file),ts.ScriptTarget.Latest,true,file.endsWith('x')?ts.ScriptKind.TSX:ts.ScriptKind.TS);
 (function walk(node){
  if(ts.isImportDeclaration(node))return;
  if(ts.isStringLiteralLike(node)||ts.isJsxText(node)||ts.isTemplateHead(node)||ts.isTemplateMiddle(node)||ts.isTemplateTail(node))out.push(node.text);
  ts.forEachChild(node,walk);
 })(source);
 return out;
}
const ours=[...files('src/components/pro'),...files('src/lib/pro')].filter(file=>!OWN.test(file));

test('one switch: only its helper reads the flag, and it is off unless it says "true"',()=>{
 assert.match(read('src/lib/pro/einvoice-switch.ts'),/NEXT_PUBLIC_PRO_EINVOICE_ENABLED==='true'/);
 assert.match(read('next.config.ts'),/PRO_EINVOICE_ENABLED === "true" \? "true" : "false"/);
 const readers=files('src').filter(file=>/process\.env\.(NEXT_PUBLIC_)?PRO_EINVOICE_ENABLED/.test(read(file)));
 assert.deepEqual(readers,[path.join('src','lib','pro','einvoice-switch.ts')]);
});
test('nothing outside the switch names electronic invoicing or Hacienda',()=>{
 const found=ours.filter(file=>!BEHIND_SWITCH.test(file)).flatMap(file=>literals(file).filter(text=>/factura(ci[oó]n)? electr[oó]nica|comprobante electr[oó]nico|electronic invoic|e-invoic/i.test(text)).map(text=>file+': '+text));
 assert.deepEqual(found,[]);
 for(const file of ours.filter(file=>BEHIND_SWITCH.test(file)&&!/invoice-detail-editor|work-activity/.test(file)))assert.match(read(file),/PRO_EINVOICE_VISIBLE/,file);
});
test('the document of the business is a "cobro", never a "factura"',()=>{
 const found=ours.filter(file=>!SUPPLIER.test(file)&&!BEHIND_SWITCH.test(file)).flatMap(file=>literals(file)
  .filter(text=>/\bfactur(a|as|ar|ado|able|ables|aci[oó]n)\b/i.test(text)&&/\s|^[A-ZÁÉÍÓÚ]/.test(text.trim())&&!/no (es|son) (una |)facturas?( ni|\.)/i.test(text)).map(text=>file+': '+text.trim().slice(0,120)));
 assert.deepEqual(found,[]);
 const counted=ours.filter(file=>!SUPPLIER.test(file)&&/\['factura','facturas'\]/.test(read(file)));
 assert.deepEqual(counted,[]);
});
test('a receipt and a printed "cobro" say once, calmly, that they are not a tax document',()=>{
 for(const file of ['src/lib/pro/payment-receipt-print.tsx','src/lib/pro/invoice-print.tsx']){
  const text=read(file);assert.equal(text.split('No es una factura ni un comprobante fiscal').length,2,file);assert.doesNotMatch(text,/SIN VALIDEZ FISCAL|BORRADOR PROVISIONAL|RECIBO INTERNO/,file);
 }
});
