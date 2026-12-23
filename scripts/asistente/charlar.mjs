// Talks to a running site the way the chat screen does, with whole conversations (charlas/*.mjs), and says which ones fail.
//   NEXT_PUBLIC_SUPABASE_URL=… NEXT_PUBLIC_SUPABASE_ANON_KEY=… SUPABASE_SERVICE_ROLE_KEY=… \
//   node scripts/asistente/charlar.mjs --sitio http://localhost:3194 [--ronda ronda-1] [--solo id,id] [--ritmo 6500] [--salida <file>] [--enlaces]
// Creates two disposable accounts (client and professional) and always deletes them. Never against production.
// Each turn sends what use-assistant-chat (ai-concierge.tsx) sends: the thread without the turns of a flow, and the state of the open flow.
import {createClient} from '@supabase/supabase-js';
import {createServerClient} from '@supabase/ssr';
import {randomUUID} from 'node:crypto';
import {writeFileSync} from 'node:fs';

const arg=(n,d)=>{const i=process.argv.indexOf(n);return i<0?d:process.argv[i+1];};
const SITIO=arg('--sitio','http://localhost:3194'),RITMO=Number(arg('--ritmo','6500')),solo=arg('--solo','').split(',').filter(Boolean),salida=arg('--salida','');
const URL_BASE=process.env.NEXT_PUBLIC_SUPABASE_URL,ANON=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,SERVICIO=process.env.SUPABASE_SERVICE_ROLE_KEY;
if(!/^https:\/\/test\.contratacr\.com$|^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(SITIO))throw Error('Only the test site or a local server.');
const {default:charlas}=await import(`./charlas/${arg('--ronda','ronda-1')}.mjs`);
const pausa=ms=>new Promise(r=>setTimeout(r,ms));
const db=createClient(URL_BASE,SERVICIO,{auth:{persistSession:false}});

