import {logoUrl} from '@/lib/files/logos';
import { verticalName } from "@/lib/directory/section-name";
import {createAdminClient} from '@/lib/supabase/admin';
import {enforceRateLimit} from '@/lib/rate-limit';
import {dirDbError,dirEnabledOnly,dirOk} from '@/lib/directory/public-route';
import {DIR_HEALTH_ENABLED,HEALTH_PUBLIC_KINDS} from '@/lib/directory/feature-flags';
import {lookupFromCopy} from '@/lib/directory/d1/business';
import {PLACE_SECTIONS} from '@/lib/directory/place-verticals';
import {getCantonById,getProvinceById} from '@/lib/data/cr-geography';

// «Agregar o reclamar mi empresa» (sign-up, owner 2026-11-27): GET ?q=<name> → up to 8 published places whose name
// contains every word (dir_places.name_normalized, same normalisation as dir_normalize). A plain name lookup on purpose:
// the ranked dir_search across every section is too slow for multi-word names to answer while the person types.
// Public data only (name, section, zone); the claim itself happens on /negocios/<slug>/reclamar.
// Ópticas (2026-12-09): with Salud off the opticians (health, attributes.kind optician) are still found, labelled «Ópticas».
// One registration (owner 2026-12-16): the professional form's «Nombre comercial o de su negocio (opcional)» uses this
// too, with optional ?limit=1..8, ?provincia=<id>&canton=<id> (form ids, mapped to the stored names; a canton with no
// match falls back to the province) and, per item, address, claimable (claim_status unclaimed) and photo: the logo, else
// an owner/user photo ({url,kind}: the client asks for the 320 px variant; credited sources are never shown without their credit). One media query for all.
const norm=(v:string)=>v.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
type Row={id:string;slug:string;name:string;vertical_id:string;locality:string|null;admin_area_1:string|null;admin_area_2:string|null;address_line:string|null;claim_status:string|null};
export async function GET(req:Request){
 const off=dirEnabledOnly();if(off)return off;
 const limited=await enforceRateLimit(req,'dir-business-lookup',60,60_000);if(limited)return limited;
 const url=new URL(req.url),sp=url.searchParams;
 const words=norm(sp.get('q')??'').split(' ').filter(w=>w.length>=2).slice(0,5);
 if(!words.length)return dirOk({items:[]});
 const limit=Math.min(8,Math.max(1,Number.parseInt(sp.get('limit')??'8',10)||8));
 const province=getProvinceById(sp.get('provincia')??'')?.name,canton=getCantonById(sp.get('canton')??'');
 const cantonName=canton&&(!province||getProvinceById(canton.provinceId)?.name===province)?canton.name:undefined;
 const run=(withCanton:boolean)=>{
  let query=createAdminClient().from('dir_places').select('id,slug,name,vertical_id,locality,admin_area_1,admin_area_2,address_line,claim_status').eq('status','published');
  for(const w of words)query=query.like('name_normalized',`%${w}%`);
  if(!DIR_HEALTH_ENABLED)query=query.or(`vertical_id.neq.health,attributes->>kind.in.(${HEALTH_PUBLIC_KINDS.join(',')})`);
  if(province)query=query.eq('admin_area_1',province);
  if(withCanton&&cantonName)query=query.eq('admin_area_2',cantonName);
  return query.order('name').limit(limit);
 };
 // The copy first (docs/infra/negocio-d1.md; off by default, and then it is null): the same places in the same order.
 const copied=async(c?:string)=>lookupFromCopy({words,province,canton:c,healthKinds:DIR_HEALTH_ENABLED?null:HEALTH_PUBLIC_KINDS,limit});
 let rows=await copied(cantonName);
 if(rows&&!rows.length&&cantonName)rows=await copied();
 if(!rows){
  let r=await run(true);
  if(!r.error&&cantonName&&!r.data?.length)r=await run(false);
  if(r.error)return dirDbError(r.error);
  rows=(r.data??[]) as Row[];
 }
 const photos=new Map<string,{url:string;kind:'logo'|'photo'}>();
 if(rows.length&&sp.get('fotos')==='1'){
  const m=await createAdminClient().from('dir_place_media').select('place_id,kind,url,origin,sort').in('place_id',rows.map(p=>p.id)).eq('status','active')
   .or('kind.eq.logo,origin.in.(owner,user)').order('sort',{ascending:true});
  // Logos first, then photos; the first one per place wins. A failed lookup only leaves the section avatar.
  const media=((m.data??[]) as {place_id:string;kind:string;url:string}[]).sort((a,b)=>(a.kind==='logo'?0:1)-(b.kind==='logo'?0:1));
  for(const x of media)if(!photos.has(x.place_id))photos.set(x.place_id,{url:logoUrl(x.url),kind:x.kind==='logo'?'logo':'photo'});
 }
 const en=sp.get('locale')==='en';
 return dirOk({items:rows.map(p=>{const s=PLACE_SECTIONS.find(x=>x.id===p.vertical_id),optica=!DIR_HEALTH_ENABLED&&p.vertical_id==='health';return {slug:p.slug,name:p.name,
  section:optica?(en?'Opticians':'Ópticas'):s?verticalName(s.id,en):'',area:[p.locality??p.admin_area_2,p.admin_area_1].filter(Boolean).join(', '),
  verticalId:p.vertical_id,address:p.address_line??null,claimable:p.claim_status==='unclaimed',photo:photos.get(p.id)??null};})});
}
