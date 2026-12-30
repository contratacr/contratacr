'use client';
import type {ReactNode} from 'react';
import {useLocale} from 'next-intl';
import {useAuth} from '@/hooks/use-auth';
import {Button} from '@/components/ui/button';
import {isProInternalTester} from '@/lib/pro/coming-soon';
import {proModuleVisible,type ProHiddenModule} from '@/lib/pro/hidden-modules';
import {navigatePro} from '@/lib/pro/navigation';

type Copy={es:string;en:string};

/** null while the session loads; true only for internal test accounts (see lib/pro/coming-soon.ts). */
export function useProInternalTester():boolean|null{
 const {user,loading}=useAuth();
 return loading?null:isProInternalTester(user?.email);
}

/** Whether a hidden part (hidden-modules.ts) is offered on screen: its switch is on, or this is an internal test account. */
export function useProModuleShown(module:ProHiddenModule):boolean{
 const tester=useProInternalTester();
 return tester===true||proModuleVisible(module);
}

/** What does not work for real accounts yet: only the internal test accounts see `children`. Everyone else gets `fallback` (what does
 * work here), or nothing: no notice promises it (owner 2026-12-29). `feature` names it in the code. */
export function ComingSoonGate({children,fallback=null}:{children:ReactNode;fallback?:ReactNode;feature:string}){
 const tester=useProInternalTester();
 if(tester===null)return null;
 return <>{tester?children:fallback}</>;
}

/** The screen of a hidden part, opened by an old address. */
export function ProNotAvailable({text}:{text?:Copy}){
 const en=useLocale()==='en';
 return <div data-pro-not-available className="space-y-4 py-2"><p className="break-words text-[15px] leading-6 text-[#52627a]">{text?(en?text.en:text.es):(en?'This section is not available.':'Esta sección no está disponible.')}</p>
  <Button type="button" variant="secondary" onClick={()=>navigatePro('pro_tools')}>{en?'Go to My business':'Ir a Mi negocio'}</Button></div>;
}

/** Opens WhatsApp with a ready message; the person chooses the contact. Works today, without any provider. */
export function WhatsAppShare({text,label}:{text:string;label?:Copy}){
 const en=useLocale()==='en';
 return <a data-whatsapp-share href={'https://wa.me/?text='+encodeURIComponent(text)} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center justify-center rounded-full border border-[#d7e1ea] bg-white px-4 text-sm font-semibold text-[#007aa0] hover:bg-[#f3f8fb]">{label?(en?label.en:label.es):(en?'Send by WhatsApp':'Enviar por WhatsApp')}</a>;
}
