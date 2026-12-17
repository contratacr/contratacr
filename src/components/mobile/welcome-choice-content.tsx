"use client";

import { BriefcaseBusiness, UserRoundSearch } from "lucide-react";

// "business" stays in the type for stored first-run state: its old /registro/empresa route now redirects to the
// professional form with the business-name field focused.
export type WelcomeRole = "client" | "professional" | "business";

// Also rendered before hydration: first paint and interactive welcome match.
// One registration (owner 2026-12-16): «Ofrezco servicios» / «Busco servicios» in the person's words, no «Profesional» /
// «Cliente» label and no second question; a business is found and claimed from the professional form.
// prepaint (layout.tsx, hidden copy in every page's HTML): the title is a <p> styled the same, so a page keeps exactly one h1.
export function WelcomeChoiceContent({english=false,onChoose,onLogin,titleId,prepaint=false}:{english?:boolean;onChoose?:(role:WelcomeRole)=>void;onLogin?:()=>void;titleId?:string;prepaint?:boolean}) {
  const Titulo=prepaint?"p":"h1";
  return <div className="w-full max-w-2xl">
    <div className="mb-8 text-center">
      <p className="mb-1.5 text-[15px] font-semibold text-[#009FD9]">{english?"Welcome to ContrataCR":"Le damos la bienvenida a ContrataCR"}</p>
      <Titulo id={titleId} className="text-[1.75rem] font-extrabold leading-tight tracking-tight text-[#162543] sm:text-4xl">{english?"How do you want to start?":"¿Cómo quiere empezar?"}</Titulo>
    </div>
    <div className="grid grid-cols-2 gap-3 sm:gap-6">
      {([{role:"professional",Icon:BriefcaseBusiness,title:english?"Offer services":"Ofrezco servicios",mosaic:"ccr-mosaico-pro"},{role:"client",Icon:UserRoundSearch,title:english?"Find services":"Busco servicios",mosaic:"ccr-mosaico-cliente"}] as const).map(({role,Icon,title,mosaic})=><button key={role} type="button" data-welcome-role={role} onClick={()=>onChoose?.(role)} tabIndex={onChoose?0:-1} className="ccr-tarjeta-rol group focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#009FD9]/35">
        <span className={`ccr-tarjeta-rol-mosaico ${mosaic}`} aria-hidden="true"><Icon className="h-16 w-16 text-[#162543] sm:h-24 sm:w-24" strokeWidth={1.4}/></span>
        <span className="mt-4 block text-center text-[17px] font-bold leading-tight text-[#162543] sm:text-[22px]">{title}</span>
      </button>)}
    </div>
    <p className="mx-auto mt-6 max-w-md text-center text-[13px] leading-relaxed text-[#8a94a6] sm:text-sm">{english?"It’s free and takes less than 2 minutes.":"Es gratis y toma menos de 2 minutos."}</p>
    <p className="mt-6 text-center text-sm text-[#6b7280]">{english?"Already have an account?":"¿Ya tiene cuenta?"} <button type="button" onClick={onLogin} tabIndex={onLogin?0:-1} className="min-h-11 font-semibold text-[#009FD9] hover:underline">{english?"Log in":"Inicie sesión"}</button></p>
  </div>;
}
