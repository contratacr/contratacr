// Asks a running site the 160 messages of preguntas/ronda44-temas.json, one by one and without an account, and says which topic answered each.
//   node scripts/asistente/medir-temas.mjs                                      only says what it would cost: asks nothing
//   node scripts/asistente/medir-temas.mjs --correr [--sitio https://test.contratacr.com] [--solo temas|servicio] [--n 40] [--ritmo 2500] [--salida <file>]
// The site needs ASISTENTE_TEMAS=on (and ASISTENTE_DECIDE off: with it on, the topics are not asked). It spends the model of that site.
// --n takes that many spread over the whole list, always the same ones. Never against production.
import {readFileSync,writeFileSync} from 'node:fs';
import {cargar} from './_carga.mjs';
const arg=(n,d)=>{const i=process.argv.indexOf(n);return i<0?d:process.argv[i+1];},SITIO=arg('--sitio','https://test.contratacr.com'),RITMO=Number(arg('--ritmo','2500')),solo=arg('--solo',''),salida=arg('--salida','');
if(!/^https:\/\/test\.contratacr\.com$|^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(SITIO))throw Error('Only the test site or a local server.');
const {preguntas}=JSON.parse(readFileSync(new URL('preguntas/ronda44-temas.json',import.meta.url),'utf8')),T=await cargar(new URL('../../',import.meta.url))('lib/asistente/temas.ts');
let van=preguntas.filter(p=>!solo||(p.e==='servicio')===(solo==='servicio'));
const n=Math.min(Number(arg('--n',van.length)),van.length);van=Array.from({length:n},(_,i)=>van[Math.floor(i*van.length/n)]);
// Measured with a simulated model: about 0.8 readings (19 neurons) and 0.25 to 0.6 choices of category (21) for each message.
console.log(`${van.length} mensajes, unos ${Math.ceil(van.length*RITMO/60000)} minutos, entre ${Math.round(van.length*.8*10+van.length*.25*11)} y ${Math.round(van.length*.8*19+van.length*.6*21)} neuronas.`);
if(!process.argv.includes('--correr')){console.log('No se preguntó nada. Para medir: --correr');process.exit(0);}
/** Which topics answer with that text. Two may share it (a request to close). */
export const temasDe=(texto,l)=>T.TEMAS.filter(t=>[false,true].some(s=>texto.includes(T.respuestaDelTema(t.id,l,{sesion:s,profesional:false}).text.slice(0,80)))).map(t=>t.id);
const filas=[];
for(const p of van){
 const t0=Date.now();let estado=0,texto='';
 try{
  const r=await fetch(`${SITIO}/api/asistente`,{method:'POST',headers:{'content-type':'application/json',origin:SITIO},body:JSON.stringify({action:'propose',text:p.t,locale:p.l,platform:'web',context:{surface:'asistente',contexto:'publico',path:'/asistente'},history:[]}),signal:AbortSignal.timeout(30000)});
  estado=r.status;const j=await r.json().catch(()=>({}));
  texto=(j.replies??[]).map(q=>[q.text,q.href,...(q.items??[]).map(i=>i.title),...(q.chips??[]).map(c=>c.label??c)].filter(Boolean).join(' | ')).join(' ## ');
 }catch(e){texto=`ERROR ${e.name}`;}
 const dio=temasDe(texto,p.l),trampa=p.e==='servicio',bien=trampa?!dio.length&&new RegExp(p.c).test(texto):dio.some(x=>p.e.includes(x));
 filas.push({...p,estado,dio,bien,ms:Date.now()-t0,texto:texto.slice(0,400)});
 if(!bien)console.log(`${trampa?'trampa':'tema  '} ${estado} [${p.l}] ${p.t}\n   esperaba ${trampa?p.c:p.e.join(' o ')}; dio ${dio.join(', ')||'ninguno'}: ${texto.slice(0,140)}`);
 if(estado===429){console.log('El sitio pidió esperar; se detiene aquí.');break;}
 await new Promise(ok=>setTimeout(ok,Math.max(0,RITMO-(Date.now()-t0))));
}
const de=f=>{const x=filas.filter(f);return `${x.filter(y=>y.bien).length} de ${x.length}`;},ms=filas.map(x=>x.ms).sort((a,b)=>a-b);
console.log(`\nTemas: ${de(x=>x.e!=='servicio')} (español ${de(x=>x.e!=='servicio'&&x.l==='es')}, inglés ${de(x=>x.e!=='servicio'&&x.l==='en')})\nTrampas que siguen siendo un servicio: ${de(x=>x.e==='servicio')}; con un tema por error: ${filas.filter(x=>x.e==='servicio'&&x.dio.length).length}\nCon otro tema: ${filas.filter(x=>x.e!=='servicio'&&!x.bien&&x.dio.length).length}\nTiempo: mitad ${ms[ms.length>>1]} ms, 90 % ${ms[Math.floor(ms.length*.9)]} ms`);
if(salida)writeFileSync(salida,JSON.stringify(filas,null,1));
process.exit(0);
