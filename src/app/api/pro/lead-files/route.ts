import {removeRefused} from '@/lib/files/leftover';
import { fileBucket } from '@/lib/files';
import {Buffer} from 'node:buffer';
import {createHash} from 'node:crypto';
import {enforceRateLimit} from '@/lib/rate-limit';
import {ProBodyError,proActor,proBoundedForm,proBoundedJson,proFail,proQuery,proRouteHeaders as responseHeaders,proSameOrigin} from '@/lib/pro/route-common';
import {leadFileDownloadQuerySchema,leadFileRemoveSchema,leadFilesQuerySchema,leadFilesSchema,leadFilePurposes,LEAD_FILE_LIMIT} from '@/lib/pro/lead-work';
import {leadAnchorExists} from '@/lib/pro/lead-work-server';
import {ProDocRejected,proDocRejectedMessage,sniffProDocument} from '@/lib/pro/file-sniff';
import {PRO_FILE_MAX_BYTES} from '@/lib/pro/file-limit';
import {PRO_ENABLED} from '@/lib/pro/enabled';
import {ask,inObject,leadFiles,refused} from '@/lib/pro/core/lead-today';
import {z} from 'zod';

/**
 * Leads area: files and photos, plans (takeoff uploads) and uploaded estimates of a lead. Private bucket
 * pro-lead-files; bytes are sniffed on the server and only served back by this route as an attachment (never a public or
 * signed URL). Upload is idempotent by the client id. Nothing is sent to the customer.
 */
