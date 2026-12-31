import {z} from 'zod';
import {defineTool,params,texto,textoObligatorio} from '@/lib/asistente/define';
import {FALLO_GUARDADO,FALLO_LECTURA,SIN_ACCESO,SIN_ACCESO_APPLY,UUID_RE,tarjeta} from '@/lib/asistente/tools/negocio/_comun';

/**
 * Nota privada en la bitácora de un proyecto. Reutiliza el asistente de Pro: resolveProject (por cliente o servicio) y
 * applyActions → pro_project_notes_mutate con p_actor = la cuenta (revisa que el proyecto sea suyo antes de escribir).
 */
export default defineTool({
 name:'anotar_en_proyecto',
 group:'negocio',
 description:'Anotar en la bitácora privada de un proyecto lo que se hizo o pasó. Nunca se envía al cliente.',
 parameters:params({referencia:'Cliente o proyecto, por ejemplo "baño de Ana Solís".',texto:'La nota en primera persona, breve, sin inventar datos.'}),
 input:z.object({
  referencia:textoObligatorio(160),
  texto:textoObligatorio(4000),
  workId:texto(160).optional(),
  id:texto(60).optional(),
  actionId:texto(60).optional(),
 }),
 auth:'admin_pro',
 write:true,
 status:'live',
 backedBy:'src/lib/pro/assistant/core.ts (resolveProject, applyActions → pro_project_notes_mutate)',
 async propose(input,ctx){
  try{
   if(!ctx.user?.isAdminPro||!ctx.req)return SIN_ACCESO;
   const s=await import('@/lib/asistente/tools/negocio/_servidor');
   const a=await s.acceso(ctx);if(!a)return SIN_ACCESO;
   const r=await s.resolverTrabajo(a.db,a.owner,input.referencia);if('question' in r)return r.question;
   return tarjeta('anotar_en_proyecto','Anotar en el proyecto',[
    {label:'Proyecto',value:r.label},
    {label:'Nota',value:input.texto},
    {label:'Privacidad',value:'Nota privada: el cliente no la ve.'},
   ],{referencia:input.referencia,texto:input.texto,workId:r.workId,id:crypto.randomUUID(),actionId:crypto.randomUUID()});
  }catch{return FALLO_LECTURA;}
 },
 async apply(input,ctx){
  try{
   if(!ctx.user?.isAdminPro||!ctx.req)return SIN_ACCESO_APPLY;
   if(!input.workId||!input.id||!input.actionId||!UUID_RE.test(input.id)||!UUID_RE.test(input.actionId))return {ok:false,error:'Revise los datos antes de confirmar.'};
   const s=await import('@/lib/asistente/tools/negocio/_servidor');
   const a=await s.acceso(ctx);if(!a)return SIN_ACCESO_APPLY;
   const {applyActions,AssistantAuthError}=await import('@/lib/pro/assistant/core');
   try{
    const [r]=await applyActions(await s.assistantDb(a.db,a.owner),a.owner,[{kind:'add_note',actionId:input.actionId,id:input.id,workId:input.workId,workLabel:'',reference:input.referencia,candidates:[],body:input.texto}],ctx.locale);
    return r?.ok?{ok:true,text:'Nota guardada en el proyecto.',href:r.href}:{ok:false,error:r?.error??FALLO_GUARDADO.error};
   }catch(e){if(e instanceof AssistantAuthError)return {ok:false,error:'Ese proyecto no está disponible. No se guardó nada.'};throw e;}
  }catch{return FALLO_GUARDADO;}
 },
});
