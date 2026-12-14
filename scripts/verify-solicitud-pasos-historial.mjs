// Simula el historial del navegador para probar que «atrás» sube UN paso de «Publicar solicitud», conserva lo escrito
// (el estado no vive en el historial) y que al cerrar no quedan entradas de pasos que hagan saltar dos pantallas.
import fs from 'node:fs';import ts from 'typescript';import assert from 'node:assert/strict';
const src=fs.readFileSync(new URL('../src/lib/pasos-historial.ts',import.meta.url),'utf8');
const js=ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText;
const mod={exports:{}};new Function('exports','module',js)(mod.exports,mod);
const {crearControlDePasos}=mod.exports;
let stack,index;
const hist={get state(){return stack[index].state;},
 pushState(s,_,u){stack.length=index+1;stack.push({state:s,url:u});index++;},
 replaceState(s,_,u){stack[index]={state:s,url:u??stack[index].url};},
 go(n){index=Math.max(0,Math.min(stack.length-1,index+n));}};
const url=()=>stack[index].url;
function abrir(){ // pantalla anterior + panel con estado de Next
 stack=[{state:{__NA:true,t:'prev'},url:'/prev'},{state:{__NA:true,t:'panel'},url:'/panel?tab=sent_projects'}];index=1;
 return crearControlDePasos(hist,'A',0,url);
}
// la entrada del panel conserva lo de Next y se etiqueta
let c=abrir();assert.equal(stack[1].state.__NA,true);assert.equal(stack.length,2);
// 0 -> 1 -> 2: dos entradas, misma dirección
c.ir(1);c.ir(2);assert.equal(stack.length,4);assert.equal(url(),'/panel?tab=sent_projects');assert.equal(c.indice,2);
// atrás desde el paso 2 -> paso 1 (por historial), sigue en el panel
assert.equal(c.atras(1),'historial');assert.equal(c.alRecorrerHistorial(),1);assert.equal(index,2);assert.equal(url(),'/panel?tab=sent_projects');
// gesto del sistema (otro atrás) -> paso 0; otro más -> sale a la pantalla anterior
hist.go(-1);assert.equal(c.alRecorrerHistorial(),0);hist.go(-1);assert.equal(c.alRecorrerHistorial(),null);assert.equal(url(),'/prev');
// adelante del navegador repone el paso
hist.go(1);assert.equal(c.alRecorrerHistorial(),0);hist.go(1);assert.equal(c.alRecorrerHistorial(),1);
// «Editar» desde el resumen salta a un paso anterior: se abre como entrada; atrás vuelve al resumen
c=abrir();c.ir(1);c.ir(2);c.ir(3);c.ir(1);assert.equal(c.atras(0),'abierto');
c=abrir();c.ir(1);c.ir(2);c.ir(3);c.ir(1);hist.go(-1);assert.equal(c.alRecorrerHistorial(),3);
// cerrar: se recogen las entradas y el siguiente atrás va a la pantalla anterior, no a un paso
c=abrir();c.ir(1);c.ir(2);assert.equal(c.colapsar(),2);assert.equal(url(),'/panel?tab=sent_projects');hist.go(-1);assert.equal(url(),'/prev');
// sin pasos abiertos no hay nada que recoger
c=abrir();assert.equal(c.colapsar(),0);assert.equal(index,1);
// borrador restaurado en la revisión: la entrada lo recuerda y atrás sale (no hay paso anterior en el historial) sin duplicar entradas
c=abrir();c.reemplazar(99);assert.equal(stack.length,2);assert.equal(c.atras(98),'abierto');assert.equal(stack.length,3);
// marcas de otros guardianes no se copian; entradas de otro formulario se ignoran
stack=[{state:{ccrUnsavedGuard:true,__NA:true},url:'/x'}];index=0;c=crearControlDePasos(hist,'B',0,url);c.ir(1);assert.equal(stack[1].state.ccrUnsavedGuard,undefined);assert.equal(stack[1].state.__NA,true);
const otro=crearControlDePasos(hist,'C',0,url);hist.go(-1);assert.equal(c.alRecorrerHistorial(),0);assert.equal(otro.alRecorrerHistorial(),null);
console.log('verify-solicitud-pasos-historial: ok');
