import "server-only";
import { getTranslations } from "next-intl/server";
import { publicationAvailability } from "@/lib/direct-chat/availability";
import { createAdminClient } from "@/lib/supabase/admin";
import { perfilesBloqueadosPor } from "@/lib/queries/bloqueos";
import { tableroDeSolicitudes } from "@/lib/queries/proyectos-publicos";
import { getProfessionalDisplayName } from "@/lib/display-name";
import { repairVisibleText } from "@/lib/text/repair-visible-text";
import { contactFlagsFor } from "@/lib/contact-flags";
import { responseStanding } from "@/lib/contact/no-response-server";
import { liveOrKept } from "@/lib/edge-cache/live-or-kept";
import { crTodayISO } from "@/lib/time-cr";
import { paginateFeed, type FeedFilters, type FeedItem, type FeedSection } from "./feed";
import type { ProfessionalOffer } from "@/lib/offers";
import { autorNoDisponible, primero } from "@/lib/jobs/empleador";
import { embedEmpleadorCliente, empleosDeClientesDisponibles } from "@/lib/jobs/empleador-server";
import type { JobPost } from "@/lib/jobs";
import type { ProyectoPublico } from "@/lib/proyectos";
import { boardFromCopy, type Published } from "./d1/boards";

const OFFER_COLUMNS="id,professional_id,service_category_id,title,description,offer_type,service_label,image_urls,price_now,price_before,currency,price_unit,location_label,valid_until,quantity_available,status,created_at,contact_whatsapp";
const JOB_COLUMNS="id,employer_id,service_category_id,duration_label,experience_level,title,description,responsibilities,requirements,benefits,employment_type,workplace_type,provincia_id,canton_id,location_label,salary_min,salary_max,salary_period,currency,show_salary,openings,application_deadline,status,created_at,contact_whatsapp";
type Owner={profile_id?:string;slug?:string;business_name?:string;verification_status?:string;profiles?:{full_name?:string;avatar_url?:string|null}|null};

/** The kept copy has no phone numbers and no hidden salaries. */
const publicRows=(rows:Array<Record<string,unknown>>)=>rows.map(({contact_whatsapp:_phone,...row})=>{void _phone;return "show_salary" in row&&!row.show_salary?{...row,salary_min:null,salary_max:null}:row;});

/** A board from its copy (docs/infra/tableros-d1.md), or null: ask the database. The number and the hidden salary of the viewer's own come from the database. */
async function boardForViewer(section:FeedSection,viewerId:string|undefined):Promise<Published[]|null>{
  if(section==="proyectos")return null;
  const board=await boardFromCopy(section);const mine=viewerId?board?.filter(p=>p.ownerId===viewerId)??[]:[];
  for(let from=0;from<mine.length;from+=100){
    const some=mine.slice(from,from+100);
    const {data,error}=await createAdminClient().from(section==="promociones"?"professional_offers":"job_posts").select((section==="promociones"?"id,contact_whatsapp":"id,contact_whatsapp,salary_min,salary_max") as "id").in("id",some.map(p=>String(p.row.id)));
    if(error)return null;
    for(const own of data??[])Object.assign(some.find(p=>p.row.id===own.id)?.row??{},own);
  }
  return board;
}

/** Filtering covers the entire catalogue; only twenty public DTOs are serialized.
 * Reads use bounded DB ranges, with no historic 100-row ceiling. No persistent
 * cache: publishing/editing/deleting and account blocks are visible immediately.
 */
