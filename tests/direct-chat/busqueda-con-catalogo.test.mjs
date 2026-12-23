import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const lee=f=>readFileSync(new URL(`../../${f}`,import.meta.url),'utf8');
// A search answered before the service catalogue was loaded had fewer people and was kept for everybody (2026-12-23).
test('every search loads the services before it reads its text or the professionals',()=>{
 const q=lee('src/lib/search/query-core.ts').split('export async function resolveSearchResults(')[1];
 assert.ok(q.indexOf('catalogoAntesDeBuscar()')>0&&q.indexOf('catalogoAntesDeBuscar()')<q.indexOf('withServiceFromText('));
 const p=lee('src/lib/queries/professionals.ts').split('async function searchProfessionalsOrThrow(')[1];
 assert.ok(p.indexOf('catalogoAntesDeBuscar()')>0&&p.indexOf('catalogoAntesDeBuscar()')<p.indexOf('professionalRevision()'));
});
