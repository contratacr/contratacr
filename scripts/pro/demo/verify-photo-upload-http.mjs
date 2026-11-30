// Pro photo upload on the deployed test Worker (2026-11-30). Logs in as the fictitious demo owner and, over plain HTTP
// against https://test.contratacr.com, uses the same API the browser uses (POST /api/pro/work-files, action upload) on
// the demo job ejemplo-p1:
//  1. a prepared JPEG (what src/lib/pro/photo-prep.ts sends: fits 1600 px, no metadata) → 200, stored byte for byte;
//  2. a JPEG with EXIF/GPS → 400 with the "usted" metadata message; 3. a PNG (not prepared) → 400; 4. a HEIC → 400.
// Then it removes the uploaded file (trash_file + purge_file, as the job files organizer does) and checks it is gone.
// Never prod; passwords, tokens and cookies are never printed.
//
//   NEXT_PUBLIC_SUPABASE_URL=https://oqheayqqprpciqdvdaqo.supabase.co NEXT_PUBLIC_SUPABASE_ANON_KEY=… \
//   PRO_DEMO_TEST_PASSWORD='{"owner":"…",…}' node scripts/pro/demo/verify-photo-upload-http.mjs https://test.contratacr.com
import crypto from 'node:crypto';
import sharp from 'sharp';
import {TEST_REF,PRODUCTION_REF,ACCOUNTS,demoPasswords,fail,tid} from './lib.mjs';
import {sessionCookies} from './verify-demo-http.mjs';

const BASE='https://test.contratacr.com',WORK=tid('p1');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
function guard(){
 if((process.argv[2]||'').replace(/\/+$/,'')!==BASE)fail(`the base URL must be exactly ${BASE}.`);
 const url=(process.env.NEXT_PUBLIC_SUPABASE_URL||'').trim().replace(/\/+$/,''),anon=(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY||'').trim();
 if(!url||!anon)fail('NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are required.');
 if(url.includes(PRODUCTION_REF)||anon.includes(PRODUCTION_REF)||url!==`https://${TEST_REF}.supabase.co`)fail('the API URL is not the test project.');
 const owner=demoPasswords().owner;if(!owner)fail('PRO_DEMO_TEST_PASSWORD has no "owner" password.');
 return {url,anon,owner};
}
async function login(env){
 const r=await fetch(`${env.url}/auth/v1/token?grant_type=password`,{method:'POST',headers:{apikey:env.anon,'content-type':'application/json'},body:JSON.stringify({email:ACCOUNTS[0].email,password:env.owner})});
 const body=await r.json().catch(()=>null);if(!r.ok||!body?.access_token)fail(`login failed (HTTP ${r.status}).`);
 const session={...body,expires_at:body.expires_at??Math.floor(Date.now()/1000)+Number(body.expires_in||3600)};
 return {id:body.user.id,cookie:sessionCookies(session,`sb-${TEST_REF}-auth-token`).map(c=>`${c.name}=${c.value}`).join('; ')};
}
async function call(who,method,path,body){
 const headers={cookie:who.cookie,origin:BASE,referer:BASE+'/dashboard/pro','accept-language':'es','x-pro-expected-actor':who.id,accept:'application/json',...(body?{'content-type':'application/json'}:{})};
 const r=await fetch(BASE+path,{method,headers,body:body?JSON.stringify(body):undefined,redirect:'manual',signal:AbortSignal.timeout(60000)});
 const buffer=Buffer.from(await r.arrayBuffer());let json=null;try{json=JSON.parse(buffer.toString('utf8'));}catch{/* binary */}
 return {status:r.status,type:r.headers.get('content-type')||'',buffer,json};
}
const results=[],statuses=[];
function check(name,ok,detail=''){results.push({name,ok});console.log(`${ok?'OK  ':'FAIL'}  ${name}${detail?'  ('+detail+')':''}`);}
const upload=(who,name,bytes,fileId=crypto.randomUUID())=>call(who,'POST','/api/pro/work-files',{action:'upload',workId:WORK,fileId,name,data:bytes.toString('base64')}).then(r=>{statuses.push(r.status);return {...r,fileId};});
const listFiles=async who=>(await call(who,'GET','/api/pro/work-files?'+new URLSearchParams({workId:WORK}))).json?.items??[];

