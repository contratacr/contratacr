// Run: node --test tests/ci/pro-business-tab.test.mjs
// Which Mi panel addresses belong to «Mi negocio» (src/lib/pro/business-tab.ts), and the normal panel each one becomes.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {isBusinessTab,panelWithoutBusiness} from '../../src/lib/pro/business-tab.ts';
const at=(path,query='')=>panelWithoutBusiness(path,new URLSearchParams(query));
const panel=readFileSync(new URL('../../src/app/[locale]/dashboard/profesional/mi-panel.tsx',import.meta.url),'utf8');
const all=[.../const ALL_TABS = new Set<Tab>\(\[([\s\S]*?)\]\)/.exec(panel)[1].matchAll(/"([a-z_]+)"/g)].map(m=>m[1]);

test('every business section of Mi panel is covered and no other section is',()=>{
 assert.ok(all.length>30);
 for(const tab of all)assert.equal(isBusinessTab(tab),tab==='pro'||tab.startsWith('pro_'),tab);
 assert.equal(isBusinessTab('pro_quotes'),false,'old address of the free quotes');
 for(const tab of ['',null,undefined,'profile','promociones'])assert.equal(isBusinessTab(tab),false);
});
test('the normal panel keeps the language and drops what the section carried',()=>{
 assert.equal(at('/dashboard/profesional','tab=pro_tools&grupo=sales'),'/dashboard/profesional');
 assert.equal(at('/en/dashboard/profesional/','tab=pro_clients&nueva=1'),'/en/dashboard/profesional');
});
test('any other address stays as it is',()=>{
 for(const [path,query] of [['/dashboard/profesional',''],['/dashboard/profesional','tab=quotes'],['/dashboard/profesional','tab=pro_quotes'],['/dashboard/pro','tab=pro_tools'],['/dashboard/profesional/otra','tab=pro_tools'],['/admin','tab=pro_tools']])assert.equal(at(path,query),null,path+'?'+query);
});
test('the middleware asks after sending signed-out visitors to sign in',()=>{
 const code=readFileSync(new URL('../../src/middleware.ts',import.meta.url),'utf8'),here=code.indexOf('panelWithoutBusiness(pathname');
 assert.ok(here>code.indexOf('if (!hasAuthCookie)')&&here<code.indexOf('await pageSessionIsValid('));
});