export async function marketplacePage(section:FeedSection,filters:FeedFilters,viewerId:string|undefined,locale:string,options:{cursor?:string|null;asOf?:string|null;selectedId?:string|null}={}) {
  const fallbackName=section==="proyectos"?"":(await getTranslations({locale,namespace:"common"}))("professionalFallback");
  const asOf=options.asOf&&Number.isFinite(Date.parse(options.asOf))&&Date.parse(options.asOf)<=Date.now()?options.asOf:new Date().toISOString();
  const blocked=await perfilesBloqueadosPor(viewerId);
  const items:FeedItem[]=[];const owners=new Map<string,string>();
  const db=createAdminClient();
  const copied=await boardForViewer(section,viewerId);const contacts=copied&&new Map(copied.map(p=>[String(p.row.id),p.contact]));
  const jobColumns=!copied&&(await empleosDeClientesDisponibles())?JOB_COLUMNS.replace("id,employer_id,","id,employer_id,employer_profile_id,"):JOB_COLUMNS;
  const embedCliente=section==="empleos"&&!copied?await embedEmpleadorCliente("cuenta"):"";
  for(let offset=0;;offset+=200){
    if(section==="proyectos"){
      const batch=await liveOrKept(`feed-proyectos-v2-${locale}-${offset}`,()=>tableroDeSolicitudes(200,locale,offset));
      for(const {client_id,...item} of batch.solicitudes)if(!blocked.has(client_id))items.push(item);
      if(!batch.hayMas)break;
    }else{
      const offers=section==="promociones";
      const columns: string=`${offers?OFFER_COLUMNS:jobColumns},professionals!${offers?"professional_offers_professional_id_fkey":"job_posts_employer_id_fkey"}(profile_id,is_banned,slug,business_name,verification_status,profiles(full_name,avatar_url,is_disabled))${offers?"":embedCliente}`;
      let query=db.from(offers?"professional_offers":"job_posts").select(columns)
        .eq("status","published").order("created_at",{ascending:false}).order("id",{ascending:false}).range(offset,offset+199);
      query=query.or(offers?`valid_until.is.null,valid_until.gte.${crTodayISO()}`:`application_deadline.is.null,application_deadline.gte.${crTodayISO()}`);
      const batch=copied?copied.map(p=>p.row):await liveOrKept(`feed-${section}-v2-${offset}`,async()=>{
        const {data,error}=await query;
        if(error)throw new Error(`marketplace-unavailable: ${error.code}`);
        return (data??[]) as unknown as Array<Record<string,unknown>>;
      },{toKeep:publicRows});
      for(const row of batch){
        // Un empleo de cliente (migración 775) no tiene profesional: su dueño es el perfil de empleador.
        const cliente=offers?null:primero(row.employer_profiles as {profile_id?:string;display_name?:string}|{profile_id?:string;display_name?:string}[]|null);
        const owner=(primero(row.professionals as Owner|Owner[]|null)??(cliente?{profile_id:cliente.profile_id,business_name:cliente.display_name}:null)) as Owner|null;
        if(!owner||autorNoDisponible(row)||blocked.has(owner.profile_id??""))continue;
        if(row[offers?"professional_id":"employer_id"])owners.set(String(row[offers?"professional_id":"employer_id"]),owner.profile_id??"");
        const {professionals:_owner,employer_profiles:_cliente,contact_whatsapp:phone,...publicFields}=row;void _owner;void _cliente;
        const hasNumber=contacts?.get(String(row.id))?.number??!!String(phone??"").trim();
        const display=repairVisibleText(getProfessionalDisplayName(owner.profiles?.full_name??"",owner.business_name).primaryDesktop||fallbackName);
        const common={...publicFields,title:repairVisibleText(String(row.title??"")),description:repairVisibleText(String(row.description??"")),contact_whatsapp:viewerId&&owner.profile_id===viewerId?String(phone??""):undefined};
        if(offers)items.push({...common,image_urls:Array.isArray(row.image_urls)?row.image_urls:[],service_label:row.service_label?repairVisibleText(String(row.service_label)):null,location_label:row.location_label?repairVisibleText(String(row.location_label)):null,
          professional_name:display,professional_slug:owner.slug??null,professional_avatar_url:owner.profiles?.avatar_url??null,professional_verified:owner.verification_status==="verified",professional_has_whatsapp:hasNumber} as ProfessionalOffer);
        else {const job={...common,employer_id:String(row.employer_id??""),employer_name:display,employer_slug:owner.slug??null,employer_avatar_url:owner.profiles?.avatar_url??null,employer_verified:owner.verification_status==="verified",employer_has_whatsapp:hasNumber} as JobPost;
          if(!job.show_salary&&owner.profile_id!==viewerId){job.salary_min=null;job.salary_max=null;}
          items.push(job);
        }
      }
      if(copied||batch.length<200)break;
    }
  }
  const page=paginateFeed(items,section,filters,asOf,options.cursor,options.selectedId);
  if(section!=="proyectos"){
    const visible=[...page.items,...(page.selected?[page.selected]:[])];
    const ids=visible.map(i=>section==="promociones"?(i as ProfessionalOffer).professional_id:(i as JobPost).employer_id).filter(Boolean);
    const [flags,values,standing]=await Promise.all([contacts?{}:contactFlagsFor(ids),viewerId?publicationAvailability(viewerId,[...new Set(ids)].map(id=>({id,profileId:owners.get(id)}))).catch(()=>({})):Promise.resolve({}),responseStanding()]);
    page.contactAvailability={viewerId:viewerId??"",values,resolvedAt:Date.now()};
    const flagsOf=(id:string,ownerId:string)=>{const c=contacts?.get(id);return c?{hasWhatsapp:c.whatsapp,allowPhoneCall:c.calls}:(flags as Awaited<ReturnType<typeof contactFlagsFor>>)[ownerId];};
    for(const item of visible){
      if(section==="promociones"){const p=item as ProfessionalOffer;const f=flagsOf(p.id,p.professional_id);p.professional_has_whatsapp ||= f?.hasWhatsapp??false;p.professional_allow_phone_call=f?.allowPhoneCall??false;if(standing.get(p.professional_id)==="paused"){p.professional_has_whatsapp=false;p.professional_allow_phone_call=false;p.professional_contact_paused=true;}}
      else {const j=item as JobPost;if(j.employer_id){const f=flagsOf(j.id,j.employer_id);j.employer_has_whatsapp ||= f?.hasWhatsapp??false;j.employer_allow_phone_call=f?.allowPhoneCall??false;}}
    }
  }
  return page;
}
export type {ProfessionalOffer,JobPost,ProyectoPublico};
