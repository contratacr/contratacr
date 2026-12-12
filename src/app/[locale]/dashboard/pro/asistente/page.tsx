import {notFound,redirect} from 'next/navigation';
import {createClient} from '@/lib/supabase/server';
import {safeGetUser} from '@/lib/supabase/get-user';
import {ProAssistant} from '@/components/pro/assistant/pro-assistant';
import {PRO_ENABLED} from '@/lib/pro/enabled';

// Asistente de Pro (v1): own page so the Pro navigation only needs one link (hub-sections.ts, group «Proyectos y trabajo»).
// The API (/api/pro/assistant) does every access check: active Pro, «Próximamente» for real accounts, AI authorization.
export const dynamic='force-dynamic';
export default async function AssistantRoute({params}:{params:Promise<{locale:string}>}){
 if(!PRO_ENABLED)notFound();
 const {locale}=await params,en=locale==='en',prefix=en?'/en':'';
 const user=await safeGetUser(await createClient());
 if(!user)redirect(prefix+'/login?redirect='+encodeURIComponent(prefix+'/dashboard/pro/asistente'));
 return <main id="contenido" className="mx-auto w-full max-w-2xl min-w-0 space-y-4 px-4 py-6 text-[#162543] sm:py-10">
  <a href={prefix+'/dashboard/profesional?tab=pro_tools&grupo=work'} className="inline-flex min-h-11 items-center font-semibold text-[#008bb5]">{en?'← Work':'← Trabajo'}</a>
  <h1 className="break-words text-2xl font-extrabold">{en?'Assistant':'Asistente'}</h1>
  <p className="break-words text-[15px] leading-6 text-[#52627a]">{en?'Write how your work went. The assistant proposes the changes in your panel (customers, project notes and tasks) and you confirm them.':'Escriba cómo le fue en el trabajo. El asistente le propone los cambios en su panel (clientes, notas de proyecto y tareas) y usted los confirma.'}</p>
  <ProAssistant/>
 </main>;
}