async function main(){
 const env=guard(),who=await login(env);
 const gps={IFD0:{Artist:'VERIFY_PHOTO_EXIF'},IFD3:{GPSLatitudeRef:'N',GPSLatitude:'9/1 56/1 1234/100',GPSLongitudeRef:'W',GPSLongitude:'84/1 5/1 678/100'}};
 const prepared=await sharp({create:{width:1200,height:900,channels:3,background:'#5b7f95'}}).jpeg({quality:80}).toBuffer();
 const withGps=await sharp({create:{width:640,height:480,channels:3,background:'#5b7f95'}}).jpeg({quality:80}).withExif(gps).toBuffer();
 const png=await sharp({create:{width:640,height:480,channels:3,background:'#5b7f95'}}).png().toBuffer();
 const heic=Buffer.concat([Buffer.from([0,0,0,24]),Buffer.from('ftypheic'),Buffer.from([0,0,0,0]),Buffer.from('mif1heic'),Buffer.alloc(64)]);
 let uploaded=null;
 try{
  const ok=await upload(who,'verificacion-foto-preparada.jpg',prepared);
  check('prepared JPEG accepted',ok.status===200,`HTTP ${ok.status}${ok.json?.error?' '+ok.json.error:''}`);
  if(ok.status===200)uploaded=ok.fileId;
  const row=(await listFiles(who)).find(f=>f.id===ok.fileId);
  check('listed as image/jpeg and ready',row?.mimeType==='image/jpeg'&&row?.ready===true,row?`${row.mimeType} ready=${row.ready}`:'not listed');
  const bin=await call(who,'GET','/api/pro/work-files?'+new URLSearchParams({fileId:ok.fileId}));
  check('stored byte for byte (no server re-encode in the Worker)',bin.status===200&&sha(bin.buffer)===sha(prepared),`HTTP ${bin.status} ${bin.type}`);
  check('stored file carries no EXIF',bin.status===200&&!bin.buffer.includes(Buffer.from('Exif\0','latin1')));
  for(const [name,bytes,reason,marker] of [['JPEG with EXIF/GPS refused',withGps,'metadata','ubicación'],['PNG not prepared refused',png,'prepare','preparada'],['HEIC refused',heic,'heic','HEIC']]){
   const r=await upload(who,`verificacion-${reason}.${reason==='heic'?'heic':reason==='prepare'?'png':'jpg'}`,bytes);
   check(name,r.status===400&&String(r.json?.error||'').includes(marker)&&r.json?.reason===reason,`HTTP ${r.status} ${r.json?.reason??''}: ${r.json?.error??''}`);
   if(r.status===200)await remove(who,r.fileId);
  }
  check('no 5xx from any upload',statuses.every(s=>s<500),statuses.join(' '));
 }finally{if(uploaded)await remove(who,uploaded);}
 const failed=results.filter(r=>!r.ok);
 console.log(JSON.stringify({base:BASE,work:WORK,total:results.length,ok:results.length-failed.length,fail:failed.map(r=>r.name)}));
 process.exit(failed.length?1:0);
}
/** trash_file then purge_file through the job files organizer (the UI's own delete), then checks it is gone. */
async function remove(who,fileId){
 const rev=async()=>{for(const view of ['folder','trash']){const r=await call(who,'GET','/api/pro/work-file-organizer?'+new URLSearchParams({workId:WORK,view}));const f=(r.json?.files||[]).find(x=>x.id===fileId);if(f)return f.metaRevision;}return null;};
 const step=async action=>{const revision=await rev();if(revision===null)return {status:'gone'};return call(who,'POST','/api/pro/work-file-organizer',{action,actionId:crypto.randomUUID(),workId:WORK,subjectId:fileId,revision});};
 const trash=await step('trash_file'),purge=await step('purge_file');
 const gone=!(await listFiles(who)).some(f=>f.id===fileId)&&await rev()===null;
 check('uploaded test file removed',gone,`trash ${trash.status}, purge ${purge.status}`);
}
main().catch(e=>fail(String(e?.message||e)));
