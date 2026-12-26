// Scores the assistant against scripts/asistente/preguntas/*.txt.
//   node scripts/asistente/evaluar.mjs                 rules only: free, no network
//   node scripts/asistente/evaluar.mjs --fallos        and lists every miss
//   node scripts/asistente/evaluar.mjs --raiz <folder>    another copy of the code (to compare before and after)
//   CF_ACCOUNT_ID=… CF_API_TOKEN=… node scripts/asistente/evaluar.mjs --modelo [@cf/…]   asks the real model for what the
//                                                      rules leave (Workers AI REST; spends the daily free allowance)
// To add a question, add a line to preguntas/es.txt or preguntas/en.txt (reserva-*: written after tuning, to measure on unseen phrases).
import {existsSync,readFileSync} from 'node:fs';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {cargar} from './_carga.mjs';

const arg=n=>{const i=process.argv.indexOf(n);return i<0?null:process.argv[i+1]??'';};
const aqui=new URL('../../',import.meta.url);
export function preguntas(){
 return ['es','en','reserva-es','reserva-en'].flatMap(archivo=>readFileSync(new URL(`./preguntas/${archivo}.txt`,import.meta.url),'utf8').split('\n').map(l=>l.trim()).filter(l=>l&&!l.startsWith('#')).map(l=>{
  const [texto,que,categoria,zona]=l.split('|').map(x=>x.trim());
  if(!zona)throw Error('Incomplete line: '+l);
  const lista=v=>v.split(',').map(x=>x.trim());
  return {archivo,idioma:archivo.slice(-2),texto,que:lista(que),categoria:lista(categoria),zona:lista(zona)};
 }));
}

/** {que, categoria, seccion, zona} of a message, with the code in `raiz`. */
export async function decisor(raiz){
 const cargarModulo=cargar(raiz);
 const E=await cargarModulo('lib/asistente/tools/buscar/entender.ts');
 const zonaDe=l=>l?(l.cantonId??l.provinciaId):null;
 const idZona=nombre=>nombre==='-'?null:zonaDe(E.lugarDe(nombre));
 if(existsSync(new URL('src/lib/asistente/decidir.ts',raiz))){
  const {decidir}=await cargarModulo('lib/asistente/decidir.ts');
  const F=await cargarModulo('lib/asistente/flujos/registro.ts').catch(()=>null),L=F&&await cargarModulo('lib/asistente/flujos/leer.ts');
  const de=(texto,idioma)=>{
   const d=decidir(texto,{pagina:idioma,user:null});
   if(d.via==='flujo'){
    // The flow takes service and zone from the same message.
    const f=F.getFlujo(d.flujo),ctx={locale:d.idioma,user:null,today:{date:'2026-12-22',weekday:'martes'}},campos=Array.isArray(f.campos)?f.campos:f.campos({},ctx);
    const v=tipo=>{const c=Array.isArray(campos)?campos.find(x=>x.tipo===tipo):null;/* some flows read the account first (async) */return c?d.datos?.[c.clave]??L.extraerValor(c,texto,ctx,[]):null;};
    return {que:f.pantalla==='solicitud'?'publicar':f.pantalla?'abrir:'+f.pantalla:'hacer:'+f.id,idioma:d.idioma,categoria:v('categoria'),seccion:null,zona:(v('zona')??'').replace(/^\w+:/,'')||null,confianza:'alta'};
   }
   const plan=d.plan??null;
   const que=d.via==='fija'?d.tema.replace(/^cuenta_.*/,'ayuda'):d.via==='guiada'?'ayuda':d.via==='pregunta'?'pregunta':d.via==='modelo'?'modelo':d.tool==='abrir_herramienta'?(d.input.pantalla==='solicitud'?'publicar':'abrir:'+d.input.pantalla):['ayuda_registro','configurar_perfil'].includes(d.tool)?'ayuda':d.tool==='buscar_opciones'?'buscar':d.tool.replace('buscar_','');
   return {que,idioma:d.idioma,categoria:plan?.objetivo?.servicio??null,seccion:plan?.objetivo?.pagina?.section??null,zona:zonaDe(plan?.lugar??d.lugar??null),confianza:d.confianza??'alta'};
  };
  return {de,idZona};
 }
 // The code before 2026-12-22: classifyIntent, then planBusqueda; what it did not understand went to the guided answers.
 const R=await cargarModulo('lib/asistente/router.ts'),C=await cargarModulo('lib/asistente/cerrar-solicitud.ts');
 const ruta=readFileSync(new URL('src/app/api/ai-assistant/route.ts',raiz),'utf8');
 const {stripTypeScriptTypes}=await import('node:module');
 const trozo=ruta.slice(ruta.indexOf('function urgentSafetyAnswer'),ruta.indexOf('function wantsVideoIntent'));
 const seguridad=new Function(`const normalizeText=v=>v.toLowerCase().normalize("NFD").replace(/[\\u0300-\\u036f]/g,"").trim();const includesAny=(t,w)=>w.some(x=>t.includes(x));${stripTypeScriptTypes(trozo)};return t=>urgentSafetyAnswer(t,"es")?"emergencia":sensitiveOrUnsafeAnswer(t,"es")?"seguridad":null;`)();
 const de=(texto,idioma)=>{
  if(C.pideCerrarSolicitud(texto))return {que:'ayuda',idioma,categoria:null,seccion:null,zona:null,confianza:'alta'};
  if(R.classifyIntent(texto,{user:null})==='crear')return {que:'modelo',idioma,categoria:null,seccion:null,zona:null,confianza:'baja'};
  const p=E.planBusqueda(texto,idioma);
  if(p.confianza==='alta')return {que:['buscar_negocios','buscar_profesionales'].includes(p.tool)?'buscar':p.tool.replace('buscar_',''),idioma,categoria:p.tool==='buscar_negocios'?null:p.categoria?.id??null,seccion:p.input.seccion??null,zona:zonaDe(p.lugar),confianza:'alta'};
  return {que:seguridad(texto)??'guiada',idioma,categoria:null,seccion:null,zona:zonaDe(p.lugar),confianza:'baja'};
 };
 return {de,idZona};
}

