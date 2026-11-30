import {z} from 'zod';
import {Buffer} from 'node:buffer';
import {createHash} from 'node:crypto';
import {loadSharp} from '@/lib/pro/sharp-lazy';
import {createClient} from '@/lib/supabase/server';
import {safeGetUser} from '@/lib/pro/workspace-user';
import {createAdminClient} from '@/lib/supabase/admin';
import {getApiAdmin} from '@/lib/auth/admin';
import {enforceRateLimit} from '@/lib/rate-limit';
import {decodeDeliveryPhotoBase64} from '@/lib/pro/delivery-photo-base64';
import {canonicalTeamTaskFileName,teamTaskDiscussionMutationSchema,teamTaskFileManageSchema,teamTaskFileSchema,TEAM_TASK_FILE_MAX_BYTES} from '@/lib/pro/team-task-discussion';
import {PRO_FILE_BODY_MAX,PRO_FILE_MAX_BYTES} from '@/lib/pro/file-limit';
import {PRO_ENABLED} from '@/lib/pro/enabled';
const bucketName='pro-team-task-files',headers={'Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Security-Policy':"sandbox; default-src 'none'; frame-ancestors 'none'"};
const fail=(status:number,error:string)=>Response.json({error},{status,headers});
const dbError=(error:{code?:string})=>fail(error.code==='40001'?409:error.code==='42501'?403:error.code==='54000'?429:['22023','22021','23514','23505','22P02'].includes(error.code||'')?400:503,'No se pudo completar la operación.');
const digest=(bytes:Uint8Array)=>createHash('sha256').update(bytes).digest('hex');
const id=z.string().uuid(),pathSchema=z.string().regex(/^[a-f0-9-]{36}\/[a-f0-9-]{36}\.(jpg|pdf)$/);
const binarySchema=z.object({objectPath:pathSchema,name:z.string().min(1).max(160),mimeType:z.enum(['image/jpeg','application/pdf']),sizeBytes:z.number().int().positive().max(TEAM_TASK_FILE_MAX_BYTES),sha256:z.string().regex(/^[a-f0-9]{64}$/)}).strict();
async function actor(req:Request){
 const user=await safeGetUser(await createClient());if(!user)return{error:fail(401,'Inicie sesión.')};
 const expected=req.headers.get('x-pro-expected-actor');if(expected!==null&&(!z.string().uuid().safeParse(expected).success||expected!==user.id))return{error:fail(403,'La cuenta cambió.')};
 const db=createAdminClient(),profile=await db.from('profiles').select('is_disabled,role').eq('id',user.id).maybeSingle();
 if(profile.error)return{error:fail(503,'No se pudo comprobar el acceso.')};
 if(!profile.data||profile.data.is_disabled||profile.data.role==='admin'&&!await getApiAdmin())return{error:fail(403,'Sin acceso.')};
 return{user,db};
}
async function bounded(req:Request){
 if(!req.headers.get('content-type')?.toLowerCase().startsWith('application/json'))throw Error();
 const reader=req.body?.getReader();if(!reader)throw Error();const chunks:Uint8Array[]=[];let length=0;
 try{while(true){const part=await reader.read();if(part.done)break;length+=part.value.byteLength;if(length>PRO_FILE_BODY_MAX){await reader.cancel();throw new RangeError();}chunks.push(part.value);}}finally{reader.releaseLock();}
 const bytes=new Uint8Array(length);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}return JSON.parse(new TextDecoder().decode(bytes));
}
async function normalize(raw:Buffer){
 if(/^%PDF-[12]\.[0-9]/.test(raw.subarray(0,8).toString('latin1'))){
  // A structural boundary check, NOT a PDF sanitizer. Downloads are attachments.
  if(!/%%EOF[\t\r\n ]*$/.test(raw.subarray(Math.max(0,raw.length-1024)).toString('latin1')))throw Error('PDF EOF missing');
  return{bytes:raw,mimeType:'application/pdf' as const};
 }
 const image=(await loadSharp())(raw,{limitInputPixels:24_000_000,animated:false}),meta=await image.metadata();
 if(!['jpeg','png','webp'].includes(meta.format||'')||(meta.pages??1)>1)throw Error('Unsupported image');
 // Re-encoding strips EXIF/GPS; orientation is applied before metadata removal.
 const bytes=await image.rotate().resize({width:1600,height:1600,fit:'inside',withoutEnlargement:true}).flatten({background:'#ffffff'}).jpeg({quality:80}).toBuffer();
 if(bytes.length>PRO_FILE_MAX_BYTES)throw Error('Normalized image too large');
 return{bytes,mimeType:'image/jpeg' as const};
}
const querySchema=z.union([
 z.object({grantId:id,taskId:id,kind:z.enum(['comments','files','trash']),after:id.optional()}).strict(),
 z.object({grantId:id,taskId:id,actionId:id}).strict(),
 z.object({grantId:id,taskId:id,fileId:id,metadata:z.literal('1')}).strict(),
 z.object({grantId:id,taskId:id,fileId:id,proof:z.literal('1')}).strict(),
 z.object({grantId:id,taskId:id,fileId:id}).strict(),
]);
export async function GET(req:Request){
 if(!PRO_ENABLED)return new Response(null,{status:404,headers});
 try{
  const a=await actor(req);if(a.error)return a.error;
  const raw:Record<string,string>={};for(const[key,value]of new URL(req.url).searchParams){if(key in raw)return fail(400,'Consulta inválida.');raw[key]=value;}
  const parsed=querySchema.safeParse(raw);if(!parsed.success)return fail(400,'Consulta inválida.');const q=parsed.data;
  const scope={p_actor:a.user.id,p_grant:q.grantId,p_task:q.taskId};
  if('kind'in q){const result=await a.db.rpc('pro_team_task_discussion_read',{...scope,p_kind:q.kind,p_after:q.after??null});if(result.error)return dbError(result.error);return Response.json(result.data,{headers});}
  if('actionId'in q){const result=await a.db.rpc('pro_team_task_mention_comment_proof',{...scope,p_action:q.actionId});if(result.error)return dbError(result.error);return result.data?Response.json(result.data,{headers}):fail(404,'Comentario no disponible.');}
  const binary=!('metadata'in q)&&!('proof'in q),args={...scope,p_file:q.fileId,p_proof:'proof'in q,p_binary:binary};
  const access=await a.db.rpc('pro_team_task_file_read',args);if(access.error)return dbError(access.error);if(!access.data)return fail(404,'Archivo no disponible.');
  if(!binary)return Response.json(access.data,{headers});
  const metadata=binarySchema.parse(access.data),extension=metadata.mimeType==='application/pdf'?'.pdf':'.jpg';
  if(metadata.objectPath.split('/')[1]!==q.fileId+extension||canonicalTeamTaskFileName(metadata.name,metadata.mimeType)!==metadata.name)return fail(503,'No se pudo comprobar el archivo.');
  const download=await a.db.storage.from(bucketName).download(metadata.objectPath);if(download.error||!download.data||download.data.size!==metadata.sizeBytes)return fail(503,'No se pudo abrir el archivo.');
  const bytes=new Uint8Array(await download.data.arrayBuffer());if(digest(bytes)!==metadata.sha256)return fail(503,'No se pudo comprobar el archivo.');
  // Permissions may change while storage is read: never deliver bytes on stale access.
  const rechecked=await a.db.rpc('pro_team_task_file_read',args);if(rechecked.error)return dbError(rechecked.error);if(!rechecked.data||JSON.stringify(binarySchema.parse(rechecked.data))!==JSON.stringify(metadata))return fail(403,'El acceso cambió.');
  const encoded=encodeURIComponent(metadata.name).replace(/[!'()*]/g,char=>'%'+char.charCodeAt(0).toString(16).toUpperCase());
  return new Response(bytes,{headers:{...headers,'Content-Type':metadata.mimeType,'Content-Length':String(bytes.length),'Content-Disposition':`attachment; filename="file${extension}"; filename*=UTF-8''${encoded}`,'Cross-Origin-Resource-Policy':'same-origin','X-Frame-Options':'DENY'}});
 }catch{return fail(503,'No se pudo cargar la conversación.');}
}
export async function POST(req:Request){
 if(!PRO_ENABLED)return new Response(null,{status:404,headers});
 if(req.headers.get('origin')!==`${new URL(req.url).protocol}//${req.headers.get('host')||new URL(req.url).host}`)return fail(403,'Origen no autorizado.');
 try{
  const a=await actor(req);if(a.error)return a.error;
  const limited=await enforceRateLimit(req,'team-task-discussion-'+a.user.id,30,60000);if(limited)return limited;
  let input;try{input=z.union([teamTaskDiscussionMutationSchema,teamTaskFileManageSchema]).parse(await bounded(req));}catch(cause){return fail(cause instanceof RangeError?413:400,'Revise los datos.');}
  if(input.action==='comment'){const result=await a.db.rpc('pro_team_task_comment_with_mentions',{p_actor:a.user.id,p_input:input});if(result.error)return dbError(result.error);return Response.json(result.data,{headers});}
  // Round 11: rename the shown name, send to the task trash or restore (owner or uploader, write grant).
  if(input.action!=='upload'){const result=await a.db.rpc('pro_team_task_file_manage',{p_actor:a.user.id,p_input:input});if(result.error)return result.error.code==='P0002'?fail(404,'Archivo no disponible.'):dbError(result.error);return Response.json(result.data,{headers});}
  let raw:Buffer,canonical:Awaited<ReturnType<typeof normalize>>;
  try{raw=decodeDeliveryPhotoBase64(input.data);canonical=await normalize(raw);}catch{return fail(400,'Use una foto JPG, PNG o WebP, o un PDF de hasta 20 MB.');}
  const sha256=digest(canonical.bytes),name=canonicalTeamTaskFileName(input.name,canonical.mimeType);
  const reserved=await a.db.rpc('pro_team_task_file_reserve',{p_actor:a.user.id,p_input:{fileId:input.fileId,grantId:input.grantId,taskId:input.taskId,sourceName:input.name,name,mimeType:canonical.mimeType,rawSha256:digest(raw),sha256,sizeBytes:canonical.bytes.length}});
  if(reserved.error)return dbError(reserved.error);
  const reservation=z.object({file:teamTaskFileSchema,objectPath:pathSchema}).strict().parse(reserved.data),file=reservation.file;
  const extension=canonical.mimeType==='application/pdf'?'.pdf':'.jpg';
  if(reservation.objectPath.split('/')[1]!==input.fileId+extension||file.id!==input.fileId||file.taskId!==input.taskId||file.actorId!==a.user.id||file.name!==name||file.mimeType!==canonical.mimeType||file.sha256!==sha256||file.sizeBytes!==canonical.bytes.length)return fail(503,'No se pudo comprobar la reserva.');
  const bucket=a.db.storage.from(bucketName),uploaded=await bucket.upload(reservation.objectPath,canonical.bytes,{contentType:canonical.mimeType,upsert:false,cacheControl:'0'});
  // A twin request with the same file id loses the upload race while the winner is still writing the object. Storage
  // does not always answer 409 for that race (CI run 46251486366: the twin got a 503 within 190 ms), so ANY upload
  // error waits for the object instead of failing an exact retry; the sha256 check below still refuses other bytes,
  // and a real storage failure leaves no object, so it still ends in 503 after the wait (about 5 s).
  let stored=await bucket.download(reservation.objectPath);
  for(let attempt=0;attempt<16&&uploaded.error&&(stored.error||!stored.data||stored.data.size!==canonical.bytes.length);attempt++){await new Promise(resolve=>setTimeout(resolve,attempt<4?250:400));stored=await bucket.download(reservation.objectPath);}
  if(uploaded.error&&(stored.error||!stored.data))return fail(503,'No se pudo completar la subida. Reintente el mismo archivo.');
  if(stored.error||!stored.data||stored.data.size!==canonical.bytes.length)return fail(503,'No se pudo comprobar la subida.');
  if(digest(new Uint8Array(await stored.data.arrayBuffer()))!==sha256)return fail(503,'El archivo almacenado no coincide.');
  const ready=await a.db.rpc('pro_team_task_file_ready',{p_actor:a.user.id,p_grant:input.grantId,p_task:input.taskId,p_file:input.fileId,p_sha256:sha256});if(ready.error)return dbError(ready.error);
  return Response.json(ready.data,{headers});
 }catch{return fail(503,'No se pudo comprobar el guardado. Reintente la misma operación.');}
}
