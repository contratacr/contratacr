// Simula el historial del navegador (go() asíncrono, como el real) para probar src/lib/cerrar-con-atras.ts: «atrás» sube UN
// paso, cerrar recoge todas las entradas, y ni «Editar» desde la revisión ni una recarga dejan entradas sin dueño.
import fs from 'node:fs';import ts from 'typescript';import assert from 'node:assert/strict';
const js=(f)=>ts.transpileModule(fs.readFileSync(new URL('../src/lib/'+f,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText;
const espera=(ms=5)=>new Promise(r=>setTimeout(r,ms));
/** Un documento nuevo sobre una pila de entradas (la misma pila: una recarga). */
function documento(stack,index){
 const oyentes=[];const nav={stack,index};const alNavegar=[];const vistos=[];
 const location={get href(){return 'https://x'+stack[nav.index].url;},get pathname(){return new URL(this.href).pathname;}};
 const window={location,sessionStorage:{},setTimeout,clearTimeout,addEventListener:(t,f)=>{if(t==='popstate')oyentes.push(f);},navigation:{addEventListener:(t,f)=>{if(t==='navigate')alNavegar.push(f);}}};
 const escribir=(tipo,s,u)=>{const url=u==null?stack[nav.index].url:new URL(u,location.href).href.slice(9);const m=mod.marcarEntrada(tipo,s,url===stack[nav.index].url,url);
  if(tipo==='push'){stack.length=nav.index+1;stack.push({state:m,url});nav.index++;}else stack[nav.index]={state:m,url};};
 window.history={get state(){return stack[nav.index].state;},pushState:(s,_,u)=>escribir('push',s,u),replaceState:(s,_,u)=>escribir('replace',s,u),
  go(n){setTimeout(()=>{const a=nav.index+n;if(a<0||a>=stack.length||n===0)return;nav.index=a;let alto=false;const e={state:stack[a].state,cancelBubble:false,stopImmediatePropagation(){alto=true;this.cancelBubble=true;}};for(const f of oyentes){f(e);if(alto)break;}},1);}};
 const cargar=(f,req)=>{const m={exports:{}};new Function('exports','module','require','window','sessionStorage','performance',js(f))(m.exports,m,req,window,{getItem:()=>null,setItem(){},removeItem(){}},{getEntriesByType:()=>[]});return m.exports;};
 const primero=cargar('popstate-first.ts');const mod=cargar('cerrar-con-atras.ts',()=>primero);
 // Lo que oye quien se registra después (el router de Next): los saltos propios de la capa no le llegan.
 oyentes.push(()=>vistos.push(stack[nav.index].url));
 return {...mod,history:window.history,nav,vistos,navegar:e=>alNavegar.forEach(f=>f(e)),ir:async n=>{window.history.go(n);await espera(12);}};
}
const pila=()=>[{state:{__NA:true},url:'/prev'},{state:{__NA:true,ccrPasoInterno:'t'},url:'/lista'}];
/** Un formulario como los de la app: su paso y su camino. */
function form(d,camino,pagina=false){const f={camino,cerrado:false};f.capa=d.abrirCapa({camino,pagina,alVolver:p=>{if(p===null){f.cerrado=true;f.capa.cerrar();}else{f.camino=f.camino.slice(0,f.camino.indexOf(p)+1);f.capa.poner(f.camino);}}});
 f.a=async c=>{f.camino=c;f.capa.poner(c);await espera(12);};return f;}
let s=pila(),d=documento(s,1),f=form(d,[0]);await espera();
assert.equal(s.length,3);assert.equal(s[2].state.ccrPasoInterno,undefined);assert.equal(s[2].state.__NA,true);
await f.a([0,1]);await f.a([0,1,2]);assert.equal(d.nav.index,4);
// la flecha del formulario y el atrás del navegador: una entrada cada uno
await f.a([0,1]);assert.equal(d.nav.index,3);await d.ir(-1);assert.deepEqual(f.camino,[0]);
// desde el primer paso se cierra; adelante no lo reabre
await d.ir(-1);assert.equal(f.cerrado,true);assert.equal(d.nav.index,1);await d.ir(1);assert.equal(d.nav.index,1);
// cerrar desde el paso 4: un salto, y el siguiente atrás sale
f=form(d,[0,1,2,3]);await espera();assert.equal(d.nav.index,5);f.capa.cerrar();let hecho=false;d.trasHistorial(()=>{hecho=true;});assert.equal(hecho,false);await espera(12);assert.equal(hecho,true);assert.equal(d.nav.index,1);
// «Editar» desde la revisión: atrás vuelve a ella y adelante no regresa al paso editado
f=form(d,[0,1,2,3]);await espera();await f.a([0,1,2,3,1]);await d.ir(-1);assert.deepEqual(f.camino,[0,1,2,3]);const enRevision=d.nav.index;await d.ir(1);assert.equal(d.nav.index,enRevision);f.capa.cerrar();await espera(12);
// abrir otra página mientras se recogen las entradas: queda abierta, encima de la lista
f=form(d,[0,1,2]);await espera();f.capa.cerrar();await Promise.resolve();await Promise.resolve();d.history.pushState({__NA:true},'','/otra');await espera(20);
assert.equal(s[d.nav.index].url,'/otra');assert.equal(s[d.nav.index-1].url,'/lista');
// una ventana encima de otra: atrás cierra solo la de arriba
s=pila();d=documento(s,1);f=form(d,[0,1]);await espera();const foto=form(d,[0]);await espera();await d.ir(-1);assert.equal(foto.cerrado,true);assert.equal(f.cerrado,false);assert.deepEqual(f.camino,[0,1]);
const foto2=form(d,[0]);await espera();foto2.capa.cerrar();await espera(12);assert.equal(d.nav.index,3);assert.equal(f.cerrado,false);
// Next reescribe la entrada con solo lo suyo: conserva su profundidad
d.history.replaceState({__NA:true},'');assert.equal(d.history.state.ccrCapa,2);
// recargar con el formulario abierto: el documento nuevo suelta las entradas
d=documento(s,3);await espera(12);assert.equal(d.nav.index,1);
// el formulario es la página: el primer paso no agrega entrada y atrás desde él sale
s=pila();d=documento(s,1);f=form(d,[0],true);await espera();assert.equal(s.length,2);await f.a([0,1]);await d.ir(-1);assert.deepEqual(f.camino,[0]);assert.equal(f.cerrado,false);await d.ir(-1);assert.equal(s[d.nav.index].url,'/prev');
// ...y a ese formulario no se le avisa que cierre: su «cerrar» es salir de la página, y serían dos pasos atrás
assert.equal(f.cerrado,false);
// una ventana sí se entera cuando la página se va con ella abierta (un salto a una pantalla más vieja)
s=pila();d=documento(s,1);f=form(d,[0]);await espera();await d.ir(-2);assert.equal(s[d.nav.index].url,'/prev');assert.equal(f.cerrado,true);
// `sigueDireccion` (toda ventana de ui/modal): cerrar reescribiendo la dirección la deja en la entrada de la página, sin que
// Next oiga el salto (volvería a la dirección vieja y reabriría una ventana que se abre por `?tab=`)
s=pila();d=documento(s,1);let cerrada=false;let capa=d.abrirCapa({camino:[0],sigueDireccion:true,alVolver:()=>{cerrada=true;capa.cerrar();}});await espera();assert.equal(d.nav.index,2);
d.history.replaceState({__NA:true},'','/lista?tab=home');await espera();capa.cerrar();await espera(12);
assert.equal(d.nav.index,1);assert.equal(s[1].url,'/lista?tab=home');assert.equal(s[1].state.ccrCapa,undefined);assert.deepEqual(d.vistos,[]);assert.equal(cerrada,false);
// lo mismo con «atrás»: la ventana se cierra y la dirección nueva queda
capa=d.abrirCapa({camino:[0],sigueDireccion:true,alVolver:()=>{cerrada=true;capa.cerrar();}});await espera();d.history.replaceState({__NA:true},'','/lista?tab=otra');await espera();await d.ir(-1);
assert.equal(cerrada,true);assert.equal(d.nav.index,1);assert.equal(s[1].url,'/lista?tab=otra');
// un documento nuevo viene en camino (location.assign al cerrar la ventana): no se da el paso atrás que lo cancelaría
s=pila();d=documento(s,1);f=form(d,[0]);await espera();d.navegar({navigationType:'push',destination:{sameDocument:false,url:'https://x/otra'}});f.capa.cerrar();await espera(12);assert.equal(d.nav.index,2);
// una navegación dentro del documento (el router) o un teléfono/correo no detienen nada
s=pila();d=documento(s,1);f=form(d,[0]);await espera();d.navegar({navigationType:'push',destination:{sameDocument:true,url:'https://x/otra'}});d.navegar({navigationType:'push',destination:{sameDocument:false,url:'tel:+50688887777'}});f.capa.cerrar();await espera(12);assert.equal(d.nav.index,1);
// el guardián de cambios sin guardar espera a que la ventana cierre para poner su centinela: con la entrada de la página
// ya en pantalla, una sola vez, y no si dejó de esperar
s=pila();d=documento(s,1);f=form(d,[0]);await espera();let avisos=0,donde=-1;d.cuandoNoHayaCapas(()=>{avisos++;donde=d.nav.index;});const dejar=d.cuandoNoHayaCapas(()=>{avisos+=10;});dejar();
const encima=form(d,[0]);await espera();encima.capa.cerrar();await espera(12);assert.equal(avisos,0);
f.capa.cerrar();assert.equal(avisos,0);await espera(12);assert.equal(avisos,1);assert.equal(donde,1);
f=form(d,[0]);await espera();f.capa.cerrar();await espera(12);assert.equal(avisos,1);
console.log('verify-solicitud-pasos-historial: ok');
process.exit(0);
