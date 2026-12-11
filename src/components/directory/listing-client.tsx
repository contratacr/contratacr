'use client';
import { withBar } from "@/components/layout/tap-feedback";
import {rutaConIdioma} from '@/lib/prefijo-de-idioma';
import {useEffect} from 'react';
import {useRouter} from 'next/navigation';
import {esNavegadorAutomatizado} from '@/lib/analytics/trafico-automatizado';
import {ListingSaveButton} from '@/components/directory/listing-save-button';
import {VehicleListingPage} from '@/components/directory/vehicle-listing-page';
import {PropertyListingPage} from '@/components/directory/property-listing-page';
import type {DeclaredFinancing,PublicListing} from '@/lib/directory/listing-public';

// Multivertical V4/R1: client bridge so the server page can hand callbacks to the detail components. Both actions go to
// «<url>/solicitar?accion=interes|prueba|visita» (V5 request form, listing-request-page.tsx). Shared by /vehiculos/v/[slug]
// and /inmuebles/i/[slug].
export function ListingClient({listing,locale,path,financing}:{listing:PublicListing;locale:string;path:string;financing:DeclaredFinancing|null}){
 const router=useRouter();
 const go=(action:'interes'|'prueba'|'visita')=>router.push(withBar(`${path}/solicitar?accion=${action}`));
 const reportHref=rutaConIdioma(locale,`/ayuda?tema=reportar-anuncio&codigo=${listing.code}`);
 // V7: one view per page load from a real browser (the route also refuses bots and counts once per device and day).
 useEffect(()=>{if(esNavegadorAutomatizado())return;void fetch(`/api/anuncios/${encodeURIComponent(listing.code)}/vista`,{method:'POST'}).catch(()=>{});},[listing.code]);
 const saveSlot=<ListingSaveButton code={listing.code} locale={locale} path={path}/>;
 return listing.vertical==='vehiculos'
  ?<VehicleListingPage listing={listing} locale={locale} financing={financing} reportHref={reportHref} saveSlot={saveSlot} onInterest={()=>go('interes')} onScheduleTestDrive={()=>go('prueba')}/>
  :<PropertyListingPage listing={listing} locale={locale} reportHref={reportHref} saveSlot={saveSlot} onInterest={()=>go('interes')} onScheduleVisit={()=>go('visita')}/>;
}
