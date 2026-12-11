'use client';
import type {ReactNode} from 'react';
import {useLocale} from 'next-intl';
import {useAuth} from '@/hooks/use-auth';
import {isProInternalTester} from '@/lib/pro/coming-soon';

type Copy={es:string;en:string};

/** null while the session loads; true only for internal test accounts (see lib/pro/coming-soon.ts). */
export function useProInternalTester():boolean|null{
 const {user,loading}=useAuth();
 return loading?null:isProInternalTester(user?.email);
}

/** The «Próximamente» notice: what is coming and, in `text`, what works meanwhile. */
export function ProComingSoon({feature,title,text,children}:{feature:string;title:Copy;text:Copy;children?:ReactNode}){
 const en=useLocale()==='en';
 return <section data-pro-coming-soon={feature} className="min-w-0 space-y-2 py-2">
  <h3 className="break-words text-[17px] font-extrabold text-[#162543]">{(en?title.en:title.es)+(en?' · Coming soon':' · Próximamente')}</h3>
  <p className="break-words text-[15px] leading-6 text-[#52627a]">{en?text.en:text.es}</p>
  {children}
 </section>;
}

/** Shows `children` to internal test accounts and the «Próximamente» notice to everyone else. */
export function ComingSoonGate({children,fallback,...notice}:{children:ReactNode;fallback?:ReactNode;feature:string;title:Copy;text:Copy}){
 const tester=useProInternalTester();
 if(tester===null)return null;
 if(tester)return <>{children}</>;
 return <ProComingSoon {...notice}>{fallback}</ProComingSoon>;
}

/** Opens WhatsApp with a ready message; the person chooses the contact. Works today, without any provider. */
export function WhatsAppShare({text,label}:{text:string;label?:Copy}){
 const en=useLocale()==='en';
 return <a data-whatsapp-share href={'https://wa.me/?text='+encodeURIComponent(text)} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center justify-center rounded-full border border-[#d7e1ea] bg-white px-4 text-sm font-semibold text-[#007aa0] hover:bg-[#f3f8fb]">{label?(en?label.en:label.es):(en?'Send by WhatsApp':'Enviar por WhatsApp')}</a>;
}
