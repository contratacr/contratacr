import {getLocale} from 'next-intl/server';
import {DirectoryShell} from '@/components/directory/directory-shell';
import {Skeleton} from '@/components/ui/content-loading';

// Tap on a business (results, map card, similar places): the page shape shows AT ONCE while the server reads the place
// (owner 2026-12-09, «abrir un negocio tarda demasiado»). Same chrome as the page (DirectoryShell, the phone bar with
// back and «…»), the identity card, the chips, the section bar and the sections; from lg the side card. The bones wait
// 250 ms before showing (Skeleton's ccr-delayed-loading), so a fast answer shows no skeleton at all.
export default async function Loading(){
 const en=(await getLocale())==='en';
 const bar=en?'Business':'Negocio';
 return <DirectoryShell section={{title:bar,menu:true,centrado:true}}>
  <main aria-busy="true" role="status" aria-label={en?'Loading':'Cargando'} className="mx-auto max-w-7xl px-4 pb-8 pt-4 sm:px-6 lg:px-8 lg:pt-8" data-place-loading>
   <Skeleton className="mb-4 hidden h-4 w-56 rounded-full sm:block"/>
   <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_352px]">
    <div className="min-w-0">
     <div className="mb-6 rounded-2xl border border-[#e5e7eb] bg-white px-4 pb-4 pt-3.5 shadow-sm sm:p-6">
      <div className="flex items-center gap-3 sm:gap-5">
       <Skeleton className="h-16 w-16 shrink-0 rounded-full sm:h-[88px] sm:w-[88px]"/>
       <div className="min-w-0 flex-1 space-y-2.5">
        <Skeleton className="h-6 w-56 max-w-full rounded-full"/>
        <Skeleton className="h-4 w-40 max-w-full rounded-full"/>
        <Skeleton className="h-4 w-32 max-w-full rounded-full"/>
       </div>
      </div>
      <div className="mt-4 flex gap-2 lg:hidden">{[0,1,2].map(i=><Skeleton key={i} className="h-10 w-28 shrink-0 rounded-full"/>)}</div>
     </div>
     <div className="-mx-4 flex gap-5 border-b border-[#e5e9ee] px-4 py-4 sm:-mx-6 sm:px-6 lg:mx-0 lg:px-0">{[0,1,2].map(i=><Skeleton key={i} className="h-4 w-24 rounded-full"/>)}</div>
     <div className="space-y-3 pt-6">
      <Skeleton className="h-6 w-40 rounded-full"/>
      <div className="grid grid-cols-3 gap-4 sm:grid-cols-4">{[0,1,2,3,4,5].map(i=><div key={i} className="flex flex-col items-center gap-2"><Skeleton className="h-12 w-12 rounded-full"/><Skeleton className="h-3 w-16 rounded-full"/></div>)}</div>
      <Skeleton className="mt-6 h-48 w-full rounded-2xl"/>
     </div>
    </div>
    <div className="min-w-0 max-lg:hidden">
     <div className="space-y-3 rounded-2xl border border-[#e5e7eb] bg-white p-5 shadow-sm">
      <Skeleton className="h-5 w-48 rounded-full"/><Skeleton className="h-12 w-full rounded-full"/><Skeleton className="h-12 w-full rounded-full"/>
     </div>
    </div>
   </div>
  </main>
 </DirectoryShell>;
}