/** The guided answers of before cover help, open questions and safety: they count as right there (in its favour). */
const vale=(que,espera)=>espera.includes(que)
 ||(que==='modelo'&&espera.includes('publicar'))
 ||(que==='guiada'&&espera.some(e=>['ayuda','pregunta'].includes(e)))
 ||(que==='seguridad'&&espera.some(e=>['privado','reglas','ilegal'].includes(e)));
export function calificar(p,r,idZona){
 const fallos=[];
 if(!vale(r.que,p.que))fallos.push(`qué: ${r.que}, no ${p.que}`);
 if(['buscar','solicitudes'].includes(p.que[0])){
  const ok=p.categoria.some(c=>c==='-'?!r.categoria&&!r.seccion:c.startsWith('@')?r.seccion===c.slice(1):r.categoria===c);
  if(!ok)fallos.push(`categoría: ${r.seccion?'@'+r.seccion:r.categoria??'-'}, no ${p.categoria}`);
 }
 if(['buscar','solicitudes','empleos','promociones'].includes(p.que[0])&&!p.zona.some(z=>idZona(z)===r.zona))fallos.push(`zona: ${r.zona??'-'}, no ${p.zona}`);
 if(r.idioma!==p.idioma)fallos.push(`idioma: ${r.idioma}`);
 return fallos;
}
export async function evaluar(raiz=aqui){
 const {de,idZona}=await decisor(raiz);
 return preguntas().map(p=>{const r=de(p.texto,p.idioma);return {...p,r,fallos:calificar(p,r,idZona)};});
}

async function conModelo(filas,raiz,modelo){
 const cuenta=process.env.CF_ACCOUNT_ID,token=process.env.CF_API_TOKEN;
 if(!cuenta||!token){console.error('--modelo needs CF_ACCOUNT_ID and CF_API_TOKEN (Workers AI)');process.exit(2);}
 const cargarModulo=cargar(raiz);
 const R=await cargarModulo('lib/asistente/router.ts'),G=await cargarModulo('lib/asistente/registry.ts'),O=await cargarModulo('lib/asistente/objetivo.ts');
 const run=async(m,inputs)=>{const r=await fetch(`https://api.cloudflare.com/client/v4/accounts/${cuenta}/ai/run/${m}`,{method:'POST',headers:{authorization:`Bearer ${token}`,'content-type':'application/json'},body:JSON.stringify(inputs)});const j=await r.json();if(!r.ok)throw Error('HTTP '+r.status);return j.result;};
 const pendientes=filas.filter(f=>f.r.que==='modelo'||f.r.confianza==='baja');let entrada=0,salida=0;
 for(const f of pendientes){
  const grupo=f.r.que==='modelo'?'crear':'buscar',ctx={locale:f.idioma,user:{id:'x',isProfessional:false,isAdminPro:false},today:{date:'2026-12-22',weekday:'martes'}};
  const o=await R.routeAndExtract(f.texto,ctx,run,{group:grupo,tools:G.toolsFor(ctx,[grupo]),env:modelo?{ASISTENTE_MODELO_BUSCAR:modelo,ASISTENTE_MODELO_ACCION:modelo}:{}});
  if(o.ok){entrada+=o.usage.inputTokens;salida+=o.usage.outputTokens;}
  console.log(`${f.texto} → ${o.ok?o.calls.map(c=>`${c.tool.name} ${JSON.stringify(c.input)}${c.input.que?' = '+((x=>x?O.refDe(x):'-')(O.objetivoDe(c.input.que,f.idioma))):''}`).join('; ')||'(nothing)':o.reason} [${o.durationMs} ms]`);
 }
 console.log(`${pendientes.length} questions to the model, ${entrada} tokens in, ${salida} out`);
}

if(process.argv[1]&&fileURLToPath(import.meta.url)===process.argv[1]){
 const raiz=arg('--raiz')?pathToFileURL(arg('--raiz').replace(/\/?$/,'/')):aqui;
 const filas=await evaluar(raiz);
 for(const idioma of new Set(filas.map(x=>x.archivo))){
  const f=filas.filter(x=>x.archivo===idioma),bien=f.filter(x=>!x.fallos.length).length;
  console.log(`${idioma}: ${bien}/${f.length} (${Math.round(bien/f.length*100)} %)`);
 }
 const grupos=new Map();for(const f of filas){const k=f.que[0].split(':')[0],g=grupos.get(k)??[0,0];g[1]++;if(!f.fallos.length)g[0]++;grupos.set(k,g);}
 console.log([...grupos].map(([k,[a,b]])=>`${k} ${a}/${b}`).join(' · '));
 const bien=filas.filter(x=>!x.fallos.length).length,sinModelo=filas.filter(f=>f.r.que!=='modelo'&&f.r.confianza==='alta').length;
 console.log(`total: ${bien}/${filas.length} (${Math.round(bien/filas.length*100)} %) · answered without the model: ${sinModelo}/${filas.length}`);
 if(process.argv.includes('--fallos'))for(const f of filas)if(f.fallos.length)console.log(`- [${f.archivo}] ${f.texto}: ${f.fallos.join(' · ')}`);
 if(process.argv.includes('--modelo'))await conModelo(filas,raiz,arg('--modelo')?.startsWith('@cf/')?arg('--modelo'):null);
}
