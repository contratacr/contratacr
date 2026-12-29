'use client';
import {createContext,useContext,type ReactNode} from 'react';
import {ArrowLeft} from 'lucide-react';
import {CABECERA_BOTON,CABECERA_GLIFO} from '@/components/layout/cabecera';
/** True for a page drawn inside the panel of «Mi negocio», which already has the header, the title, the menu and the way back. */
export const EnPanelDeNegocio=createContext(false);
/** A page under /dashboard/pro: only its content inside the panel; with its own title and way back when it is alone (a session without Pro). */
export function PaginaDeNegocio({titulo,volver,ancho='max-w-4xl',children,...datos}:{titulo?:string;volver?:{href:string;texto:string};ancho?:string;children:ReactNode}&{[dato:`data-${string}`]:string|boolean}){
 const dentro=useContext(EnPanelDeNegocio);
 if(dentro)return <div {...datos} className="min-w-0 space-y-4 text-[#162543]">{children}</div>;
 return <main id="contenido" {...datos} className={`mx-auto w-full ${ancho} min-w-0 space-y-4 px-4 py-6 text-[#162543] sm:py-10`}>
  {volver&&<a href={volver.href} data-pro-back aria-label={volver.texto} className={CABECERA_BOTON+' -ml-2'}><ArrowLeft className={CABECERA_GLIFO} aria-hidden/></a>}
  {titulo&&<h1 className="break-words text-2xl font-bold">{titulo}</h1>}
  {children}
 </main>;
}
