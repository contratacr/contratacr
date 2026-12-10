'use client';
import {useCallback,useEffect,useRef,useState,type FormEvent} from 'react';
import {useLocale} from 'next-intl';
import {Button} from '@/components/ui/button';
import {useAppDialog} from '@/hooks/use-app-dialog';
import {PanelListSkeleton} from '@/components/ui/content-loading';
import type {CredentialStatus} from '@/lib/pro/integrations/hacienda/credentials-crypto';

/**
 * 2026-12-10: Empresa › Integraciones › Hacienda. Each business enters its OWN ATV API user/password and «llave
 * criptográfica» (.p12 + PIN) per environment. The server opens the .p12 with the PIN before saving and keeps
 * everything encrypted; this screen only ever receives the status (cédula and expiry of the certificate).
 */
type Environment='sandbox'|'production';
type Read={credentials:Record<Environment,CredentialStatus|null>;keyConfigured:boolean;productionAllowed:boolean};
const api='/api/pro/integrations/hacienda-credentials',field='mt-1 block min-h-11 w-full min-w-0 rounded-xl border border-[#d7e1ea] bg-white px-3 text-base font-normal';
/** 3101123456 → 3-101-123456 · 102340567 → 1-0234-0567 (same rule as credentials-crypto.ts formatCedula). */
const formatCedula=(digits:string)=>/^\d{10}$/.test(digits)?`${digits[0]}-${digits.slice(1,4)}-${digits.slice(4)}`:/^\d{9}$/.test(digits)?`${digits[0]}-${digits.slice(1,5)}-${digits.slice(5)}`:digits;
function toBase64(buffer:ArrayBuffer){const bytes=new Uint8Array(buffer);let text='';for(let i=0;i<bytes.length;i+=0x8000)text+=String.fromCharCode(...bytes.subarray(i,i+0x8000));return btoa(text);}
export function HaciendaCredentialsPanel({onChanged}:{onChanged?:()=>void}){
 const en=useLocale()==='en',t=useCallback((es:string,english:string)=>en?english:es,[en]),{confirm,dialogNode}=useAppDialog();
 const [data,setData]=useState<Read|null>(null),[loadError,setLoadError]=useState<'denied'|'failed'|null>(null);
 const [environment,setEnvironment]=useState<Environment>('sandbox'),[username,setUsername]=useState(''),[password,setPassword]=useState(''),[pin,setPin]=useState(''),[file,setFile]=useState<File|null>(null);
 const [busy,setBusy]=useState<'save'|'delete'|null>(null),[error,setError]=useState(''),[notice,setNotice]=useState(''),[fileKey,setFileKey]=useState(0);
 const seq=useRef(0);
 const load=useCallback(async()=>{const n=++seq.current;setLoadError(null);try{const response=await fetch(api,{cache:'no-store'});if(response.status===403){if(n===seq.current)setLoadError('denied');return;}if(!response.ok)throw Error();const body=await response.json() as Read;if(n===seq.current)setData(body);}catch{if(n===seq.current)setLoadError('failed');}},[]);
 const invalidate=useCallback(()=>{seq.current++;},[]);
 useEffect(()=>{const timer=setTimeout(()=>void load(),0);return()=>{clearTimeout(timer);invalidate();};},[load,invalidate]);
 const envLabel=(value:Environment)=>value==='sandbox'?t('Pruebas','Testing'):t('Producción','Production');
 const date=(value:string|null)=>value?new Date(value).toLocaleDateString(en?'en-US':'es-CR',{timeZone:'America/Costa_Rica',day:'numeric',month:'long',year:'numeric'}):'';
 const statusText=(row:CredentialStatus|null)=>{
  if(!row)return t('Sin credenciales','No credentials');
  const parts=[t('Configurado','Configured')];
  if(row.certificateIdNumber)parts.push(t('cédula ','ID ')+formatCedula(row.certificateIdNumber));
  if(row.certificateExpiresAt)parts.push(t('vence el ','expires on ')+date(row.certificateExpiresAt));
  return parts.join(' · ');
 };
 async function send(payload:Record<string,unknown>){
  const response=await fetch(api,{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({...payload,actionId:crypto.randomUUID()})});
  const body=await response.json().catch(()=>({})) as {error?:string;reason?:string};
  if(!response.ok){
   const english:Record<string,string>={pro_role:'Only the company owner or an Administrator can see or change the Hacienda credentials.',production_refused:'Production is not enabled on this server.',credentials_key_missing:'The server cannot store credentials safely yet (its encryption key is missing). Please contact ContrataCR support.',username_environment:'That API user belongs to the other environment. Use the ATV user of the environment you chose.',p12_size:'The cryptographic key must be the .p12 file you downloaded from ATV (up to 64 KB).',p12_invalid:'The .p12 file could not be opened with that PIN. Check the file and the PIN.'};
   throw Error(en?english[body.reason??'']??'Could not save. Check the details and try again.':body.error??'No se pudo guardar. Revise los datos e inténtelo de nuevo.');
  }
  return body;
 }
 async function submit(event:FormEvent){
  event.preventDefault();setError('');setNotice('');
  if(!file){setError(t('Elija el archivo .p12 de su llave criptográfica.','Choose the .p12 file of your cryptographic key.'));return;}
  if(file.size>65536){setError(t('El archivo .p12 no puede pasar de 64 KB.','The .p12 file cannot exceed 64 KB.'));return;}
  setBusy('save');
  try{
   const p12Base64=toBase64(await file.arrayBuffer());
   await send({action:'save',environment,username:username.trim(),password,pin,p12Base64});
   setPassword('');setPin('');setFile(null);setFileKey(key=>key+1);
   setNotice(t('Credenciales guardadas y verificadas: la llave abrió con su PIN.','Credentials saved and verified: the key opened with its PIN.'));
   await load();onChanged?.();
  }catch(cause){setError(cause instanceof Error?cause.message:t('No se pudo guardar.','Could not save.'));}
  finally{setBusy(null);}
 }
 async function remove(value:Environment){
  const answer=await confirm({title:t('¿Quitar las credenciales?','Remove the credentials?'),description:t(`Se borran el usuario, la contraseña, la llave y el PIN de ${envLabel(value)}. Para volver a emitir en ese ambiente tendrá que ingresarlos de nuevo.`,`The user, password, key and PIN for ${envLabel(value)} are deleted. To issue in that environment again you will have to enter them again.`),confirmLabel:t('Quitar credenciales','Remove credentials'),tone:'danger'});
  if(!answer.confirmed)return;
  setBusy('delete');setError('');setNotice('');
  try{await send({action:'delete',environment:value});setNotice(t('Credenciales quitadas.','Credentials removed.'));await load();onChanged?.();}
  catch(cause){setError(cause instanceof Error?cause.message:t('No se pudo quitar.','Could not remove.'));}
  finally{setBusy(null);}
 }
 if(loadError==='denied')return <p data-hacienda-credentials="denied" className="rounded-xl bg-[#f7f9fc] p-3 text-sm text-[#52627a]">{t('Solo el dueño de la empresa o un Administrador puede ver y cambiar las credenciales de Hacienda.','Only the company owner or an Administrator can see and change the Hacienda credentials.')}</p>;
 if(loadError==='failed'&&!data)return <div role="alert" className="space-y-2 text-sm"><p>{t('No se pudieron cargar las credenciales de Hacienda.','Could not load the Hacienda credentials.')}</p><Button type="button" variant="secondary" onClick={()=>void load()}>{t('Reintentar','Retry')}</Button></div>;
 if(!data)return <PanelListSkeleton compacto rows={2} />;
 const productionAllowed=data.productionAllowed;
 return <div data-hacienda-credentials className="min-w-0 space-y-3 rounded-xl bg-[#f7f9fc] p-3">
  <div className="min-w-0"><p className="text-sm font-bold">{t('Credenciales de Hacienda de su empresa','Your company\'s Hacienda credentials')}</p>
   <p className="text-sm text-[#52627a]">{t('Sus comprobantes se envían a Hacienda a nombre de su empresa, con su propio usuario de la API y su llave criptográfica. Se guardan cifrados y nadie puede volver a verlos.','Your documents are sent to Hacienda on behalf of your company, with your own API user and cryptographic key. They are stored encrypted and nobody can see them again.')}</p>
   <p className="text-xs text-[#52627a]">{t('Dónde obtenerlas: en el ATV, en Comprobantes electrónicos › Generar llave criptográfica (descarga el archivo .p12 y define su PIN) y Comprobantes electrónicos › Generar usuario y contraseña de API.','Where to get them: in ATV, under Comprobantes electrónicos › Generar llave criptográfica (downloads the .p12 file and sets its PIN) and Comprobantes electrónicos › Generar usuario y contraseña de API.')}</p></div>
  <ul className="space-y-1 text-sm">{(['sandbox','production'] as const).map(value=><li key={value} data-hacienda-credentials-status={value} data-configured={data.credentials[value]?'true':'false'} className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-lg bg-white px-3 py-2">
   <span className="min-w-0 break-words"><span className="font-semibold">{envLabel(value)}:</span> {statusText(data.credentials[value])}</span>
   {data.credentials[value]&&<Button type="button" variant="secondary" data-hacienda-credentials-delete={value} disabled={busy!==null} onClick={()=>void remove(value)}>{busy==='delete'?t('Quitando…','Removing…'):t('Quitar credenciales','Remove credentials')}</Button>}
  </li>)}</ul>
  {!data.keyConfigured&&<p role="status" data-hacienda-credentials-key="missing" className="text-sm text-[#7a4b00]">{t('El servidor todavía no puede guardar credenciales de forma segura (falta su llave de cifrado). Avise a soporte de ContrataCR.','The server cannot store credentials safely yet (its encryption key is missing). Please contact ContrataCR support.')}</p>}
  <form onSubmit={submit} className="grid min-w-0 gap-3 sm:grid-cols-2" autoComplete="off">
   <fieldset className="space-y-1 sm:col-span-2"><legend className="text-sm font-bold">{t('Ambiente','Environment')}</legend>
    <div className="flex flex-wrap gap-2">{(['sandbox','production'] as const).map(value=><label key={value} className={'flex min-h-11 items-center gap-2 rounded-xl border px-3 text-sm '+(environment===value?'border-[#008bb5] bg-[#eaf7fb] font-semibold':'border-[#d7e1ea] bg-white')}><input type="radio" name="hacienda-credentials-environment" data-hacienda-credentials-environment={value} checked={environment===value} disabled={busy!==null||value==='production'&&!productionAllowed} onChange={()=>setEnvironment(value)}/>{envLabel(value)}</label>)}</div>
    {!productionAllowed&&<p className="text-xs text-[#52627a]">{t('Producción no está disponible todavía en este servidor.','Production is not available on this server yet.')}</p>}</fieldset>
   <label className="block min-w-0 text-sm font-bold">{t('Usuario de la API (ATV)','API user (ATV)')}<input data-hacienda-credentials-field="username" value={username} onChange={event=>setUsername(event.target.value)} required minLength={3} maxLength={200} autoComplete="off" spellCheck={false} className={field} placeholder={environment==='sandbox'?'cpj-3-101-000000@stag.comprobanteselectronicos.go.cr':'cpj-3-101-000000@prod.comprobanteselectronicos.go.cr'}/></label>
   <label className="block min-w-0 text-sm font-bold">{t('Contraseña de la API','API password')}<input data-hacienda-credentials-field="password" type="password" value={password} onChange={event=>setPassword(event.target.value)} required maxLength={200} autoComplete="new-password" className={field}/></label>
   <label className="block min-w-0 text-sm font-bold">{t('Llave criptográfica (.p12)','Cryptographic key (.p12)')}<input key={fileKey} data-hacienda-credentials-field="p12" type="file" accept=".p12,.pfx,application/x-pkcs12" required onChange={event=>setFile(event.target.files?.[0]??null)} className={field+' py-2'}/></label>
   <label className="block min-w-0 text-sm font-bold">{t('PIN de la llave','Key PIN')}<input data-hacienda-credentials-field="pin" type="password" inputMode="numeric" value={pin} onChange={event=>setPin(event.target.value)} required maxLength={100} autoComplete="new-password" className={field}/></label>
   <div className="space-y-2 sm:col-span-2">
    {error&&<p role="alert" data-hacienda-credentials-error className="text-sm text-red-700">{error}</p>}
    {notice&&<p role="status" data-hacienda-credentials-notice className="text-sm text-green-800">{notice}</p>}
    <Button type="submit" data-hacienda-credentials-save disabled={busy!==null||!data.keyConfigured||environment==='production'&&!productionAllowed}>{busy==='save'?t('Verificando…','Verifying…'):t('Guardar y verificar','Save and verify')}</Button>
   </div>
  </form>
  {dialogNode}
 </div>;
}
