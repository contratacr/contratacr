// Round 131 with the real model: the same 40 conversations with the code of three commits, one after the other, and the material for a reader who does not know
// which is which. At most 12 000 neurons in all and 4 000 for each one, cut by itself; it keeps what was spent, so running it again never starts the count over.
//   node scripts/asistente/medir-ronda131.mjs                    from 6:00 p. m. of Costa Rica, when the free allowance of the day starts
//   node scripts/asistente/medir-ronda131.mjs --prueba http://127.0.0.1:<port>     dry, against a model made up on this computer
import {spawnSync} from 'node:child_process';
import {existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {randomInt} from 'node:crypto';
import {fileURLToPath} from 'node:url';
const aqui=fileURLToPath(new URL('.',import.meta.url)),args=process.argv.slice(2),op=n=>{const i=args.indexOf('--'+n);return i<0?null:args[i+1]??'';},prueba=op('prueba');
if(prueba!==null&&!/^http:\/\/127\.0\.0\.1:\d+$/.test(prueba))throw Error('--prueba solo acepta un modelo en 127.0.0.1');
const TOTAL=12000,CADA=4000,DONDE=op('salida')||(prueba?'':'/Users/contratacr/contratacr-archivo/asistente-medicion/r131');if(!DONDE)throw Error('con --prueba, diga --salida <carpeta>');
const hora=Number(new Intl.DateTimeFormat('en-US',{timeZone:'America/Costa_Rica',hour:'numeric',hourCycle:'h23'}).format(new Date()));
if(!prueba&&hora<18){console.error('Todavía no: el cupo del día empieza a las 6:00 p. m.');process.exit(1);}
const git=x=>{const r=spawnSync('git',['rev-parse','--verify',`${x}^{commit}`],{cwd:aqui,encoding:'utf8'});if(r.status)throw Error(`no está el commit ${x}`);return r.stdout.trim();};
const VERSIONES=[['antes129','3f16af94'],['ronda130','64874603'],['ronda131',op('nueva')||'HEAD']].map(([n,x])=>[n,git(x)]),TANDA='charlas/ronda131-2026-12-30.json',tanda=JSON.parse(readFileSync(aqui+TANDA,'utf8'));
mkdirSync(DONDE,{recursive:true});const cuenta=`${DONDE}/gasto.json`,gasto=existsSync(cuenta)?JSON.parse(readFileSync(cuenta,'utf8')):{},suma=()=>Object.values(gasto).reduce((a,x)=>a+x.neuronas,0);
for(const [n,commit] of VERSIONES){
 const salida=`${DONDE}/${n}.json`,parte=`${DONDE}/${n}-gasto.json`;if(gasto[n]?.commit===commit&&gasto[n].lista&&existsSync(salida)){console.log(`${n}: ya estaba`);continue;}
 /* A run that ended badly counts as its whole share. */if(gasto[n]&&!gasto[n].cerrada){console.error(`${n}: la corrida anterior no cerró bien y no se sabe cuánto gastó. No se repite sola.`);process.exit(1);}
 const tope=Math.floor(Math.min(CADA-(gasto[n]?.neuronas??0),TOTAL-suma()));if(tope<200){console.log(`${n}: sin cupo`);continue;}
 const previo=gasto[n]?.neuronas??0;gasto[n]={commit,neuronas:previo+tope,cerrada:false};writeFileSync(cuenta,JSON.stringify(gasto,null,1));
 const r=spawnSync(process.execPath,['correr-ronda.mjs',TANDA,'--orden','1','--ia',prueba??'wrangler:/Users/contratacr/contratacr-archivo/asistente-medicion/r58/wrangler.json','--tope',String(tope),'--duro','--de',commit,'--salida',salida,'--gasto',parte],{cwd:aqui,encoding:'utf8',maxBuffer:1<<28,env:{...process.env,CACHE_IA:`${DONDE}/cache-${n}`}});
 writeFileSync(`${DONDE}/${n}.txt`,`${r.stdout}\n${r.stderr}`);if(r.status||!existsSync(parte)){console.error(`${n}: falló; vea ${DONDE}/${n}.txt`);process.exit(1);}
 const x=JSON.parse(readFileSync(parte,'utf8')),hechas=JSON.parse(readFileSync(salida,'utf8')).length;
 gasto[n]={commit,neuronas:previo+x.neuronas,cerrada:true,lista:hechas===tanda.length,porModelo:x.porModelo,errores:x.errores,sinCosto:x.sinCosto};writeFileSync(cuenta,JSON.stringify(gasto,null,1));
 console.log(`${n}: ${hechas} de ${tanda.length} conversaciones, ${x.neuronas.toFixed(0)} neuronas, ${x.errores} errores${x.cortado?', cortada por el tope':''}`);
 /* With no answer from the model there is nothing to compare. */if(!Object.values(x.porModelo).some(y=>y.neuronas>0)&&previo===0){console.error('El modelo no contestó ni una vez: se detiene aquí.');process.exit(1);}
}
// What the reader gets: only the conversations that the three finished, each with its own order of A, B and C. The key stays apart.
const hechas=VERSIONES.map(([n])=>[n,existsSync(`${DONDE}/${n}.json`)?new Map(JSON.parse(readFileSync(`${DONDE}/${n}.json`,'utf8')).map(c=>[c.id,c])):new Map()]),claves={},hojas=[];
for(const c of tanda){if(!hechas.every(([,m])=>m.has(c.id)))continue;const orden=[...hechas];for(let i=orden.length-1;i>0;i--){const j=randomInt(i+1);[orden[i],orden[j]]=[orden[j],orden[i]];}
 claves[c.id]=Object.fromEntries(orden.map(([n],i)=>['ABC'[i],n]));hojas.push(`## ${c.id}\n\n${orden.map(([,m],i)=>`### ${'ABC'[i]}\n\n${m.get(c.id).turnos.map(t=>`**Persona:** ${t.pide}\n\n**Asistente:** ${t.dice}`).join('\n\n')}`).join('\n\n')}`);}
mkdirSync(`${DONDE}/ciego`,{recursive:true});
writeFileSync(`${DONDE}/ciego/leer.md`,`# ${hojas.length} conversaciones, tres versiones\n\nEn cada conversación las letras cambian de lugar. Para cada una ponga una nota de 1 a 5 (1 = no sirve o engaña, 3 = sirve a medias, 5 = lo que haría una persona atenta) a A, B y C, y anote:\n\n- "falso" si muestra un total o un vuelto equivocado, con el correcto;\n- "resuelve" si la persona pidió una cuenta y se la dio bien;\n- qué molesta o falta, en una línea.\n\nResponda con un JSON: [{"id","A":{"nota","falso","resuelve","motivo"},"B":{…},"C":{…}}].\n\n${hojas.join('\n\n')}\n`);
writeFileSync(`${DONDE}/clave.json`,JSON.stringify(claves,null,1));
console.log(`Total: ${suma().toFixed(0)} de ${TOTAL} neuronas. Para el lector: ${DONDE}/ciego/leer.md (${hojas.length}). La clave, aparte: ${DONDE}/clave.json`);
