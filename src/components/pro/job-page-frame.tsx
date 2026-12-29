'use client';
import {useEffect,useLayoutEffect,useRef,type ComponentProps} from 'react';
import type {Modal} from '@/components/ui/modal';
import {PRO_JOB_BACK} from '@/lib/pro/job-open';
import {JobGate} from './job-opening';
import {ProSectionActions} from './section-actions';

/**
 * A project open in the panel of «Mi negocio» (owner 2026-12-29): one more screen of the panel, not a page of its own. The
 * name, the arrow and the «…» go in the header of the panel, which never moves; this draws the content and, when the open
 * section has them, its pinned actions. Same call shape as the shared Modal so the content is written once.
 */
export function JobPageFrame({ariaLabel,title,onBack,onClose,footer,footerNotice,accionCabecera,children}:ComponentProps<typeof Modal>){
 const back=useRef(onBack??onClose);useLayoutEffect(()=>{back.current=onBack??onClose;});
 useEffect(()=>{
  const answer=(event:Event)=>{event.preventDefault();back.current();};
  window.addEventListener(PRO_JOB_BACK,answer);return()=>window.removeEventListener(PRO_JOB_BACK,answer);
 },[]);
 return <article data-job-route aria-label={ariaLabel??(typeof title==='string'?title:undefined)} className="min-w-0">
  {accionCabecera&&<ProSectionActions>{accionCabecera}</ProSectionActions>}
  <JobGate><div data-job-route-body className="min-w-0">{children}</div></JobGate>
  {footerNotice&&<div className="pt-3">{footerNotice}</div>}
  {footer&&<div data-job-route-footer style={{paddingBottom:'calc(0.75rem + env(safe-area-inset-bottom))'}} className="sticky bottom-0 z-20 mt-4 flex flex-wrap has-[[data-pro-form-footer-fallback]:empty]:hidden justify-end gap-3 border-t border-[#e5e7eb] bg-white pt-3">{footer}</div>}
 </article>;
}
