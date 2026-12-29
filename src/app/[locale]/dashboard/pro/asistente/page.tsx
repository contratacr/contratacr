import {notFound,redirect} from 'next/navigation';
import {createClient} from '@/lib/supabase/server';
import {safeGetUser} from '@/lib/supabase/get-user';
import {ProAssistant} from '@/components/pro/assistant/pro-assistant';
import {PaginaDeNegocio} from '@/components/pro/en-panel-de-negocio';
import {PRO_ENABLED} from '@/lib/pro/enabled';

// Asistente de Pro (v1): own page so the Pro navigation only needs one link (hub-sections.ts, group «Proyectos y trabajo»).
// The API (/api/pro/assistant) does every access check: active Pro, «Próximamente» for real accounts, AI authorization.
export const dynamic='force-dynamic';
export default async function AssistantRoute({params}:{params:Promise<{locale:string}>}){
 if(!PRO_ENABLED)notFound();
 const {locale}=await params,en=locale==='en',prefix=en?'/en':'';
 const user=await safeGetUser(await createClient());
 if(!user)redirect(prefix+'/login?redirect='+encodeURIComponent(prefix+'/dashboard/pro/asistente'));
 return <PaginaDeNegocio ancho="max-w-2xl" titulo={en?'Assistant':'Asistente'} volver={{href:prefix+'/dashboard/pro?tab=pro_tools',texto:en?'Back to My business':'Volver a Mi negocio'}}>
  <p className="break-words text-[15px] leading-6 text-[#52627a]">{en?'Write how your work went. The assistant proposes the changes in your panel (customers, project notes and tasks) and you confirm them.':'Escriba cómo le fue en el trabajo. El asistente le propone los cambios en su panel (clientes, notas de proyecto y tareas) y usted los confirma.'}</p>
  <ProAssistant/>
 </PaginaDeNegocio>;
}
