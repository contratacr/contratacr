import {z} from 'zod';
import {proComingSoon} from '@/lib/pro/coming-soon-server';
import {proAccountRateLimit,proActor,proBoundedJson,proFail,proQuery,proRouteHeaders as headers,proSameOrigin} from '@/lib/pro/route-common';
import {proWorkspaceMember} from '@/lib/pro/workspace-user';
import {productionAllowed} from '@/lib/pro/integrations/server';
import {CredentialsDbError,credentialsOverview,deleteCredentials,saveCredentials} from '@/lib/pro/integrations/hacienda/credentials';
import {CredentialsKeyMissing,credentialsKeyPresent} from '@/lib/pro/integrations/hacienda/credentials-crypto';
import {P12Error} from '@/lib/pro/integrations/hacienda/pkcs12';
import {PRO_ENABLED} from '@/lib/pro/enabled';

// 2026-12-10: Empresa › Integraciones › Hacienda: each business's OWN ATV API user/password and «llave criptográfica»
// (.p12 + PIN) per environment. GET: status only (configured, certificate cédula and expiry, updated at), never a
// secret. POST save: opens the .p12 with the PIN (it must hold a key and its certificate, not expired), encrypts
// password/.p12/PIN with PRO_HACIENDA_CREDENTIALS_KEY (AES-256-GCM) and replaces that environment's row. POST delete:
// removes them. Owner or Administrador only (the team gate maps /integrations to settings.write; this route narrows
// it). Same-origin writes, per-account rate limit, bounded JSON, strict Zod. Saving replaces the row, so repeating the
// same action is harmless; actionId is accepted for the client convention and nothing derived from a secret is stored.
// Writes are refused in the read-only public demo (src/lib/pro/demo.ts). Nothing here logs request bodies.
const environment=z.enum(['sandbox','production']);
const MAX_P12_BYTES=65536;
const saveSchema=z.object({action:z.literal('save'),actionId:z.string().uuid(),environment,username:z.string().trim().min(3).max(200),password:z.string().min(1).max(200),
 pin:z.string().min(1).max(100),p12Base64:z.string().min(100).max(Math.ceil(MAX_P12_BYTES/3)*4).regex(/^[A-Za-z0-9+/]+={0,2}$/)}).strict();
const deleteSchema=z.object({action:z.literal('delete'),actionId:z.string().uuid(),environment}).strict();
const mutationSchema=z.discriminatedUnion('action',[saveSchema,deleteSchema]);
const fail=(status:number,error:string,reason:string)=>Response.json({error,reason},{status,headers});
async function ownerOrAdmin(){const member=await proWorkspaceMember();return {allowed:!member||member.role==='admin',by:member?.memberId??null};}
const denied=()=>fail(403,'Solo el dueño de la empresa o un Administrador puede ver o cambiar las credenciales de Hacienda.','pro_role');
function dbFailure(error:unknown){
 if(error instanceof CredentialsDbError&&error.code==='42501')return fail(403,'Sin acceso.','forbidden');
 return proFail(503,'No se pudo completar la operación. Reintente.');
}
export async function GET(req:Request){
 if(!PRO_ENABLED)return new Response(null,{status:404,headers});
 try{
  const a=await proActor(req);if(a.error)return a.error;
  const raw=proQuery(req);if(!raw||Object.keys(raw).length)return proFail(400,'Consulta inválida.');
  if(!(await ownerOrAdmin()).allowed)return denied();
  return Response.json({credentials:await credentialsOverview(a.db,a.user.id),keyConfigured:credentialsKeyPresent(),productionAllowed:productionAllowed()},{headers});
 }catch(error){return dbFailure(error);}
}
export async function POST(req:Request){
 if(!PRO_ENABLED)return new Response(null,{status:404,headers});
 if(!proSameOrigin(req))return proFail(403,'Origen no autorizado.');
 try{
  const a=await proActor(req);if(a.error)return a.error;
  const role=await ownerOrAdmin();if(!role.allowed)return denied();
  const limited=await proAccountRateLimit('hacienda-credentials',a.user.id,10,60000);if(limited)return limited;
  let raw:unknown;try{raw=await proBoundedJson(req,131072);}catch(cause){return proFail(cause instanceof RangeError?413:400,'Revise los datos.');}
  const parsed=mutationSchema.safeParse(raw);
  if(!parsed.success)return fail(400,'Revise los datos: usuario, contraseña, llave criptográfica (.p12 de hasta 64 KB) y PIN.','invalid');
  const body=parsed.data;
  // Removing is always allowed (also production credentials stored before the production flag was turned off).
  if(body.action!=='delete'){const soon=await proComingSoon(a.db,a.user);if(soon)return soon;}
  if(body.action==='delete')return Response.json({credentials:await deleteCredentials(a.db,a.user.id,body.environment)},{headers});
  if(body.environment==='production'&&!productionAllowed())return fail(403,'Producción no está habilitada en este servidor.','production_refused');
  if(!credentialsKeyPresent())return fail(503,'El servidor todavía no puede guardar credenciales de forma segura (falta su llave de cifrado). Avise a soporte de ContrataCR.','credentials_key_missing');
  // ATV API users name their environment: …@stag.comprobanteselectronicos.go.cr (pruebas) or …@prod.… (producción).
  if(body.environment==='sandbox'&&/@prod\./i.test(body.username)||body.environment==='production'&&/@stag\./i.test(body.username))
   return fail(400,body.environment==='sandbox'?'Ese usuario es de producción. Para «Pruebas» use el usuario de pruebas del ATV.':'Ese usuario es de pruebas. Para «Producción» use el usuario de producción del ATV.','username_environment');
  const p12=Buffer.from(body.p12Base64,'base64');
  if(p12.length<100||p12.length>MAX_P12_BYTES)return fail(400,'La llave criptográfica debe ser el archivo .p12 que descargó del ATV (hasta 64 KB).','p12_size');
  const by=role.by??a.user.id;
  const saved=await saveCredentials(a.db,a.user.id,by,{environment:body.environment,username:body.username,password:body.password,p12,pin:body.pin});
  return Response.json(saved,{headers});
 }catch(error){
  if(error instanceof P12Error)return fail(400,error.message,'p12_invalid');
  if(error instanceof CredentialsKeyMissing)return fail(503,'El servidor todavía no puede guardar credenciales de forma segura (falta su llave de cifrado). Avise a soporte de ContrataCR.','credentials_key_missing');
  return dbFailure(error);
 }
}
