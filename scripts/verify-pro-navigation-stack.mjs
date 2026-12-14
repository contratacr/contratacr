// Simulates the browser history to prove «←» goes exactly one level up (section -> group -> hub -> Mi panel).
import fs from 'node:fs';import ts from 'typescript';import assert from 'node:assert/strict';import {createRequire} from 'node:module';
const src=fs.readFileSync(new URL('../src/lib/pro/navigation.ts',import.meta.url),'utf8');
const js=ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText;
const origin='http://t.local';let stack,index;
const listeners={};
const win={
 get history(){return history;},
 get location(){const u=new URL(stack[index].url,origin);return {pathname:u.pathname,search:u.search,href:u.href,origin};},
 addEventListener(n,f){(listeners[n]??=[]).push(f);},removeEventListener(){},
 dispatchEvent(e){for(const f of listeners[e.type]??[])f(e);return !e.defaultPrevented;},
};
const history={get state(){return stack[index].state;},get length(){return stack.length;},
 pushState(s,_,u){stack.length=index+1;stack.push({state:s,url:u});index++;},
 replaceState(s,_,u){stack[index]={state:s,url:u??stack[index].url};},
 go(n){index=Math.max(0,Math.min(stack.length-1,index+n));},back(){this.go(-1);}};
globalThis.window=win;globalThis.CustomEvent=class{constructor(t,o){this.type=t;this.detail=o?.detail;this.defaultPrevented=false;}preventDefault(){this.defaultPrevented=true;}};
globalThis.Event=class{constructor(t){this.type=t;}};
const mod={exports:{}};
new Function('exports','require','module',js)(mod.exports,id=>id.includes('popstate-first')?{onPopstateFirst(){}}:{},mod);
const nav=mod.exports;
function start(url,state=null){stack=[{state,url}];index=0;nav.setProNavigationAccount('u1');}
const P='/dashboard/pro';
const here=()=>win.location.pathname+win.location.search;
// hub -> group -> section -> back x2 -> panel
start(P+'?tab=home');
nav.navigatePro('pro_tools');assert.equal(here(),P+'?tab=pro_tools');
nav.navigatePro('pro_tools',{grupo:'negocio'});
nav.navigatePro('pro_inventory');assert.equal(stack.length,4);
nav.proUp('negocio');assert.equal(here(),P+'?tab=pro_tools&grupo=negocio');
// reopen the same section and go back again: still one level
nav.navigatePro('pro_inventory');nav.proUp('negocio');assert.equal(here(),P+'?tab=pro_tools&grupo=negocio');
nav.proUp(null);assert.equal(here(),P+'?tab=pro_tools');
assert.ok(nav.backPro());assert.equal(here(),P+'?tab=home');
// sub-views inside a section (empresa=...) do not add levels to the way up
start(P+'?tab=home');nav.navigatePro('pro_tools');nav.navigatePro('pro_tools',{grupo:'negocio'});nav.navigatePro('pro_company');
nav.navigatePro('pro_company',{empresa:'marca'});nav.navigatePro('pro_company',{empresa:'correo'});
nav.proUp('negocio');assert.equal(here(),P+'?tab=pro_tools&grupo=negocio');
// unsaved-changes sentinel on top: still one level
start(P+'?tab=home');nav.navigatePro('pro_tools',{grupo:'negocio'});nav.navigatePro('pro_company');
history.pushState({...history.state,ccrUnsavedGuard:true},'',window.location.href);
nav.proUp('negocio');assert.equal(here(),P+'?tab=pro_tools&grupo=negocio');
// deep link: shows the group in place, no extra entry
start(P+'?tab=pro_inventory');nav.proUp('negocio');assert.equal(here(),P+'?tab=pro_tools&grupo=negocio');assert.equal(stack.length,1);
console.log('pro navigation stack: ok');
