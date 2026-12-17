// Run: node --test scripts/asistente/buscar_negocios.test.mjs
// Frases reales en español de Costa Rica → herramienta, categoría del catálogo y lugar (planBusqueda, sin red ni modelo).
import test from 'node:test';
import assert from 'node:assert/strict';
import {CASOS,revisar,REG} from './_buscar-casos.mjs';

test('buscar_negocios está activa, es pública y no escribe',()=>{
 const t=REG.getTool('buscar_negocios');
 assert.equal(t.status,'live');assert.equal(t.auth,'public');assert.equal(t.write,false);
});
for(const caso of CASOS.buscar_negocios){
 test(`«${caso[0]}»`,()=>{const {p,fallos}=revisar('buscar_negocios',caso);assert.deepEqual(fallos,[],JSON.stringify(p.input));});
}
import {E} from './_buscar-casos.mjs';
test('Nicoya sin resultados: amplía solo a Guanacaste, nunca a todo el país (no salen súper de Cartago)',()=>{
 const nicoya=E.lugarDe('Nicoya');
 assert.deepEqual(E.niveles(nicoya,{pais:false}).map(l=>l?.etiqueta??null),['Nicoya','Guanacaste']);
 const vacio={text:'No encontré supermercados en Nicoya ni en Guanacaste.',href:'/publicar-solicitud',ctaLabel:'Publique una solicitud'};
 const r=E.respuesta({encontrados:[],que:'supermercados',pedido:nicoya,usado:E.niveles(nicoya,{pais:false})[1],href:'/supermercados',ctaLabel:'Ver supermercados',vacio});
 assert.equal(r.ctaLabel,'Publique una solicitud');
 const lejos=E.respuesta({encontrados:[{title:'X',href:'/negocios/x'}],que:'supermercados',pedido:nicoya,usado:null,href:'/supermercados',ctaLabel:'Ver'});
 assert.doesNotMatch(lejos.text,/cercan/);assert.match(lejos.text,/otras zonas del país/);
});
