'use client';
import {useLayoutEffect,useRef,useId} from 'react';
import { AlCuerpo } from "@/components/ui/al-cuerpo";
import {useLocale} from 'next-intl';
import {ChevronRight,X} from 'lucide-react';
import {manageModalFocus} from '@/lib/modal-focus';
import {lockBodyScroll} from '@/lib/body-scroll-lock';
import {navigatePro} from '@/lib/pro/navigation';
import {proAssistantContext} from '@/lib/pro/assistant/section-context';
import {TOOLS_ROW} from '@/lib/pro/tools-catalog';
import {ROW_ICON} from '@/lib/visuals/row-icon';
import {ComingSoonGate} from '@/components/pro/coming-soon-gate';
import {ChatCompacto} from '@/components/asistente/chat-compacto';
import {AssistantMark} from './assistant-mark';
import {AgarreDeHoja,useArrastrarParaCerrar} from '@/lib/ui/hoja-arrastrable';

/**
 * The assistant's panel (loaded only when opened): a bottom sheet on the phone, a side panel on larger screens. It knows
 * the section the person is in: what the screen is for, the screens it can open for them, and phrases it can turn into
 * changes. Esc, the X and the backdrop close it; focus stays inside and goes back to what opened it.
 */
export default function ProAssistantSheet({tab,onClose}:{tab:string;onClose:()=>void}){
 const en=useLocale()==='en',t=(es:string,english:string)=>en?english:es;
 const context=proAssistantContext(tab,en),dialog=useRef<HTMLDivElement>(null),closeRef=useRef(onClose),titleId=useId();
 useLayoutEffect(()=>{closeRef.current=onClose;},[onClose]);
 // Movimiento fase 2: en el teléfono sube con la curva de iOS y se cierra arrastrándola hacia abajo desde la cabecera.
 const arrastrar=useArrastrarParaCerrar({cerrar:()=>closeRef.current(),media:'(max-width: 639px)'});
 useLayoutEffect(()=>{
  const node=dialog.current;if(!node)return;
  const unlock=lockBodyScroll(),restore=manageModalFocus(node,()=>closeRef.current());
  return()=>{restore();unlock();};
 },[]);
 return <AlCuerpo><div data-pro-assistant-sheet className="fixed inset-0 z-[120]">
  <div aria-hidden="true" onMouseDown={onClose} className="ccr-hoja-velo absolute inset-0 bg-[#071426]/40"/>
  <div ref={dialog} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} onPointerDown={arrastrar}
   className="ccr-hoja absolute inset-x-0 bottom-0 flex max-h-[min(90dvh,var(--app-visual-viewport-height,100dvh))] min-w-0 flex-col overflow-hidden rounded-t-3xl bg-white text-[#162543] shadow-[0_-18px_60px_-20px_rgba(4,37,77,0.6)] outline-none sm:inset-y-0 sm:left-auto sm:right-0 sm:max-h-none sm:w-[440px] sm:max-w-full sm:rounded-none">
   <AgarreDeHoja className="sm:hidden"/>
   <header className="flex shrink-0 items-center gap-3 border-b border-[#e5e7eb] px-4 py-3 max-sm:touch-none max-sm:pt-5">
    <span aria-hidden className={ROW_ICON}><AssistantMark/></span>
    <div className="min-w-0 flex-1"><h2 id={titleId} className="break-words text-lg font-extrabold">{t('Asistente de Mi negocio','My business assistant')}</h2>
     <p data-pro-assistant-context={context.key} className="break-words text-sm text-[#52627a]">{t('Usted está en: ','You are in: ')}{context.title}</p></div>
    <button type="button" data-pro-assistant-close onClick={onClose} aria-label={t('Cerrar el asistente','Close the assistant')} className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-[#162543] hover:bg-[#f1f5f9]"><X aria-hidden className="h-5 w-5"/></button>
   </header>
   <div className="min-h-0 flex-1 space-y-5 overflow-y-auto overflow-x-hidden px-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))] pt-4">
    <p className="break-words text-[15px] leading-6 text-[#38485f]">{context.explain}</p>
    <nav aria-label={t('Pantallas que puedo abrir','Screens I can open')} className="grid min-w-0 gap-2.5">
     {context.actions.map(action=><button key={action.label} type="button" data-pro-assistant-go={action.tab} onClick={()=>{onClose();navigatePro(action.tab,action.params);}} className={TOOLS_ROW}>
      <span className="min-w-0 flex-1 break-words">{action.label}</span><ChevronRight aria-hidden className="h-4 w-4 shrink-0 text-[#b6c4d4]"/></button>)}
    </nav>
    <section aria-label={t('Pídale al asistente','Ask the assistant')} className="min-w-0 border-t border-[#eef2f6] pt-4">
     {/* El asistente de Mi negocio: mismo motor (/api/asistente) que el público, con contexto «negocio» y su propia conversación. */}
     <ComingSoonGate feature="pro-assistant" title={{es:'Asistente de Mi negocio',en:'My business assistant'}} text={{es:'Muy pronto podrá escribir o dictar sus avances y el asistente le propondrá los cambios en su panel. Mientras tanto, anote en cada proyecto como siempre.',en:'Soon you will be able to write or dictate your updates and the assistant will propose the changes in your panel. Meanwhile, add notes to each project as usual.'}}>
      <ChatCompacto onNavigate={onClose}/>
     </ComingSoonGate>
    </section>
   </div>
  </div>
 </div></AlCuerpo>;
}