const bucket='pro-lead-files',headers={...responseHeaders,'Referrer-Policy':'no-referrer'};
const cols='id,purpose,name,mime_type,size_bytes,created_at,object_path';
type Row={id:string;purpose:'file'|'plan'|'estimate';name:string;mime_type:string;size_bytes:number;created_at:string;object_path:string};
const view=(kind:'manual'|'request',leadId:string,rows:Row[])=>leadFilesSchema.parse({kind,leadId,items:rows.map(r=>({id:r.id,purpose:r.purpose,name:r.name,mimeType:r.mime_type,sizeBytes:r.size_bytes,createdAt:r.created_at}))});
const digest=(bytes:Uint8Array)=>createHash('sha256').update(bytes).digest('hex');
const uploadFields=z.object({kind:z.enum(['manual','request']),leadId:z.string().uuid(),id:z.string().uuid(),purpose:z.enum(leadFilePurposes)}).strict();
async function list(db:Awaited<ReturnType<typeof proActor>> extends infer T?T extends {db:infer D}?D:never:never,owner:string,leadId:string){
 const r=await db.from('pro_lead_files').select(cols).eq('owner_id',owner).eq('lead_id',leadId).order('created_at',{ascending:false}).order('id',{ascending:false}).limit(LEAD_FILE_LIMIT);if(r.error)throw Error();return r.data as Row[];
}
/** A file whose kind is admitted, with the name it keeps. */
async function prepared(file:File){
 let sniffed;try{sniffed=await sniffProDocument(Buffer.from(await file.arrayBuffer()),file.name);}catch(error){return proFail(400,error instanceof ProDocRejected?proDocRejectedMessage(error):'Formato de archivo no admitido.');}
 return{bytes:sniffed.bytes,mimeType:sniffed.mimeType,name:file.name.replace(/[\u0000-\u001f\u007f/\\]/g,'').trim().slice(0,160)||'archivo'};
}
/** What is kept about one file, or why it is not given. */
async function one(db:Parameters<typeof list>[0],owner:string,fileId:string):Promise<Response|Pick<Row,'name'|'mime_type'|'size_bytes'|'object_path'>&{sha256:string}>{
 if(inObject(db)){
  const r=await ask(owner,'leadfiles.read',{fileId});if(!r.ok)return refused(r,{missing:'Archivo no disponible.'});
  const f=r.value as {name:string;mimeType:string;sizeBytes:number;sha256:string;objectPath:string};return{name:f.name,mime_type:f.mimeType,size_bytes:f.sizeBytes,sha256:f.sha256,object_path:f.objectPath};
 }
 const access=await db.rpc('pro_request_pipeline_owner',{p_actor:owner});if(access.error)return proFail(403,'Sin acceso.');
 const row=await db.from('pro_lead_files').select(cols+',sha256').eq('owner_id',owner).eq('id',fileId).maybeSingle();if(row.error)throw Error();if(!row.data)return proFail(404,'Archivo no disponible.');
 return row.data as unknown as Row&{sha256:string};
}
export async function GET(req:Request){
 if(!PRO_ENABLED)return new Response(null,{status:404,headers});
 try{
  const a=await proActor(req);if(a.error)return a.error;const raw=proQuery(req);if(!raw)return proFail(400,'Consulta inválida.');
  if(raw.fileId!==undefined){
   const q=leadFileDownloadQuerySchema.safeParse(raw);if(!q.success)return proFail(400,'Archivo inválido.');
   const m=await one(a.db,a.user.id,q.data.fileId);if(m instanceof Response)return m;
   const file=await fileBucket(a.db, bucket).download(m.object_path);
   if(file.error||!file.data)return proFail(503,'No se pudo abrir el archivo.');
   const bytes=new Uint8Array(await file.data.arrayBuffer());if(bytes.length!==m.size_bytes||digest(bytes)!==m.sha256)return proFail(503,'No se pudo comprobar el archivo.');
   const encoded=encodeURIComponent(m.name).replace(/[!'()*]/g,c=>'%'+c.charCodeAt(0).toString(16).toUpperCase());
   return new Response(bytes,{headers:{...headers,'Content-Type':m.mime_type,'Content-Length':String(bytes.length),'Content-Disposition':`attachment; filename="file"; filename*=UTF-8''${encoded}`,'Content-Security-Policy':"sandbox; default-src 'none'; frame-ancestors 'none'",'Cross-Origin-Resource-Policy':'same-origin','X-Frame-Options':'DENY'}});
  }
  const q=leadFilesQuerySchema.safeParse(raw);if(!q.success)return proFail(400,'Consulta inválida.');
  if(inObject(a.db))return leadFiles(await ask(a.user.id,'leadfiles.list',q.data));
  const access=await leadAnchorExists(a.db,a.user.id,q.data.kind,q.data.leadId);if(access==='forbidden')return proFail(403,'Sin acceso.');if(access==='missing')return proFail(404,'Solicitud no disponible.');
  return Response.json(view(q.data.kind,q.data.leadId,await list(a.db,a.user.id,q.data.leadId)),{headers});
 }catch{return proFail(503,'No se pudieron cargar los archivos.');}
}
export async function POST(req:Request){
 if(!PRO_ENABLED)return new Response(null,{status:404,headers});
 if(!proSameOrigin(req))return proFail(403,'Origen no autorizado.');
 try{
  const a=await proActor(req);if(a.error)return a.error;const limited=await enforceRateLimit(req,'lead-files-'+a.user.id,30,60000);if(limited)return limited;
  const owner=a.user.id;
  if(req.headers.get('content-type')?.toLowerCase().startsWith('application/json')){
   let input;try{input=leadFileRemoveSchema.parse(await proBoundedJson(req,1024));}catch{return proFail(400,'Archivo inválido.');}
   if(inObject(a.db)){
    const {action:_,...about}=input;void _;const f=await ask(owner,'leadfiles.read',{fileId:input.id}),gone=await ask(owner,'leadfiles.remove',about);
    // The bytes go after the row: a row without its file would be a file that does not open.
    if(gone.ok&&f.ok&&!(gone.value as {items:{id:string}[]}).items.some(i=>i.id===input.id))await fileBucket(a.db,bucket).remove([(f.value as {objectPath:string}).objectPath]);
    return leadFiles(gone);
   }
   const access=await leadAnchorExists(a.db,owner,input.kind,input.leadId);if(access==='forbidden')return proFail(403,'Sin acceso.');if(access==='missing')return proFail(404,'Solicitud no disponible.');
   const row=await a.db.from('pro_lead_files').select('object_path').eq('owner_id',owner).eq('lead_id',input.leadId).eq('id',input.id).maybeSingle();if(row.error)throw Error();
   if(row.data){
    const del=await a.db.from('pro_lead_files').delete().eq('owner_id',owner).eq('id',input.id);if(del.error)throw Error();
    await fileBucket(a.db, bucket).remove([row.data.object_path]);
   }
   return Response.json(view(input.kind,input.leadId,await list(a.db,owner,input.leadId)),{headers});
  }
  let form:FormData;try{form=await proBoundedForm(req,{maxBytes:PRO_FILE_MAX_BYTES+65536,maxFiles:1,maxFileBytes:PRO_FILE_MAX_BYTES,fields:['kind','leadId','id','purpose','file']});}catch(error){return proFail(error instanceof ProBodyError?error.status:400,error instanceof ProBodyError&&error.reason==='too_large'?'El archivo pesa más de 20 MB.':'Archivo inválido.');}
  const file=form.get('file');if(!(file instanceof File))return proFail(400,'Elija un archivo.');
  let meta;try{meta=uploadFields.parse({kind:form.get('kind'),leadId:form.get('leadId'),id:form.get('id'),purpose:form.get('purpose')});}catch{return proFail(400,'Archivo inválido.');}
  if(inObject(a.db)){
   const {kind,leadId,id,purpose}=meta,before=await ask(owner,'leadfiles.list',{kind,leadId});if(!before.ok)return leadFiles(before);
   const {items}=before.value as {items:{id:string}[]};if(items.some(i=>i.id===id))return leadFiles(before);
   if(items.length>=LEAD_FILE_LIMIT)return proFail(429,'Esta solicitud ya tiene el máximo de archivos.');
   const ready=await prepared(file);if(ready instanceof Response)return ready;
   const path=`${owner}/${leadId}/${id}`,stored=await fileBucket(a.db,bucket).upload(path,ready.bytes,{contentType:ready.mimeType,upsert:true});if(stored.error)return proFail(503,'No se pudo guardar el archivo. Reintente: no se duplicará.');
   const added=await ask(owner,'leadfiles.add',{kind,leadId,id,purpose,name:ready.name,mimeType:ready.mimeType,sizeBytes:ready.bytes.length,sha256:digest(ready.bytes)});
   // Refused for good, nothing is left; without an answer, it may have been kept.
   if(!added.ok&&added.code!=='unavailable')await fileBucket(a.db,bucket).remove([path]);
   return leadFiles(added);
  }
  const access=await leadAnchorExists(a.db,owner,meta.kind,meta.leadId);if(access==='forbidden')return proFail(403,'Sin acceso.');if(access==='missing')return proFail(404,'Solicitud no disponible.');
  const exists=await a.db.from('pro_lead_files').select('id').eq('owner_id',owner).eq('id',meta.id).maybeSingle();if(exists.error)throw Error();
  if(!exists.data){
   const count=await a.db.from('pro_lead_files').select('id',{count:'exact',head:true}).eq('owner_id',owner).eq('lead_id',meta.leadId);if(count.error)throw Error();if((count.count??0)>=LEAD_FILE_LIMIT)return proFail(429,'Esta solicitud ya tiene el máximo de archivos.');
   const sniffed=await prepared(file);if(sniffed instanceof Response)return sniffed;
   const name=sniffed.name,path=`${owner}/${meta.leadId}/${meta.id}`;
   const stored=await fileBucket(a.db, bucket).upload(path,sniffed.bytes,{contentType:sniffed.mimeType,upsert:true});if(stored.error)return proFail(503,'No se pudo guardar el archivo. Reintente: no se duplicará.');
   const ins=await a.db.from('pro_lead_files').insert({owner_id:owner,id:meta.id,kind:meta.kind,lead_id:meta.leadId,manual_id:meta.kind==='manual'?meta.leadId:null,request_id:meta.kind==='request'?meta.leadId:null,purpose:meta.purpose,name,mime_type:sniffed.mimeType,size_bytes:sniffed.bytes.length,sha256:digest(sniffed.bytes),object_path:path});
   if(ins.error&&ins.error.code!=='23505')await removeRefused(a.db,bucket,{path,created:true},ins.error,{table:'pro_lead_files',column:'object_path'});
   if(ins.error&&ins.error.code!=='23505')return proFail(503,'No se pudo guardar el archivo. Reintente: no se duplicará.');
  }
  return Response.json(view(meta.kind,meta.leadId,await list(a.db,owner,meta.leadId)),{headers});
 }catch{return proFail(503,'No se pudo comprobar el guardado. Reintente: no se duplicará.');}
}
