"use client";
import { useCallback,useState } from "react";
import { useLocale,useTranslations } from "next-intl";
import { Skeleton } from "@/components/ui/content-loading";
import { useAuth } from "@/hooks/use-auth";
import { useAppDialog } from "@/hooks/use-app-dialog";
import { useCachedResource } from "@/hooks/use-cached-resource";
// Mientras se consulta, la forma compacta de la sección (título y una decisión);
// si al final no hay decisiones, la sección no se muestra.
export function ModerationDecisionsSkeleton(){
 return <div role="status" aria-busy="true" className="ccr-delayed-loading my-4 space-y-3 rounded-xl border p-4"><Skeleton className="h-5 w-40 rounded-full" immediate/><div className="space-y-2 border-t pt-3"><Skeleton className="h-3.5 w-5/6 rounded-full" immediate/><Skeleton className="h-3 w-20 rounded-full" immediate/><Skeleton className="h-11 w-36 rounded-xl" immediate/></div></div>;
}
type Decision={id:string;decision_reason:string;status:string;appealed_at:string|null;created_at:string};
export function ModerationDecisions(){
 const locale=useLocale(),t=useTranslations("moderation");
 const {user}=useAuth();
 const {confirm,dialogNode}=useAppDialog();
 const [error,setError]=useState(""),[busy,setBusy]=useState(false);
 // CARGA UNA SOLA VEZ (Carga inmediata, 2026-11-30): las decisiones viven en la caché del panel. El esqueleto sale solo la
 // primera vez; volver a Soporte pinta lo guardado de una y la consulta de fondo solo lo actualiza.
 const cargar=useCallback(async(signal?:AbortSignal)=>{try{const r=await fetch("/api/moderation/decisions",{cache:"no-store",signal});if(!r.ok)throw Error(t("loadError"));const d=await r.json();setError("");return (d.rows??[]) as Decision[];}catch(e){if(!signal?.aborted)setError(e instanceof Error?e.message:t("loadError"));throw e;}},[t]);
 const {data:cached,loading,setData:setRows}=useCachedResource<Decision[]|null>(user?`moderation:decisions:${user.id}`:null,cargar,null);
 const rows=loading?null:cached;
 async function appeal(d:Decision){
  // Corto: se vuelve a preguntar con lo ya escrito, en vez de cerrar sin decir nada.
  let reason="",short=false;
  do{
   const answer=await confirm({title:t("requestReview"),detail:short?(locale==="en"?"Write at least 15 characters.":"Escriba al menos 15 caracteres."):undefined,input:{label:t("appealPrompt"),defaultValue:reason},confirmLabel:locale==="en"?"Send":"Enviar"});
   if(!answer.confirmed)return;
   reason=(answer.value??"").slice(0,1000);short=reason.length<15;
  }while(short);
  setBusy(true);setError("");try{const r=await fetch("/api/moderation/decisions",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({report:d.id,reason})});if(!r.ok)throw Error(t("appealError"));setRows(current=>(current??[]).map(v=>v.id===d.id?{...v,appealed_at:new Date().toISOString(),status:"open"}:v));}catch(e){setError(e instanceof Error?e.message:"Error");}finally{setBusy(false);}
 }
 if(!user)return null;
 if(!error&&rows===null)return <ModerationDecisionsSkeleton/>;
 if(!error&&(rows===null||rows.length===0))return null;
 return <section className="my-4 space-y-3 rounded-xl border p-4"><h2 className="font-bold">{t("decisionsTitle")}</h2>{error&&<p role="alert">{error}</p>}{rows?.map(d=><article key={d.id} className="space-y-2 border-t pt-3"><p className="whitespace-pre-wrap break-words text-sm">{d.decision_reason}</p><p className="text-xs">{new Date(d.created_at).toLocaleDateString(locale)}</p>{d.status==="resolved"&&!d.appealed_at?<button className="rounded-xl border p-3 text-sm" disabled={busy} onClick={()=>void appeal(d)}>{t("requestReview")}</button>:<p className="text-sm">{t("followSupport")}</p>}</article>)}{dialogNode}</section>;
}
