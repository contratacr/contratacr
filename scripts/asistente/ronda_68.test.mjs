// node --test scripts/asistente/ronda_68.test.mjs
// Round 68: the model reads the lines of a sum and the code adds them up. The readings are invented: what is tested is what the code accepts and works out.
import test from 'node:test';
import assert from 'node:assert/strict';
import {PLATA} from './_plata.mjs';
Object.assign(process.env,{NEXT_PUBLIC_DIR_ENABLED:'true',DIR_ENABLED:'true',PRO_ENABLED:'true',ASISTENTE_COTIZACIONES:'on',ASISTENTE_FLUJOS:''});
const {rutaLocal}=await import('./_ruta-local.mjs');
let lectura=null,preguntas=0;
const ruta=await rutaLocal({guiada:true,ia:async(_,i)=>{if(!/Diga qué es cada número/.test(i.messages[0].content))throw Error('otra');preguntas++;return {response:JSON.stringify(lectura)};}});
const log=console.log;console.log=(...a)=>/^\[(?:asistente|ai-assistant)\]/.test(String(a[0]))?undefined:log(...a);
const {charla}=await import('./_varios-turnos.mjs');
const L=x=>({clase:'suma',pide:'total',...x});
const D=['son 12 metros a 8500 el metro','la mano de obra son 60 mil','les prometí 10 % menos y le sumo el IVA','cuánto queda'];
const R=[{que:'metros',veces:[12],precio:8500},{que:'mano de obra',veces:[1],precio:60000}];

