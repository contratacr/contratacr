import { z } from 'zod';
import { proApiAccess,proDbFailure } from '@/lib/pro/api-access';
import { clientSchema,emptyBusiness } from '@/lib/pro/business';
import { answersOf } from '@/lib/quote-answers';
import { validateQuoteLinks } from '@/lib/pro/quote-links-server';
import { quoteClientId,quoteClientPlan,quoteEmail,quotePhoneKey } from '@/lib/pro/quote-contact-client';
const input=z.union([z.object({quoteId:z.string().uuid(),clientId:z.string().min(1).max(160)}).strict(),z.object({quoteId:z.string().uuid(),fromQuote:z.literal(true)}).strict()]);
export async function POST(req:Request){
 const a=await proApiAccess(req);if(a.error)return a.error;
 try{
 const body=input.parse(await req.json()),quoteId=body.quoteId;
 const linked=await a.db.from('pro_quote_links').select('quoteId,clientId').eq('user_id',a.user.id).eq('quoteId',quoteId).maybeSingle();if(linked.error)return proDbFailure(linked.error);const previous=linked.data;
 let clientId:string;
 if('fromQuote' in body){
  // Quote sent to a contact that is not a saved client: reuse or create the client from the quote's contact data.
  if(previous)return Response.json({ok:true,clientId:previous.clientId});
  const owner=await a.db.from('professionals').select('id').eq('profile_id',a.user.id).maybeSingle();if(owner.error)return proDbFailure(owner.error);
  const quote=await a.db.from('quotes').select('id,professional_id,client_id,client_name,client_phone,client_email,status').eq('id',quoteId).is('deleted_at',null).maybeSingle();if(quote.error)return proDbFailure(quote.error);
  if(!owner.data||!quote.data||quote.data.professional_id!==owner.data.id)return Response.json({error:'Cotización no disponible.'},{status:404});
  if(quote.data.status!=='accepted')return Response.json({error:'Solo puede agendar cotizaciones aceptadas.'},{status:409});
  const email=quoteEmail(quote.data.client_email),phone=quotePhoneKey(quote.data.client_phone);
  const ors=[`id.eq.${quoteClientId(quote.data)}`,...(email?[`email.ilike.${email.replace(/[,()]/g,'')}`]:[]),...(phone?[`phone.ilike.%${phone.slice(-4).split('').join('%')}`]:[])];
  // Prefilter only (stored phones may carry spaces or dashes): the exact match on the last 8 digits is quoteClientPlan's.
  const found=await a.db.from('pro_clients').select('id,email,phone,archived').eq('user_id',a.user.id).or(ors.join(',')).limit(200);if(found.error)return proDbFailure(found.error);
  // Without a name on the quote, the one that the client wrote when accepting by the link (migration 950).
  const named=quote.data.client_name?.trim()?null:(await answersOf(a.db,[quoteId]))?.get(quoteId)?.name;
  const plan=quoteClientPlan(named?{...quote.data,client_name:named}:quote.data,found.data??[]);
  if('error' in plan)return Response.json({error:'El cliente de esta cotización está archivado. Restáurelo en Clientes para agendar la cita.'},{status:409});
  if(plan.create){
   const core=await a.db.from('pro_workspace_core').select('revision').eq('user_id',a.user.id).maybeSingle();if(core.error)return proDbFailure(core.error);
   const saved=await a.db.rpc('pro_mutate_catalog',{p_user:a.user.id,p_kind:'clients',p_rows:[clientSchema.parse(plan.create)],p_revision:core.data?.revision??0,p_movements:[],p_importing:true});
   if(saved.error&&!['40001','23505'].includes(saved.error.code))return proDbFailure(saved.error);
   if(saved.error){const again=await a.db.from('pro_clients').select('id').eq('user_id',a.user.id).eq('id',plan.clientId).maybeSingle();if(again.error)return proDbFailure(again.error);if(!again.data)return Response.json({error:'Los datos cambiaron. Intente agendar de nuevo.'},{status:409});}
  }
  clientId=plan.clientId;
 }else{
  clientId=body.clientId;
  const client=await a.db.from('pro_clients').select('id,archived').eq('user_id',a.user.id).eq('id',clientId).maybeSingle();if(client.error)return proDbFailure(client.error);
  if(!client.data||client.data.archived)return Response.json({error:'Seleccione un cliente activo.'},{status:400});
  if(previous&&previous.clientId!==clientId)return Response.json({error:'La cotización ya tiene un cliente vinculado.'},{status:409});
  if(previous)return Response.json({ok:true,clientId});
 }
 const link={quoteId,clientId};await validateQuoteLinks(a.db,a.user.id,{...emptyBusiness(),quoteLinks:[link]});
 const core=await a.db.from('pro_workspace_core').select('revision').eq('user_id',a.user.id).maybeSingle();if(core.error)return proDbFailure(core.error);
 const saved=await a.db.rpc('pro_patch_core',{p_user:a.user.id,p_section:'quoteLinks',p_row:link,p_revision:core.data?.revision??0});if(saved.error)return proDbFailure(saved.error);
 return Response.json({ok:true,clientId});
 }catch{return Response.json({error:'No se pudo vincular la cotización. Revise el cliente y reintente.'},{status:400});}
}
