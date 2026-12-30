// «Mi negocio» is offered without online payments (owner, 2026-12-29): one switch, off, in front of every entry.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const read=file=>fs.readFileSync(file,'utf8');
const files=dir=>fs.readdirSync(dir,{withFileTypes:true}).flatMap(entry=>entry.isDirectory()?files(path.join(dir,entry.name)):/\.tsx?$/.test(entry.name)?[path.join(dir,entry.name)]:[]);

test('one switch: only its helper reads the flag, and it is off unless it is listed',()=>{
 assert.match(read('src/lib/pro/hidden-modules.ts'),/\(process\.env\.NEXT_PUBLIC_PRO_MODULES\?\?''\)\.split\(','\)/);
 assert.match(read('next.config.ts'),/NEXT_PUBLIC_PRO_MODULES: process\.env\.PRO_MODULES \?\? ""/);
 const readers=files('src').filter(file=>/process\.env\.(NEXT_PUBLIC_)?PRO_MODULES/.test(read(file)));
 assert.deepEqual(readers,[path.join('src','lib','pro','hidden-modules.ts')]);
});
test('every entry to a payment link is behind the switch',()=>{
 for(const file of ['invoice-draft','work-payment-plan'])assert.match(read(`src/components/pro/${file}.tsx`),/linksShown=useProModuleShown\('online_payments'\)/,file);
 assert.match(read('src/components/pro/payment-link-panel.tsx'),/<ComingSoonGate feature="payment-link"/);
});
test('the two «not active» answers of the server have their English text',()=>{
 const english=JSON.parse(read('src/lib/pro/api-error-en.json'));
 for(const file of ['src/lib/pro/api-access.ts','src/lib/pro/api-access-module.ts'])for(const [,message] of read(file).matchAll(/error:\s*'([^']*(?:activo en su negocio|Active Mi negocio)[^']*)'/g))assert.ok(english[message],message);
});
