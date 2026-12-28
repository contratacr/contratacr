"use client";
import type { ReactNode } from "react";
import { ContactAvailabilityProvider, ContactSkeletonProvider, ResolvedContactAvailabilityProvider, useProfesionalConApp, type InitialAvailability } from "@/hooks/use-profesional-con-app";
import { useLocale } from "next-intl";
import { Skeleton } from "@/components/ui/content-loading";
/** `square`: Promociones rows carry the offer photo (rounded square); Empleos and Solicitudes a circle. */
export function MarketplaceRowSkeleton({square=false}:{square?:boolean}={}){
  return <div aria-hidden className="flex gap-2.5 border-b border-[#e5e7eb] bg-white px-3 py-3 sm:gap-3 sm:px-4"><Skeleton immediate className={`h-11 w-11 shrink-0 sm:h-12 sm:w-12 ${square?"rounded-xl":"rounded-full"}`}/><div className="min-w-0 flex-1 space-y-2"><Skeleton immediate className="h-5 w-4/5 rounded"/><Skeleton immediate className="h-4 w-3/5 rounded"/><Skeleton immediate className="h-4 w-1/2 rounded"/><Skeleton immediate className="h-3 w-1/3 rounded"/></div></div>;
}
export function MarketplaceFeedFeedback({feed:{enabled,loading,showSkeleton,error,sentinel,retry,hasMore}}:{feed:{enabled:boolean;loading:boolean;showSkeleton:boolean;error:boolean;hasMore:boolean;sentinel:(node:HTMLDivElement|null)=>void;retry:()=>void}}){
  const en=useLocale()==="en";
  if(!enabled)return null;
  return <div ref={sentinel} data-marketplace-sentinel data-marketplace-has-more={hasMore?"":undefined} className="min-h-px">
    {loading&&showSkeleton&&<div role="status" aria-busy="true" aria-label={en?"Loading more results":"Cargando más resultados"} data-marketplace-skeleton><MarketplaceRowSkeleton/><MarketplaceRowSkeleton/></div>}
    {error&&<div className="bg-white px-4 py-6 text-center"><p className="text-sm text-[#68778d]">{en?"We could not load the results.":"No pudimos cargar los resultados."}</p><button type="button" onClick={retry} className="mt-3 rounded-full border border-[#b9d9e8] px-5 py-2 text-sm font-bold text-[#007fae]">{en?"Try again":"Reintentar"}</button></div>}
  </div>;
}

/** A desktop preview shares the resolved channel with its CTA. The publication itself is already here with its row, so it
 * paints at once; only its message button waits for the channel, as a pill of its own size (owner 2026-12-22). */
export function MarketplaceContactBoundary({enabled,snapshot,professionalId,children}:{enabled:boolean;snapshot?:InitialAvailability;professionalId:string;children:ReactNode}){
  if(!enabled)return children;
  return <ContactAvailabilityProvider {...(snapshot??{viewerId:"",values:{},resolvedAt:0})} publication><ResolvedPreview professionalId={professionalId}>{children}</ResolvedPreview></ContactAvailabilityProvider>;
}
function ResolvedPreview({professionalId,children}:{professionalId:string;children:ReactNode}){
  const channel=useProfesionalConApp(professionalId,true,true);
  return <ContactSkeletonProvider activo={channel===null}><ResolvedContactAvailabilityProvider professionalId={professionalId} value={channel}>{children}</ResolvedContactAvailabilityProvider></ContactSkeletonProvider>;
}