async function cuenta(esPro){
 const email=`asistente-${randomUUID().slice(0,8)}@contratacr.test`,password=`Aa1!${randomUUID()}`,nombre='Cuenta desechable';
 const {data,error}=await db.auth.admin.createUser({email,password,email_confirm:true,user_metadata:{role:esPro?'professional':'client',full_name:nombre,cedula:'',onboarding_completed:true,is_provider:esPro}});
 if(error)throw error;const id=data.user.id;
 cuentas.push(id);
 const bien=async q=>{const {error}=await q;if(error)throw error;};
 await bien(db.from('profiles').upsert({id,email,full_name:nombre,role:esPro?'professional':'client',onboarding_completed:true,is_provider:esPro},{onConflict:'id'}));
 if(esPro)await bien(db.from('professionals').upsert({profile_id:id,category_id:'electricidad',professions:['electricidad'],business_name:nombre,slug:'asistente-'+id,whatsapp:'',provincia_id:'al',canton_id:'al-at',verification_status:'pending'},{onConflict:'profile_id'}));
 const jar={},s=createServerClient(URL_BASE,ANON,{cookies:{getAll:()=>[],setAll:c=>c.forEach(x=>{jar[x.name]=x.value;})}});
 const e=(await s.auth.signInWithPassword({email,password})).error;if(e)throw e;
 return Object.entries(jar).map(([k,v])=>`${k}=${encodeURIComponent(v)}`).join('; ');
}
// Read only by a development server (rate-limit.ts): there the limits per person do not slow the round.
let turno=0;const suyo=/^http:/.test(SITIO)?()=>({'x-ccr-rate-limit-namespace':`charlar-${process.pid}-${Math.floor(turno++/5)}`}):()=>({});
const cuentas=[];
let ultimoLibre=0;
async function pedir(cookie,cuerpo,enFlujo){
 for(let intento=0;;intento++){
  // Free messages share the limits per minute of a person; an answer inside a flow has a wider one.
  const espera=(enFlujo?1100:RITMO)-(Date.now()-ultimoLibre);if(espera>0)await pausa(espera);
  ultimoLibre=Date.now();
  const r=await fetch(SITIO+'/api/asistente',{method:'POST',headers:{'content-type':'application/json',origin:SITIO,...suyo(),...(cookie?{cookie}:{})},body:JSON.stringify(cuerpo)}).catch(e=>({status:0,json:async()=>({error:String(e.cause?.code??e)})}));
  const ms=Date.now()-ultimoLibre,j=await r.json().catch(()=>({}));
  if(r.status===429&&intento<3){await pausa(31000);continue;}
  return {status:r.status,ms,j};
 }
}
// What is wrong in any answer: the other language, «tú» or «vos», or a value that leaked.
const OTRO_IDIOMA={en:/[¿¡]|\b(todavía|publique|usted|elija|escriba|para(?![à-ÿ])|está|cuánto|dígame|quién)\b/i,es:/\b(the|your|please|choose|write|which|you)\b/i},TUTEO=/(?<!\b(?:lo que|que|quien|usted|le|les) )\b(tú|tienes|puedes|quieres|necesitas|escribe|dime|podés|querés|tenés)\b/i,FUGA=/\bundefined\b|\bNaN\b|\[object|\{\w+\}/;
const enlaces=new Map();
/** Only what the assistant says; what the person wrote comes back in summaries and names keep their language. */
function raro(replies,locale){
 for(const r of replies){
  const dice=[r.kind==='confirm'?r.title:r.text,...(r.chips??[]).map(c=>c.label??c),...(r.followUps??[]).map(f=>f.label),r.ctaLabel,...(r.card?.fields??[]).map(f=>f.label),r.card?.confirmLabel].filter(Boolean).join(' \n ').replace(/"[^"]*"/g,'');
  for(const h of [r.href,...(r.items??[]).slice(0,1).map(i=>i.href)])if(h&&!enlaces.has(h))enlaces.set(h,dice.slice(0,60));
  if(OTRO_IDIOMA[locale].test(dice))return `LANGUAGE ${OTRO_IDIOMA[locale].exec(dice)[0]}`;
  if(TUTEO.test(dice))return 'TUTEO';if(FUGA.test(dice))return 'LEAK';
 }
 return '';
}
const campos=c=>(c.fields??[]).map(f=>`${f.label}=${f.value}`).join(' | ');
const plano=r=>{
 const e=r.flujo?.estado??r.card?.flujo;
 return [`K:${r.kind}`,e?`F:${e.id} C:${e.campo??'-'} D:${JSON.stringify(e.datos)}${e.fila?` fila:${JSON.stringify(e.fila)}`:''}`:'',`T:${[r.text,r.title,r.card?campos(r.card):''].filter(Boolean).join(' ')}`,
  r.chips?.length?`X:${r.chips.map(c=>c.label??c).join(' / ')}`:'',[...(r.items??[]).map(i=>[i.title,i.subtitle].filter(Boolean).join(' · ')),...(r.professionals??[]).map(p=>p.name)].map(x=>`I:${x}`).join(' '),r.followUps?.length?`U:${r.followUps.map(f=>`${f.label}→${f.text}`).join(' / ')}`:'',r.href?`H:${r.href} (${r.ctaLabel??''})`:''].filter(Boolean).join(' ').replace(/\s+/g,' ');
};
async function charla(id,[quien,locale,turnos,path='/asistente',idioma=locale],cookies){
 const lineas=[],fallos=[];let hilo=[],flujo=null,card=null;
 for(const [i,[dice,debe,no]] of turnos.entries()){
  let texto,x,mal='';
  if(dice==='@confirmar'){
   if(!card){fallos.push(i);lineas.push('> [Confirmar]','  (there is no summary to confirm) X');break;}
   x=await pedir(cookies[quien],{action:'confirm',card:{tool:card.tool,input:card.input},contexto:'publico',locale,platform:'web'},true);
   texto=`OK:${x.j.ok===true} T:${x.j.text??x.j.error??''} H:${x.j.href??''}`;if(x.j.flujo)flujo=x.j.flujo;card=null;
  }else{
   x=await pedir(cookies[quien],{action:'propose',text:dice,...(flujo?{flujo}:{}),locale,platform:'web',context:{surface:'general',contexto:'publico',path},
    history:hilo.filter(m=>!m.deFlujo).slice(-8).flatMap(m=>m.hilo?[{role:'user',content:m.hilo},m]:[m]).map(m=>({role:m.role,content:m.content,serviceId:m.serviceId??null})).filter(m=>m.content.trim())},!!flujo&&!flujo.hecho);
   hilo.push({role:'user',content:dice,deFlujo:!!flujo&&!flujo.hecho});
   const replies=x.j.replies??[];mal=raro(replies,idioma);texto=replies.length?replies.map(plano).join(' || '):`ERROR ${x.status} ${x.j.error??''}`;
   for(const r of replies){
    if(r.kind==='confirm'){card=r.card;if(r.card.flujo)flujo=r.card.flujo;}
    else if(r.flujo){flujo=r.flujo.estado;card=null;}
    hilo.push({role:'assistant',content:`${r.text??''}${r.professionals?.length?`\nResultados mostrados: ${r.professionals.map((p,n)=>`${n+1}. ${p.name}`).join('; ')}`:''}`,serviceId:r.serviceId,hilo:r.hilo,deFlujo:!!r.flujo||!!r.card?.flujo});
   }
   if(x.j.finDeFlujo){flujo=null;card=null;}
  }
  const bien=debe.test(texto)&&!no?.test(texto)&&!mal;if(!bien)fallos.push(i);
  lineas.push(`> ${dice}`,`  [${x.ms} ms]${bien?'':' X'}${mal?` <${mal}>`:''} ${texto}`);
 }
 return {id,lineas,fallos,turnos:turnos.length};
}
const limpiar=async()=>{for(const id of cuentas.splice(0)){
 const {error}=await db.auth.admin.deleteUser(id);
 const {data}=await db.from('profiles').select('id').eq('id',id);
 if(data?.length){await db.from('professionals').delete().eq('profile_id',id);await db.from('profiles').delete().eq('id',id);}
 const queda=(await db.from('profiles').select('id').eq('id',id)).data?.length;
 console.log(`account deleted: ${!error&&!queda}`);
}};
for(const s of ['SIGINT','SIGTERM'])process.on(s,()=>limpiar().finally(()=>process.exit(1)));
const hechas=[];
try{
 const cookies={v:null,c:await cuenta(false),p:await cuenta(true)};
 for(const [id,c] of Object.entries(charlas)){
  if(solo.length&&!solo.includes(id))continue;
  const r=await charla(id,c,cookies);hechas.push(r);
  if(salida)writeFileSync(salida,hechas.map(h=>`## ${h.id}${h.fallos.length?' FAILS':''}\n${h.lineas.join('\n')}`).join('\n\n'));
 }
}finally{await limpiar();}
// --enlaces: every button leads to a page that opens (screens of the account send to sign in first).
if(process.argv.includes('--enlaces'))for(const [h,dice] of enlaces){
 if(!h.startsWith('/')){console.log('external',h);continue;}
 const r=await fetch(SITIO+h,{redirect:'follow'}).catch(()=>({status:0}));if(r.status!==200)console.log(`link ${r.status} ${h} (${dice})`);
}
const bien=hechas.filter(h=>!h.fallos.length).length,turnos=hechas.reduce((n,h)=>n+h.turnos,0),malos=hechas.reduce((n,h)=>n+h.fallos.length,0);
console.log(`conversations: ${bien}/${hechas.length} (${Math.round(bien/hechas.length*100)} %) · turns: ${turnos-malos}/${turnos}`);
for(const h of hechas)if(h.fallos.length)console.log(`- ${h.id}: ${h.fallos.map(i=>i+1).join(', ')}`);
