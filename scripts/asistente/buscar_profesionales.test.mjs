// Run: node --test scripts/asistente/buscar_profesionales.test.mjs
// Frases reales en español de Costa Rica → herramienta, categoría del catálogo y lugar (planBusqueda, sin red ni modelo).
import test from 'node:test';
import assert from 'node:assert/strict';
import {CASOS,revisar,REG} from './_buscar-casos.mjs';

test('buscar_profesionales está activa, es pública y no escribe',()=>{
 const t=REG.getTool('buscar_profesionales');
 assert.equal(t.status,'live');assert.equal(t.auth,'public');assert.equal(t.write,false);
});
for(const caso of CASOS.buscar_profesionales){
 test(`«${caso[0]}»`,()=>{const {p,fallos}=revisar('buscar_profesionales',caso);assert.deepEqual(fallos,[],JSON.stringify(p.input));});
}
