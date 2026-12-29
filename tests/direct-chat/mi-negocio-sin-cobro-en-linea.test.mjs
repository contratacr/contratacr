// «Mi negocio» is offered without online payments (owner, 2026-12-29): one switch, off, in front of every entry.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const read=file=>fs.readFileSync(file,'utf8');
const files=dir=>fs.readdirSync(dir,{withFileTypes:true}).flatMap(entry=>entry.isDirectory()?files(path.join(dir,entry.name)):/\.tsx?$/.test(entry.name)?[path.join(dir,entry.name)]:[]);

test('one switch: only its helper reads the flag, and it is off unless it says "true"',()=>{
 assert.match(read('src/lib/pro/online-payments-switch.ts'),/NEXT_PUBLIC_PRO_ONLINE_PAYMENTS_ENABLED\s*===\s*['"]true['"]/);
 assert.match(read('next.config.ts'),/PRO_ONLINE_PAYMENTS_ENABLED === "true" \? "true" : "false"/);
 const readers=files('src').filter(file=>/process\.env\.(NEXT_PUBLIC_)?PRO_ONLINE_PAYMENTS_ENABLED/.test(read(file)));
 assert.deepEqual(readers,[path.join('src','lib','pro','online-payments-switch.ts')]);
});
test('every entry to a payment link is behind the switch',()=>{
 for(const file of ['invoice-draft','work-payment-plan','payment-link-panel'])assert.match(read(`src/components/pro/${file}.tsx`),/PRO_ONLINE_PAYMENTS_VISIBLE/,file);
});
