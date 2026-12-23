// Run: node --test scripts/asistente/buscar_opciones.test.mjs
// One search by category: every case goes to the same tool, and its copy never tells two kinds of profile apart.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {CASOS,revisar,REG} from './_buscar-casos.mjs';
const src=new URL('../../src/',import.meta.url).href;
const {ordenarOpciones}=await import(src+'lib/asistente/tools/buscar/buscar_opciones.ts');
const {compareByRating}=await import(src+'lib/search/ranking.ts');

test('buscar_opciones is live, public and never writes; the two old searches are gone',()=>{
 const t=REG.getTool('buscar_opciones');
 assert.equal(t.status,'live');assert.equal(t.auth,'public');assert.equal(t.write,false);
 assert.equal(REG.getTool('buscar_negocios'),null);assert.equal(REG.getTool('buscar_profesionales'),null);
});
for(const caso of CASOS.buscar_opciones)
 test(caso[0],()=>{const {p,fallos}=revisar('buscar_opciones',caso);assert.deepEqual(fallos,[],JSON.stringify(p.input));});
test('best rated first, wherever each one comes from',()=>{
 const o=(title,ratingAvg,reviewCount,puesto)=>({title,href:'/x',ratingAvg,reviewCount,verificationStatus:null,puesto});
 const r=ordenarOpciones([o('sin reseñas',null,0,0),o('4.9',4.9,120,1),o('4.2',4.2,80,0.5),o('4.7',4.7,300,1.5)],compareByRating).map(x=>x.title);
 assert.equal(r.at(-1),'sin reseñas');assert.ok(r.indexOf('4.9')<r.indexOf('4.2'));assert.ok(r.indexOf('4.7')<r.indexOf('4.2'));
});
test('the search never reads the directory from the database outside local development',()=>{
 const s=readFileSync(new URL('../../src/lib/directory/assistant-places.ts',import.meta.url),'utf8');
 assert.match(s,/process\.env\.NODE_ENV==='development'\)\{\s*const r=await createAdminClient/);
 assert.equal(s.match(/createAdminClient\(/g).length,1);
 const t=readFileSync(new URL('../../src/lib/asistente/tools/buscar/buscar_opciones.ts',import.meta.url),'utf8');
 assert.doesNotMatch(t,/loadDirectorySearch/);
});
