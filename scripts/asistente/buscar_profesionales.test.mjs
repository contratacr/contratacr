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
import {E} from './_buscar-casos.mjs';
test('lugar y servicio sueltos (lo que extrae el modelo) se entienden igual',()=>{
 const id=t=>{const l=E.lugarDe(t);return l?(l.cantonId??l.provinciaId):null;};
 assert.equal(id('Liberia'),'gu-li');assert.equal(id('San Carlos'),'al-sc');assert.equal(id('Ciudad Quesada'),'al-sc');
 assert.equal(id('Pérez Zeledón'),'sj-pm');assert.equal(id('perez zeledon'),'sj-pm');assert.equal(id('PZ'),'sj-pm');
 assert.equal(id('Nicoya'),'gu-ni');assert.equal(id('Herdia'),'he');assert.equal(id('Barva de Heredia'),'he-ba');
 assert.equal(E.categoriaDe('arreglar los aires')?.id,'aire_acondicionado');
 assert.equal(E.categoriaDe('mecánico de carros')?.id,'mecanica');
 assert.equal(E.categoriaDe('fontanero')?.id,'plomeria');
 assert.equal(E.planBusqueda('librería en Liberia').lugar?.cantonId,'gu-li');
});

test('un mensaje sin sentido no repite la búsqueda anterior; una zona o un servicio nuevos sí la siguen',()=>{
 const antes='Busco un plomero en Limón';
 assert.equal(E.planConAnterior('asdkjh qwe',antes).aporta,false);
 const zona=E.planConAnterior('en Heredia','Busco un electricista');
 assert.equal(zona.aporta,true);assert.equal(zona.plan.input.lugar,'Heredia');
 assert.equal(E.planConAnterior('para hoy',antes).aporta,true);
});
